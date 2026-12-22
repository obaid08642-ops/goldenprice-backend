import assert from "node:assert/strict";
import { classifyStatus, priceModel, updateIntervalSec } from "../data-quality.js";
import { BY_SYM } from "../catalog.js";

const NOW = Date.UTC(2026, 11, 22, 3, 0, 0);
const gold = BY_SYM.GOLD;

// Poisoned price types must never read live (Number(true)=1, Number("")=0).
for (const price of [true, false, "", "  ", [], [2000], {}, null, undefined, NaN, Infinity, 0, -5, "abc"])
  assert.equal(classifyStatus({ price, t: NOW, src: "yahoo" }, gold, NOW), "unavailable", String(price));
// Real prices unchanged, numeric string tolerated.
assert.equal(classifyStatus({ price: 2000, t: NOW - 60000, src: "yahoo" }, gold, NOW), "near-real-time");
assert.equal(classifyStatus({ price: "2000", t: NOW - 60000, src: "yahoo" }, gold, NOW), "near-real-time");
assert.equal(classifyStatus({ price: 90000, t: NOW - 5000, src: "binancews" }, BY_SYM.BTC, NOW), "real-time");

// Future / poisoned stamps: delayed + stale, never real-time/fresh.
const future = NOW + 365 * 864e5;
assert.equal(classifyStatus({ price: 5, t: future, src: "binancews" }, gold, NOW), "delayed");
assert.equal(priceModel("GOLD", { price: 5, t: future, src: "yahoo" }, NOW).stale, true);
for (const t of [true, [], {}, "abc", 0, -1])
  assert.equal(priceModel("GOLD", { price: 5, t, src: "yahoo" }, NOW).stale, true, String(t));
assert.equal(priceModel("GOLD", { price: 5, t: NOW - 60000, src: "yahoo" }, NOW).stale, false);
// Small clock skew still fresh.
assert.equal(classifyStatus({ price: 5, t: NOW + 60000, src: "yahoo" }, gold, NOW), "near-real-time");

// Non-string src no longer crashes priceModel/updateIntervalSec.
assert.equal(priceModel("GOLD", { price: 5, t: NOW, src: 123 }, NOW).updateIntervalSec, 300);
assert.equal(updateIntervalSec(gold, null), 300);
assert.equal(updateIntervalSec(gold, 123), 300);

console.log("combined116 data-status honesty: PASS");
