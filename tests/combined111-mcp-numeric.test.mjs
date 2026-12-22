import test from "node:test";
import assert from "node:assert/strict";
import { convertQuantity, convertCurrencyAmount, catalogUnitFactor, priceInUnit, convertCatalogQuantity, compareRows, searchCatalog, freshnessDescriptor } from "../mcp-tools.js";

test("conversion overflow fails loudly, never Infinity-as-null", () => {
  assert.throws(() => convertQuantity(1e308, "tonne", "gram"), /out of range/);
  assert.throws(() => convertCurrencyAmount(1e308, "EUR", "JPY", { EUR: 0.5, JPY: 150 }), /out of range/);
  assert.equal(convertQuantity(1, "kilogram", "gram"), 1000);
});
test("corrupt catalog factors are unknown units", () => {
  const e = { units: [{ key: "a", f: 1 }, { key: "b", f: 0 }, { key: "c", f: -2 }, { key: "d", f: NaN }] };
  assert.equal(catalogUnitFactor(e, "b"), null);
  assert.equal(convertCatalogQuantity(e, 5, "a", "b"), null);
  assert.equal(priceInUnit(10, e, "c"), null);
  assert.equal(priceInUnit(NaN, e, "a"), null);
  assert.equal(priceInUnit(10, e, "a"), 10);
});
test("compareRows drops poisoned prices and prototype symbols", () => {
  const rows = compareRows(["A", "B", "constructor"], { A: { price: NaN, changePct: Infinity }, B: { price: 10, changePct: 1 } });
  assert.equal(rows[0].price, null); assert.equal(rows[0].changePct, null);
  assert.equal(rows[1].ratioToFirst, 1); assert.equal(rows[2].price, null);
});
test("searchCatalog limit is clamped", () => {
  const cat = [{ sym: "GOLD", name: "Gold", slug: "gold", kind: "metal" }];
  assert.equal(searchCatalog(cat, "gold", -1).length, 0);
  assert.equal(searchCatalog(cat, "gold", NaN).length, 1);
  assert.equal(searchCatalog(cat, "gold", 1e9).length, 1);
});
test("freshness age is never NaN", () => {
  const f = freshnessDescriptor({ t: "2026-12-22T00:00:00Z", stale: false }, null, Date.now());
  assert.equal(f.ageSeconds, null); assert.equal(f.priceTimestamp, null);
  const g = freshnessDescriptor({ t: Date.now() - 5000, stale: false }, null, Date.now());
  assert.ok(g.ageSeconds >= 4 && g.ageSeconds <= 6);
});
