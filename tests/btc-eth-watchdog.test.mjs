// BTC/ETH stream watchdog + stale honesty (2026-12-24 live freeze:
// 21–26 minutes frozen, stale:false, advertised 15 s cadence).
// Run: node --test tests/btc-eth-watchdog.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {
  MAJOR_PUBLISH_MS, STREAM_FRESH_MS, STREAM_SILENCE_MS, MAJOR_STALE_MS, MAJOR_FALLBACK_TRIGGER_MS,
  streamEntryFresh, streamSilent, majorNeedsFallback, fallbackDue, reconnectDelayMs,
  runMajorsFallbackLegs, parseKrakenMajorsTicker,
} from "../crypto-watchdog.js";
import { classifyStatus, priceModel, staleWindowMs, updateIntervalSec } from "../data-quality.js";
import { BY_SYM } from "../catalog.js";

const NOW = Date.UTC(2026, 11, 24, 12, 0, 0);

test("cadence constants match the advertised 15 s publish and 60 s stale window", () => {
  assert.equal(MAJOR_PUBLISH_MS, 15_000);
  assert.equal(MAJOR_STALE_MS, 60_000);
  // Fallback fires one publish tick before stale, never after it.
  assert.equal(MAJOR_FALLBACK_TRIGGER_MS, 45_000);
  assert.equal(MAJOR_FALLBACK_TRIGGER_MS + MAJOR_PUBLISH_MS, MAJOR_STALE_MS);
  assert.ok(STREAM_FRESH_MS < MAJOR_STALE_MS);
  assert.ok(STREAM_SILENCE_MS < MAJOR_STALE_MS + MAJOR_PUBLISH_MS);
});

test("only freshly received stream values are publishable", () => {
  assert.equal(streamEntryFresh({ price: 90000, at: NOW - 1000 }, NOW), true);
  assert.equal(streamEntryFresh({ price: 90000, at: NOW - STREAM_FRESH_MS }, NOW), true);
  // The frozen-price defect: an old receipt must never republish.
  assert.equal(streamEntryFresh({ price: 90000, at: NOW - 21 * 60_000 }, NOW), false);
  assert.equal(streamEntryFresh({ price: 90000, at: NOW + 5000 }, NOW), false); // future stamp
  assert.equal(streamEntryFresh(90000, NOW), false); // legacy bare price: age unknowable
  assert.equal(streamEntryFresh(null, NOW), false);
  assert.equal(streamEntryFresh({ price: NaN, at: NOW }, NOW), false);
});

test("socket silence watchdog fires on message/pong silence and connect hang", () => {
  assert.equal(streamSilent(NOW - 5000, NOW - 3600_000, NOW), false);
  assert.equal(streamSilent(NOW - STREAM_SILENCE_MS - 1, NOW - 3600_000, NOW), true);
  assert.equal(streamSilent(0, NOW - STREAM_SILENCE_MS - 1, NOW), true); // never produced anything
  assert.equal(streamSilent(0, NOW - 5000, NOW), false); // still connecting
});

test("fallback fires preemptively at 45 s, before the 60 s stale window", () => {
  const frozen = { price: 90000, at: NOW - 21 * 60_000 };
  // Live 2027-01-02 post-#942: trigger-after-stale made BTC/ETH read
  // stale and health degraded ~15-20 s of every ~75 s cycle while
  // the stream was dead. The refresh must start inside the window.
  assert.equal(majorNeedsFallback({ price: 90000, t: NOW - 44_000 }, frozen, NOW), false);
  assert.equal(majorNeedsFallback({ price: 90000, t: NOW - 45_000 }, frozen, NOW), false);
  assert.equal(majorNeedsFallback({ price: 90000, t: NOW - 46_000 }, frozen, NOW), true);
  assert.equal(majorNeedsFallback({ price: 90000, t: NOW - 59_000 }, frozen, NOW), true);
  assert.equal(majorNeedsFallback({ price: 90000, t: NOW - 61_000 }, frozen, NOW), true);
  assert.equal(majorNeedsFallback(null, frozen, NOW), true);
  // A fresh stream value never triggers the REST fallback.
  assert.equal(majorNeedsFallback({ price: 1, t: NOW - 3600_000 }, { price: 90000, at: NOW - 1000 }, NOW), false);
});

test("fallback pacing and reconnect backoff are bounded", () => {
  assert.equal(fallbackDue(0, NOW), true);
  assert.equal(fallbackDue(NOW - 1000, NOW), false);
  assert.equal(fallbackDue(NOW - 30_000, NOW), true);
  assert.equal(reconnectDelayMs(0), 1000);
  assert.equal(reconnectDelayMs(3), 8000);
  assert.equal(reconnectDelayMs(99), 30_000);
});

test("stale honesty: majors go stale at 60 s, not 3 days", () => {
  assert.equal(staleWindowMs({ src: "binancews", t: NOW }, "BTC"), 60_000);
  assert.equal(staleWindowMs({ src: "coingecko", t: NOW }, "ETH"), 60_000); // fallback-written majors too
  assert.equal(staleWindowMs({ src: "binancews", t: NOW }), 60_000); // stream tag implies majors
  // Phase 1 cadence-aware honesty: GOLD promises 5 min, so its
  // near-real-time window is 15 min — not the old flat 3 days.
  assert.equal(staleWindowMs({ src: "yahoo:GC=F", t: NOW }, "GOLD"), 15 * 60 * 1000);
  const frozen21m = { price: 90000, src: "binancews", t: NOW - 21 * 60_000 };
  assert.equal(priceModel("BTC", frozen21m, NOW).stale, true);
  assert.equal(priceModel("BTC", frozen21m, NOW).dataStatus, "delayed");
  assert.equal(classifyStatus(frozen21m, BY_SYM.BTC, NOW), "delayed");
  const fresh = { price: 90000, src: "binancews", t: NOW - 10_000 };
  assert.equal(priceModel("BTC", fresh, NOW).stale, false);
  assert.equal(priceModel("BTC", fresh, NOW).dataStatus, "real-time");
  assert.equal(updateIntervalSec(BY_SYM.BTC, "binancews"), 15);
  assert.equal(updateIntervalSec(BY_SYM.ETH, "coingecko"), 15);
});

test("server wiring: receipt stamps, watchdog, immediate fallback, no bare republish", () => {
  const server = fs.readFileSync(new URL("../server.js", import.meta.url), "utf8");
  assert.match(server, /wsPrices\.set\(d\.s, \{ price, at: wsLastSeenAt \}\)/);
  assert.match(server, /streamSilent\(wsLastSeenAt, wsStartedAt, t\)/);
  assert.match(server, /wsSocket\.terminate\(\)/);
  assert.match(server, /setInterval\(publishMajors, MAJOR_PUBLISH_MS\)/);
  assert.match(server, /majorNeedsFallback\(cache\.prices\[sym\], entry, t\)/);
  assert.match(server, /fetchMajorsFallback/);
  assert.match(server, /put\(sym, entry\.price, "usd", "binancews", false, entry\.at\)/);
  assert.doesNotMatch(server, /if \(btc\) put\("BTC", btc/); // old frozen republish
  assert.doesNotMatch(server, /wsPrices\.set\(d\.s, Number\(d\.c\)\)/); // old bare-price store
});

test("fallback legs run sequentially in one attempt until both majors are written", async () => {
  const order = [];
  const failures = [];
  const ok = await runMajorsFallbackLegs([
    async () => { order.push(0); throw new Error("leg0 down"); },
    async () => { order.push(1); return ["BTC"]; }, // partial: must not stop the walk
    async () => { order.push(2); return ["BTC", "ETH"]; },
    async () => { order.push(3); return ["BTC", "ETH"]; },
  ], (leg, e) => failures.push([leg, e?.message || null]));
  assert.equal(ok, true);
  assert.deepEqual(order, [0, 1, 2]); // stops at first complete success, no pacing wait between legs
  assert.deepEqual(failures, [[0, "leg0 down"], [1, null]]);
  // First leg complete: later legs never run.
  let ran = 0;
  assert.equal(await runMajorsFallbackLegs([
    async () => ["ETH", "BTC"],
    async () => { ran++; return true; },
  ]), true);
  assert.equal(ran, 0);
  // Every leg failing/empty/partial is one failed attempt, not a success.
  assert.equal(await runMajorsFallbackLegs([
    async () => { throw new Error("down"); },
    async () => [],
    async () => ["ETH"],
  ]), false);
  assert.equal(await runMajorsFallbackLegs([]), false);
});

test("keyless ticker parser: internal pair keys, c[0] last price, error envelope throws", () => {
  const payload = { error: [], result: {
    XXBTZUSD: { c: ["97412.50000", "0.01000000"] },
    XETHZUSD: { c: ["3412.25000", "1.50000000"] },
  } };
  assert.deepEqual(parseKrakenMajorsTicker(payload), { BTC: 97412.5, ETH: 3412.25 });
  // Failures arrive as HTTP 200 with a non-empty error array.
  assert.throws(() => parseKrakenMajorsTicker({ error: ["EQuery:Unknown asset pair"] }), /ticker error/);
  // Poisoned / missing shapes yield no prices (leg failure), never NaN writes.
  assert.deepEqual(parseKrakenMajorsTicker(null), {});
  assert.deepEqual(parseKrakenMajorsTicker({ error: [], result: { XXBTZUSD: { c: ["x"] }, XETHZUSD: {} } }), {});
  assert.deepEqual(parseKrakenMajorsTicker({ error: [], result: { XXBTZEUR: { c: ["90000"] } } }), {}); // USD pairs only
});

test("server wiring: sequential legs incl. keyless ticker, neutral health stats, no provider names public", () => {
  const server = fs.readFileSync(new URL("../server.js", import.meta.url), "utf8");
  assert.match(server, /runMajorsFallbackLegs\(legs\.map/);
  assert.match(server, /api\.kraken\.com\/0\/public\/Ticker\?pair=XBTUSD,ETHUSD/);
  assert.match(server, /fromCoinGecko\("bitcoin,ethereum", 0\)/); // next leg is the retry
  assert.match(server, /fromCoinCapBatch\(\["bitcoin", "ethereum"\], 0\)/);
  assert.match(server, /majorsFallbackStats\.legFailures\+\+/);
  assert.doesNotMatch(server, /majorsFallbackLeg\+\+ % 2/); // one-alternating-leg rule gone
  const health = server.slice(server.indexOf('app.get("/api/health"'), server.indexOf('app.get("/api/freshness"'));
  assert.match(health, /majorsStreamAgeSec: ageSecOf\(wsLastSeenAt\)/);
  assert.match(health, /majorsFallback,/);
  assert.match(health, /legAttempts: majorsFallbackStats\.legAttempts/);
  assert.match(health, /lastSuccessAgeSec/);
  assert.doesNotMatch(health, /coingecko|coincap|kraken|binance/i); // neutral public fields only
});
