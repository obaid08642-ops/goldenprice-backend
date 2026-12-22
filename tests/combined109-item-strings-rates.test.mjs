// Slice 109: item string fields and the rates key count were the
// remaining unbounded dimensions. src/status/delayStatus/
// exchangeStatus/provider are closed backend sets; anything else is
// contamination retained all session by the live delta merge. Rates
// admitted all 17,576 /^[A-Z]{3}$/ codes. Bounds must not flip the
// honesty chip: unknown status -> "unavailable" (delayed), never null.
import { test } from "node:test";
import assert from "node:assert/strict";
import { sanitizeItemStrings, sanitizeItemPrices, sanitizeRates, RATES_KEYS_MAX } from "../web/src/lib/api.ts";

test("legitimate closed-set values pass untouched", () => {
  const items = { GOLD: { price: 1, src: "radarprice", status: "near-real-time", delayStatus: "none", exchangeStatus: "unknown", provider: "Radar Price", stale: false, updateIntervalSec: 300 } };
  sanitizeItemStrings(items);
  assert.deepEqual(items.GOLD, { price: 1, src: "radarprice", status: "near-real-time", delayStatus: "none", exchangeStatus: "unknown", provider: "Radar Price", stale: false, updateIntervalSec: 300 });
});

test("junk strings/objects are bounded, fail-closed", () => {
  const big = "x".repeat(1_000_000);
  const items = { GOLD: { price: 1, src: big, status: big, delayStatus: { a: 1 }, exchangeStatus: ["x"], provider: big, stale: "yes", updateIntervalSec: 1e18 } };
  sanitizeItemStrings(items);
  assert.equal(items.GOLD.src, null);
  assert.equal(items.GOLD.status, "unavailable"); // delayed, never LIVE-by-accident
  assert.equal(items.GOLD.delayStatus, "not-applicable");
  assert.equal(items.GOLD.exchangeStatus, "unknown");
  assert.equal(items.GOLD.provider, null);
  assert.equal(items.GOLD.stale, true);
  assert.equal(items.GOLD.updateIntervalSec, null);
});

test("absent fields stay absent; every sanitizer applies the gate", () => {
  const items = { GOLD: { price: 1 }, SILVER: { price: 2, status: "bogus", src: "history" } };
  sanitizeItemPrices(items); // via sanitizeItemKeys gate, no new call site
  assert.deepEqual(Object.keys(items.GOLD), ["price"]);
  assert.equal(items.SILVER.status, "unavailable");
  assert.equal(items.SILVER.src, "history");
});

test("rates count capped, USD always kept, legit table untouched", () => {
  const legit = { USD: 1, EUR: 0.93, EGP: 54.16 };
  assert.deepEqual(sanitizeRates(legit), legit);
  const flood = {};
  for (let i = 0; i < 26 ** 3; i++) flood[String.fromCharCode(65 + (i / 676 | 0), 65 + ((i / 26 | 0) % 26), 65 + (i % 26))] = 1.5;
  delete flood.USD; flood.USD = 1; // USD last: cap must not evict it
  const out = sanitizeRates(flood);
  assert.equal(Object.keys(out).length, RATES_KEYS_MAX);
  assert.equal(out.USD, 1);
});
