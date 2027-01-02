import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { validateFxTable, fxHealthState, FX_RECEIVED_MAX_AGE_SEC, FX_SOURCE_MAX_AGE_SEC } from "../fx-table.js";

const table = (over = {}) => {
  const t = { USD: 1, EUR: 0.92, EGP: 53.45, SAR: 3.75, AED: 3.6725, KWD: 0.3094, IRR: 2041445.72 };
  for (let i = 0; i < 160; i++) t["X" + String.fromCharCode(65 + (i % 26)) + String.fromCharCode(65 + Math.floor(i / 26))] = 2 + i;
  return { ...t, ...over };
};

test("IRR above 1e6 no longer rejects the whole table (live 2026-12-31)", () => {
  const v = validateFxTable(table(), null);
  assert.equal(v.ok, true);
  assert.equal(v.rates.IRR, 2041445.72);
  assert.deepEqual(v.dropped, []);
});

test("one bad non-critical currency is dropped, table still accepted", () => {
  const v = validateFxTable(table({ JPY: "150", CHF: -0.9, SEK: 1e12 }), null);
  assert.equal(v.ok, true);
  assert.equal(v.rates.JPY, undefined);
  assert.deepEqual(v.dropped.sort(), ["bad-rate:CHF", "bad-rate:JPY", "out-of-band:SEK"]);
});

test("bad critical currency still holds the table", () => {
  for (const over of [{ EGP: "53" }, { EUR: -1 }, { EGP: 1e12 }]) {
    const v = validateFxTable(table(over), null);
    assert.equal(v.ok, false, JSON.stringify(over));
    assert.equal(v.rates, null);
  }
});

test("mass corruption still holds (>10% dropped)", () => {
  const t = table();
  Object.keys(t).slice(10, 40).forEach((k) => { t[k] = "x"; });
  assert.equal(validateFxTable(t, null).ok, false);
});

test("durable KV persistence, fallback source, backoff retry, health age wired", () => {
  const src = fs.readFileSync(new URL("../server.js", import.meta.url), "utf8");
  assert.match(src, /FX_KV_KEY = "fx_rates_table"/);
  assert.match(src, /kvSet\(FX_KV_KEY, JSON\.stringify\(cache\.fxRates\)\)/);
  assert.match(src, /loadFxFromKv\(\)\.then\(\(\) => updateRates\(\)\)/);
  assert.match(src, /currency-api-cdn/);
  assert.match(src, /scheduleFxRetry\(\)/);
  assert.match(src, /const fx = fxHealthState\(RATES, t\)/);
  assert.match(src, /degraded: majors\.BTC\.stale \|\| majors\.ETH\.stale \|\| fx\.degraded/);
  assert.doesNotMatch(src, /rates\.ageSec > 6\*3600/); // daily-table source age alone must not degrade
  // honest timestamp: restored table keeps its source updated stamp
  assert.match(src, /updated: saved\.updated/);
});

test("FX health: degraded only on !ready, received >12h, or source >36h (ageSec kept)", () => {
  const NOW = Date.UTC(2027, 0, 2, 0, 0, 0);
  const H = 3600e3;
  const state = (sourceH, receivedH) => ({
    rates: { USD: 1, EUR: 0.92 },
    updated: sourceH == null ? 0 : NOW - sourceH * H,
    receivedAt: receivedH == null ? 0 : NOW - receivedH * H,
  });
  assert.equal(FX_RECEIVED_MAX_AGE_SEC, 12 * 3600);
  assert.equal(FX_SOURCE_MAX_AGE_SEC, 36 * 3600);
  // Live 2027-01-01 shape: daily table ~19.4h source-old, fetched
  // recently — healthy, and ageSec still states the source age.
  const live = fxHealthState(state(19.4, 1), NOW);
  assert.equal(live.ready, true);
  assert.equal(live.degraded, false);
  assert.equal(live.ageSec, Math.round(19.4 * 3600));
  assert.equal(live.sourceAgeSec, live.ageSec);
  assert.equal(live.receivedAgeSec, 3600);
  assert.equal(live.currencies, 2);
  // Exact bounds are not degraded; one second past either is.
  assert.equal(fxHealthState(state(36, 12), NOW).degraded, false);
  assert.equal(fxHealthState(state(20, 12 + 1 / 3600), NOW).degraded, true, "received >12h");
  assert.equal(fxHealthState(state(36 + 1 / 3600, 1), NOW).degraded, true, "source >36h");
  // No table, and a restored table with no receipt stamp, degrade.
  const none = fxHealthState(state(null, null), NOW);
  assert.deepEqual([none.ready, none.degraded, none.ageSec, none.receivedAgeSec], [false, true, null, null]);
  assert.equal(fxHealthState(state(5, null), NOW).degraded, true, "unknown receipt cannot prove a recent fetch");
  assert.equal(fxHealthState(null, NOW).degraded, true);
});
