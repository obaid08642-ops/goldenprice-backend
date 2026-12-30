// Phase 5 (§5.2/§5.4) — the data-status taxonomy and validation rules.
// Run: node --test tests/data-quality.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { classifyStatus, delayStatus, exchangeStatus, priceModel, staleWindowMs, updateIntervalSec, validatePrice, validTimestamp, DATA_STATUSES } from "../data-quality.js";
import { BY_SYM } from "../catalog.js";

const NOW = Date.UTC(2026, 11, 7, 12, 0, 0); // a Monday, midday UTC
const SUNDAY = Date.UTC(2026, 11, 6, 12, 0, 0);
const gold = BY_SYM.GOLD, tea = BY_SYM.TEA, btc = BY_SYM.BTC, eur = BY_SYM.EURUSD;

test("taxonomy: every result is a member of the §5.2 status set", () => {
  for (const s of ["binancews", "yahoo:GC=F", "manual", "history", "worldbank-pinksheet", "rates-cross"]) {
    assert.ok(DATA_STATUSES.includes(classifyStatus({ price: 1, src: s, t: NOW }, gold, NOW)), s);
  }
});

test("taxonomy: missing price is unavailable, never live", () => {
  assert.equal(classifyStatus(null, gold, NOW), "unavailable");
  assert.equal(classifyStatus({ price: null, src: "yahoo:GC=F", t: NOW }, gold, NOW), "unavailable");
});

test("taxonomy: monthly series are periodic even when freshly loaded", () => {
  assert.equal(classifyStatus({ price: 2, src: "worldbank-pinksheet", t: NOW }, tea, NOW), "periodic");
  assert.equal(delayStatus("periodic"), "periodic");
  assert.equal(exchangeStatus({ price: 2, src: "worldbank-pinksheet", t: NOW }, tea, NOW), "not-applicable");
});

test("taxonomy: manual entries are indicative, never a market quote", () => {
  assert.equal(classifyStatus({ price: 2000, src: "manual", t: NOW }, gold, NOW), "indicative");
});

test("taxonomy: stale and history values degrade to delayed", () => {
  const old = NOW - 4 * 24 * 3600 * 1000;
  assert.equal(classifyStatus({ price: 2000, src: "yahoo:GC=F", t: old }, gold, NOW), "delayed");
  assert.equal(classifyStatus({ price: 2000, src: "history", t: NOW }, gold, NOW), "delayed");
});

test("taxonomy: websocket crypto is real-time, other fresh feeds near-real-time", () => {
  assert.equal(classifyStatus({ price: 90000, src: "binancews", t: NOW - 5000 }, btc, NOW), "real-time");
  assert.equal(classifyStatus({ price: 2000, src: "yahoo:GC=F", t: NOW - 60000 }, gold, NOW), "near-real-time");
  assert.equal(classifyStatus({ price: 1.08, src: "rates-cross", t: NOW }, eur, NOW), "derived");
});

test("exchange status: crypto always open, exchange classes closed on weekends, never claims open", () => {
  assert.equal(exchangeStatus({ price: 1, src: "binancews", t: SUNDAY }, btc, SUNDAY), "always-open");
  assert.equal(exchangeStatus({ price: 2000, src: "yahoo:GC=F", t: SUNDAY }, gold, SUNDAY), "closed-weekend");
  assert.equal(exchangeStatus({ price: 2000, src: "yahoo:GC=F", t: NOW }, gold, NOW), "unknown"); // Monday: no holiday calendar, so never "open"
});

test("price model carries the full §5.1 field set", () => {
  const m = priceModel("GOLD", { price: 2650, unit: "usd", src: "twelvedata:XAU/USD", t: NOW - 60000 }, NOW);
  for (const k of ["assetId", "assetName", "price", "currency", "unit", "market", "benchmark", "provider", "sourceTimestamp", "receivedTimestamp", "validatedTimestamp", "updateIntervalSec", "dataStatus", "delayStatus", "exchangeStatus", "stale"]) assert.ok(k in m, k);
  assert.equal(m.provider, "Radar Price"); // neutralised, owner rule
  assert.equal(m.benchmark, null);
  assert.equal(m.dataStatus, "near-real-time");
  assert.equal(m.updateIntervalSec, 300);
});

test("validation: missing and non-numeric values are rejected", () => {
  assert.deepEqual(validatePrice(gold, null).reasons, ["missing-or-non-numeric"]);
  assert.equal(validatePrice(gold, "abc").ok, false);
  assert.equal(validatePrice(gold, 2650).ok, true);
});

test("validation: out-of-range and unit mismatch are rejected; manual is the correction path", () => {
  assert.ok(validatePrice(gold, 50).reasons.includes("out-of-range")); // gold min is 500
  assert.ok(validatePrice(gold, 2650, { unit: "eur" }).reasons.includes("unit-mismatch"));
  assert.equal(validatePrice(gold, 50, { src: "manual" }).ok, true);
  assert.equal(validatePrice(gold, "abc", { src: "manual" }).ok, false); // finite check has no exemptions
});

test("validation: abnormal jump vs the previous stored price is flagged", () => {
  const prev = { price: 2650, src: "yahoo:GC=F" };
  assert.ok(validatePrice(gold, 4000, { prev }).reasons.includes("abnormal-jump"));
  assert.equal(validatePrice(gold, 2700, { prev }).ok, true);
});

test("timestamps: future and pre-1990 timestamps are invalid", () => {
  assert.equal(validTimestamp(NOW, NOW), true);
  assert.equal(validTimestamp(NOW + 3600 * 1000, NOW), false);
  assert.equal(validTimestamp(Date.UTC(1980, 0, 1), NOW), false);
  assert.equal(validTimestamp("not-a-date", NOW), false);
});

test("update intervals match the server loops", () => {
  assert.equal(updateIntervalSec(tea, "worldbank-pinksheet"), 30 * 24 * 3600);
  assert.equal(updateIntervalSec(btc, "binancews"), 15); // streamed majors publish every 15 s
  assert.equal(updateIntervalSec(gold, "yahoo:GC=F"), 300);
});

test("monthly staleness: grace runs from month-end, not the month stamp", () => {
  const nov = { price: 1.33, src: "monthly", t: Date.UTC(2026, 10, 1) };
  // 24 December: November is the newest complete month — not stale.
  assert.equal(priceModel("TEA", nov, Date.UTC(2026, 11, 24)).stale, false);
  // 20 January: past month-end (30 Nov) + 45 days — a real missed update.
  assert.equal(priceModel("TEA", nov, Date.UTC(2027, 0, 20)).stale, true);
  // Window length: (30 - 1 + 45) days for a 30-day month.
  assert.equal(staleWindowMs(nov), 74 * 24 * 3600 * 1000);
  // February (28 days, non-leap) and a 31-day month scale with the month.
  assert.equal(staleWindowMs({ src: "monthly", t: Date.UTC(2026, 1, 1) }), 72 * 24 * 3600 * 1000);
  assert.equal(staleWindowMs({ src: "monthly", t: Date.UTC(2026, 0, 1) }), 75 * 24 * 3600 * 1000);
});

test("staleness: history closes keep 3 days; live classes are cadence-aware", () => {
  assert.equal(staleWindowMs({ src: "history", t: NOW }), 3 * 24 * 3600 * 1000);
  assert.equal(staleWindowMs({ src: "yahoo:GC=F", t: NOW }, "GOLD"), 15 * 60 * 1000); // 3x 5-min cadence, not 3 days
  const old = NOW - 4 * 24 * 3600 * 1000;
  assert.equal(priceModel("GOLD", { price: 2650, src: "history", t: old }, NOW).stale, true);
});
