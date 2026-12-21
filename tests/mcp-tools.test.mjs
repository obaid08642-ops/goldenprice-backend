// Unit tests for the pure MCP helpers (mcp-tools.js). Run: node --test tests/mcp-tools.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { CATALOG } from "../catalog.js";
import { TOOL_DEFS, TOOL_NAMES, convertQuantity, convertCatalogQuantity, priceInUnit, convertCurrencyAmount, searchCatalog, compareRows, sourceDescriptor, freshnessDescriptor, registryDescriptor, validateArgs } from "../mcp-tools.js";
import { assetSource } from "../data-sources.js";

const BY = Object.fromEntries(CATALOG.map((c) => [c.sym, c]));
const GOLD = BY.GOLD, NICKEL = BY.NICKEL;
const near = (a, b, eps = 1e-6) => Math.abs(a - b) < eps;

test("tool catalogue: 11 unique read-only tools", () => {
  assert.equal(TOOL_DEFS.length, 11);
  assert.equal(new Set(TOOL_NAMES).size, 11);
  for (const t of TOOL_DEFS) assert.equal(t.annotations.readOnlyHint, true, t.name);
  for (const t of TOOL_DEFS) assert.equal(t.inputSchema.additionalProperties, false, t.name);
});

test("convertQuantity: mass, volume, energy + guards", () => {
  assert.ok(near(convertQuantity(1, "troy_ounce", "gram"), 31.1034768));
  assert.ok(near(convertQuantity(1, "ounce", "gram"), 28.349523125));
  assert.ok(near(convertQuantity(2, "kilogram", "gram"), 2000));
  assert.ok(near(convertQuantity(1, "barrel_oil", "litre"), 158.987294928));
  assert.ok(near(convertQuantity(1, "mmbtu", "kwh"), 1 / 0.003412141633, 1e-3));
  assert.throws(() => convertQuantity(1, "gram", "litre"), /cannot convert/);
  assert.throws(() => convertQuantity(1, "gram", "parsec"), /unknown unit/);
});

test("catalog price units: GOLD gram/tola derive from the catalog factors", () => {
  const p = 4000; // USD per troy ounce (canonical)
  assert.ok(near(priceInUnit(p, GOLD, "gram"), p / 31.1035, 1e-6));
  assert.ok(near(priceInUnit(p, GOLD, "tola"), (p * 11.6638) / 31.1035, 1e-6));
  assert.equal(priceInUnit(p, GOLD, "barrel"), null); // not one of GOLD's units
  assert.ok(near(convertCatalogQuantity(GOLD, 1, "ounce", "gram"), 31.1035, 1e-9));
  assert.equal(convertCatalogQuantity(GOLD, 1, "ounce", "barrel"), null);
});

test("convertCurrencyAmount: USD base cross rates", () => {
  const rates = { EUR: 0.9, EGP: 50 };
  assert.ok(near(convertCurrencyAmount(100, "USD", "EUR", rates).converted, 90));
  assert.ok(near(convertCurrencyAmount(90, "EUR", "USD", rates).converted, 100));
  const x = convertCurrencyAmount(90, "EUR", "EGP", rates);
  assert.ok(near(x.converted, 5000) && near(x.rate, 50 / 0.9));
  assert.throws(() => convertCurrencyAmount(1, "USD", "XXX", rates), /unknown currency/);
});

test("searchCatalog: exact symbol wins, kind matches, empty query is empty", () => {
  assert.equal(searchCatalog(CATALOG, "gold")[0].sym, "GOLD");
  assert.ok(searchCatalog(CATALOG, "crypto").length > 3);
  assert.ok(searchCatalog(CATALOG, "silver").some((c) => c.sym === "SILVER"));
  assert.deepEqual(searchCatalog(CATALOG, "  "), []);
  assert.deepEqual(searchCatalog(CATALOG, "zzzzqq"), []);
});

test("compareRows: ratios are relative to the first priced symbol", () => {
  const rows = compareRows(["GOLD", "SILVER", "BTC"], { GOLD: { price: 4000, changePct: 1.5, unit: "usd", stale: false }, SILVER: { price: 50, changePct: -0.5, unit: "usd", stale: true } });
  assert.equal(rows[0].ratioToFirst, 1);
  assert.ok(near(rows[1].ratioToFirst, 50 / 4000));
  assert.equal(rows[2].price, null);
  assert.equal(rows[2].ratioToFirst, null);
});

test("sourceDescriptor: feed types come from catalog facts only", () => {
  const g = sourceDescriptor(GOLD, { src: "metals-dev" });
  assert.equal(g.feedType, "dedicated"); // live:false = a dedicated feed writes it
  assert.equal(g.benchmarkTicker, null); // upstream symbology never exposed, owner rule
  assert.equal(g.priceSource, "Radar Price backend"); // upstream tag never exposed
  assert.equal(g.canonicalUnit, "ounce");
  assert.equal(sourceDescriptor(NICKEL, null).feedType, "manual");
});

test("freshnessDescriptor: age + stale from the item itself", () => {
  const now = 1_700_000_000_000;
  const f = freshnessDescriptor({ t: now - 90_000, stale: true }, now - 60_000, now);
  assert.equal(f.ageSeconds, 90);
  assert.equal(f.stale, true);
  assert.equal(f.updated, now - 60_000);
  assert.equal(freshnessDescriptor(null, null, now).ageSeconds, null);
});

test("validateArgs: required, patterns, ranges, unknown keys", () => {
  const def = Object.fromEntries(TOOL_DEFS.map((t) => [t.name, t.inputSchema]));
  assert.equal(validateArgs(def.get_price, { symbol: "GOLD" }), null);
  assert.equal(validateArgs(def.get_price, { symbol: "GOLD", currency: "EUR", unit: "gram" }), null);
  assert.match(validateArgs(def.get_price, {}), /missing required/);
  assert.match(validateArgs(def.get_price, { symbol: "GO LD" }), /invalid format/);
  assert.match(validateArgs(def.get_price, { symbol: "GOLD", hack: 1 }), /unknown argument/);
  assert.match(validateArgs(def.convert_currency, { amount: -5, from: "USD", to: "EUR" }), />= 0/);
  assert.match(validateArgs(def.compare_assets, { symbols: ["GOLD"] }), /at least 2/);
  assert.match(validateArgs(def.compare_assets, { symbols: ["GOLD", 7] }), /short strings/);
  assert.equal(validateArgs(def.get_history, { symbol: "GOLD", days: 30 }), null);
  assert.match(validateArgs(def.get_history, { symbol: "GOLD", days: 99999 }), /<= 3650/);
});

test("freshnessDescriptor: Phase 5 status + expected interval ride along (§16 deepening)", () => {
  const now = 1_700_000_000_000;
  const f = freshnessDescriptor({ t: now - 90_000, stale: false, status: "periodic", updateIntervalSec: 2592000 }, now - 60_000, now);
  assert.equal(f.status, "periodic");
  assert.equal(f.expectedIntervalSec, 2592000);
  const bare = freshnessDescriptor({ t: now, stale: false }, now, now);
  assert.equal(bare.status, null);
  assert.equal(bare.expectedIntervalSec, null);
});

test("registryDescriptor: shapes the Phase 5 registry record, null-safe (§16 deepening)", () => {
  const reg = registryDescriptor(assetSource(GOLD));
  assert.equal(reg.primarySource, "Radar Price");
  assert.equal(reg.backupSource, "Radar Price");
  assert.equal(reg.sourceUrl, null);
  assert.doesNotMatch(reg.updateFrequency, /Twelve|Yahoo|Kitco/);
  assert.ok(reg.licensing.length > 0);
  assert.ok(reg.transformation.length > 0);
  assert.equal(registryDescriptor(assetSource(NICKEL)).backupSource, "Radar Price");
  assert.equal(registryDescriptor(null), null);
});

test("prototype keys are unknown units/currencies/arguments, never NaN", () => {
  // "constructor"/"toString" are inherited Object.prototype members: an
  // `in` lookup found them, so these returned NaN (serialised as null)
  // instead of the documented unknown-unit/currency error, and
  // additionalProperties:false waved them through as known arguments.
  for (const bad of ["constructor", "toString", "hasOwnProperty", "__proto__"]) {
    assert.throws(() => convertQuantity(1, bad, "gram"), /unknown unit/, bad);
    assert.throws(() => convertQuantity(1, "gram", bad), /unknown unit/, bad);
    assert.throws(() => convertCurrencyAmount(1, bad, "USD", { EUR: 0.9 }), /unknown currency/, bad);
    assert.throws(() => convertCurrencyAmount(1, "USD", bad, { EUR: 0.9 }), /unknown currency/, bad);
    assert.match(validateArgs(TOOL_DEFS[0].inputSchema, { [bad]: 1 }), /unknown argument/, bad);
  }
  // Non-finite / non-numeric amounts and rates are errors, not NaN/Infinity.
  assert.throws(() => convertQuantity(Infinity, "gram", "kilogram"), /amount/);
  assert.throws(() => convertQuantity(NaN, "gram", "kilogram"), /amount/);
  assert.throws(() => convertQuantity("5", "gram", "kilogram"), /amount/);
  assert.throws(() => convertCurrencyAmount(Infinity, "USD", "EUR", { EUR: 0.9 }), /amount/);
  assert.throws(() => convertCurrencyAmount(1, "EUR", "USD", { EUR: "0.9" }), /unknown currency/);
  assert.throws(() => convertCurrencyAmount(1, "EUR", "USD", { EUR: 0 }), /unknown currency/);
  // Real conversions are unchanged.
  assert.throws(() => convertCatalogQuantity(GOLD, Infinity, "gram", "tola"), /amount/);
  assert.ok(near(convertQuantity(1, "kilogram", "gram"), 1000));
  assert.ok(near(convertCurrencyAmount(90, "EUR", "USD", { EUR: 0.9 }).converted, 100));
});
