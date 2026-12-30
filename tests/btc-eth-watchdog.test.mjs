// BTC/ETH stream watchdog + stale honesty (2026-12-24 live freeze:
// 21–26 minutes frozen, stale:false, advertised 15 s cadence).
// Run: node --test tests/btc-eth-watchdog.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {
  MAJOR_PUBLISH_MS, STREAM_FRESH_MS, STREAM_SILENCE_MS, MAJOR_STALE_MS,
  streamEntryFresh, streamSilent, majorNeedsFallback, fallbackDue, reconnectDelayMs,
} from "../crypto-watchdog.js";
import { classifyStatus, priceModel, staleWindowMs, updateIntervalSec } from "../data-quality.js";
import { BY_SYM } from "../catalog.js";

const NOW = Date.UTC(2026, 11, 24, 12, 0, 0);

test("cadence constants match the advertised 15 s publish and 60 s stale window", () => {
  assert.equal(MAJOR_PUBLISH_MS, 15_000);
  assert.equal(MAJOR_STALE_MS, 60_000);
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

test("fallback is immediate once a stored major ages past 60 s", () => {
  const frozen = { price: 90000, at: NOW - 21 * 60_000 };
  assert.equal(majorNeedsFallback({ price: 90000, t: NOW - 61_000 }, frozen, NOW), true);
  assert.equal(majorNeedsFallback(null, frozen, NOW), true);
  assert.equal(majorNeedsFallback({ price: 90000, t: NOW - 59_000 }, frozen, NOW), false);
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
