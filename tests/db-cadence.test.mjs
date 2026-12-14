// Database touch cadence: aligned snapshot caches, batched writes, touch
// accounting and the compute-hour model.
// Run: node --test tests/db-cadence.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  CadenceCache, KeyedCadenceCache, WindowFlusher, TouchTracker,
  aggregateTicks, mergeQueuedTicks, applyQueuedDaily, cuModel,
  nextWindowBoundary, alignedExpiry, windowMsFromEnv, DEFAULT_WINDOW_MS,
} from "../db-cadence.js";

const MIN = 60 * 1000;

test("window env override clamps to 1..60 minutes, default 15", () => {
  assert.equal(windowMsFromEnv({}), DEFAULT_WINDOW_MS);
  assert.equal(windowMsFromEnv({ DB_CADENCE_WINDOW_MIN: "1" }), MIN);
  assert.equal(windowMsFromEnv({ DB_CADENCE_WINDOW_MIN: "999" }), 60 * MIN);
  assert.equal(windowMsFromEnv({ DB_CADENCE_WINDOW_MIN: "junk" }), DEFAULT_WINDOW_MS);
});

test("expiry aligns to window boundaries with a minimum age", () => {
  const w = 15 * MIN;
  assert.equal(nextWindowBoundary(0, w), w);
  assert.equal(nextWindowBoundary(w - 1, w), w);
  // Loaded just before a boundary: valid until the following one.
  assert.equal(alignedExpiry(w - MIN, w), 2 * w);
  // Loaded just after a boundary: valid until the next.
  assert.equal(alignedExpiry(w + MIN, w), 2 * w);
});

test("snapshot cache loads once per window, single-flight, then refreshes", async () => {
  let t = 16 * MIN, loads = 0;
  const c = new CadenceCache({ windowMs: 15 * MIN, now: () => t, load: async () => ++loads });
  assert.deepEqual(await Promise.all([c.get(), c.get(), c.get()]), [1, 1, 1]);
  t += 5 * MIN; // inside the window: memory only
  assert.equal(await c.get(), 1);
  assert.equal(loads, 1);
  t = 31 * MIN; // past the aligned expiry (30 min boundary)
  assert.equal(await c.get(), 2);
  assert.equal(c.stats().loads, 2);
});

test("alert snapshot: local mutations are visible immediately, no reload", async () => {
  let t = 16 * MIN, loads = 0;
  const c = new CadenceCache({
    windowMs: 15 * MIN, now: () => t,
    load: async () => { loads++; return [{ id: 1 }, { id: 2 }]; },
  });
  assert.equal((await c.get()).length, 2);
  c.removeWhere((a) => a.id === 1); // fired alert dropped in place
  assert.deepEqual((await c.get()).map((a) => a.id), [2]);
  assert.equal(loads, 1);
  c.invalidate(); // newly created alert forces one reload
  assert.equal((await c.get()).length, 2);
  assert.equal(loads, 2);
});

test("invalidation during a load prevents caching the pre-mutation value", async () => {
  let t = 16 * MIN, loads = 0, release;
  const c = new CadenceCache({
    windowMs: 15 * MIN, now: () => t,
    load: () => new Promise((r) => { loads++; release = () => r(loads); }),
  });
  const first = c.get();
  c.invalidate();
  release();
  assert.equal(await first, 1);
  const second = c.get(); // not cached: loads again
  release();
  assert.equal(await second, 2);
  assert.equal(loads, 2);
});

test("stale snapshot is served on load error and retried next window", async () => {
  let t = 16 * MIN, fail = false, loads = 0;
  const c = new CadenceCache({
    windowMs: 15 * MIN, now: () => t,
    load: async () => { loads++; if (fail) throw new Error("db down"); return "ok"; },
  });
  assert.equal(await c.get(), "ok");
  t = 31 * MIN; fail = true;
  assert.equal(await c.get(), "ok"); // stale, not an exception
  t += MIN;
  assert.equal(await c.get(), "ok"); // no retry storm inside the window
  assert.equal(loads, 2);
  t = 46 * MIN; fail = false;
  assert.equal(await c.get(), "ok");
  assert.equal(loads, 3);
});

test("keyed cache separates keys and caps memory", async () => {
  let t = 16 * MIN;
  const kc = new KeyedCadenceCache({ windowMs: 15 * MIN, now: () => t, maxKeys: 2 });
  assert.equal(await kc.get("GOLD|365", async () => "g"), "g");
  assert.equal(await kc.get("SILVER|365", async () => "s"), "s");
  assert.equal(await kc.get("GOLD|365", async () => "other"), "g");
  await kc.get("BTC|30", async () => "b");
  assert.equal(kc.stats().keys, 2);
});

test("window flusher batches to the boundary and flushes queues together", async () => {
  let t = 16 * MIN;
  const timers = [];
  const f = new WindowFlusher({
    windowMs: 15 * MIN, now: () => t,
    setTimer: (fn, delay) => { const h = { fn, delay, unref() {} }; timers.push(h); return h; },
    clearTimer: () => {},
  });
  const ticks = [{ symbol: "GOLD", price: 1, ts: t }], hits = new Map([["/en/", 3]]);
  const flushed = [];
  f.register("ticks", { size: () => ticks.length, oldestAt: () => ticks[0]?.ts || 0, flush: async () => { flushed.push("ticks"); const n = ticks.length; ticks.length = 0; return n; } });
  f.register("hits", { size: () => hits.size, oldestAt: () => t, flush: async () => { flushed.push("hits"); const n = hits.size; hits.clear(); return n; } });
  f.poke(); f.poke();
  assert.equal(timers.length, 1); // one timer for the whole window
  assert.equal(timers[0].delay, 14 * MIN); // next boundary at 30 min
  assert.equal(f.stats().queued, 2);
  t = 30 * MIN;
  timers[0].fn();
  await f.inflight;
  assert.deepEqual(flushed, ["ticks", "hits"]);
  assert.equal(f.stats().queued, 0);
  assert.equal(f.stats().flushes, 1);
});

test("flush failure re-queues for the next window, never a tight retry", async () => {
  let t = 16 * MIN;
  const timers = [];
  const f = new WindowFlusher({
    windowMs: 15 * MIN, now: () => t,
    setTimer: (fn, delay) => { const h = { fn, delay, unref() {} }; timers.push(h); return h; },
    clearTimer: () => {},
  });
  const q = [1];
  f.register("ticks", { size: () => q.length, oldestAt: () => t, flush: async () => { throw new Error("db down"); } });
  await f.flushNow("test");
  assert.equal(f.stats().failures, 1);
  assert.equal(q.length, 1); // hook kept its items
  assert.equal(timers.length, 1); // re-armed for next boundary
  assert.equal(timers[0].delay, 14 * MIN);
});

test("tick aggregation builds exact daily OHLC per symbol and day", () => {
  const d1 = Date.UTC(2026, 11, 10, 23, 50), d2 = Date.UTC(2026, 11, 11, 0, 5);
  const rows = aggregateTicks([
    { symbol: "GOLD", price: 105, src: "a", ts: d1 + 5 * MIN },
    { symbol: "GOLD", price: 100, src: "a", ts: d1 },
    { symbol: "GOLD", price: 110, src: "b", ts: d2 },
    { symbol: "SILVER", price: 50, src: "a", ts: d1 },
  ]);
  assert.deepEqual(rows.find((r) => r.symbol === "GOLD" && r.day === "2026-12-10"),
    { symbol: "GOLD", day: "2026-12-10", open: 100, high: 105, low: 100, close: 105, n: 2, src: "a" });
  assert.deepEqual(rows.find((r) => r.symbol === "GOLD" && r.day === "2026-12-11"),
    { symbol: "GOLD", day: "2026-12-11", open: 110, high: 110, low: 110, close: 110, n: 1, src: "b" });
});

test("queued ticks merge into ticks/history reads exactly", () => {
  const t0 = Date.UTC(2026, 11, 11, 10, 0);
  const queued = [
    { symbol: "GOLD", price: 102, src: "a", ts: t0 + 10 * MIN },
    { symbol: "GOLD", price: 99, src: "a", ts: t0 + 5 * MIN },
    { symbol: "SILVER", price: 1, src: "a", ts: t0 + 5 * MIN },
  ];
  const merged = mergeQueuedTicks([{ ts: new Date(t0).toISOString(), value: 100 }], queued, "GOLD", t0);
  assert.deepEqual(merged.map((r) => r.value), [100, 99, 102]);

  const daily = applyQueuedDaily(
    [{ date: "2026-12-11", value: 100, open: 98, high: 101, low: 97, src: "a" }],
    queued, "GOLD");
  assert.deepEqual(daily, [{ date: "2026-12-11", value: 102, open: 98, high: 102, low: 97, src: "a" }]);

  const fresh = applyQueuedDaily([], queued, "GOLD");
  assert.deepEqual(fresh, [{ date: "2026-12-11", value: 102, open: 99, high: 102, low: 99, src: "a" }]);
});

test("touch tracker reports last hour, 24h and last-touch age", () => {
  let t = 100 * 3600 * 1000;
  const tr = new TouchTracker({ now: () => t });
  tr.record(); t += 30 * MIN; tr.record(); t += 40 * MIN; tr.record();
  const s = tr.stats();
  assert.equal(s.touchesLastHour, 2);
  assert.equal(s.touchesLast24h, 3);
  assert.equal(s.lastTouchAgeSec, 0);
  t += 10 * MIN;
  assert.equal(tr.stats().lastTouchAgeSec, 600);
});

test("compute model: always-on ~183 CU-h, 15-minute windows ~61-67", () => {
  const base = cuModel({});
  assert.equal(base.alwaysOnCuHours, 182.6);
  assert.equal(base.wakesPerMonth, 2922);
  assert.ok(base.cuHours >= 61 && base.cuHours <= 67, `cuHours=${base.cuHours}`);
  // Even 40 extra isolated user-driven wakes a day stay under the 100 free.
  assert.ok(cuModel({ extraWakesPerDay: 40 }).cuHours < 100);
  // A 5-minute cadence never scales to zero (tail fills the gap).
  assert.ok(cuModel({ windowMin: 5 }).cuHours > 150);
});

test("circuit breaker: failed load with no stale value is not retried until backoff", async () => {
  let t = 1_700_000_000_000, calls = 0;
  const c = new CadenceCache({ windowMs: 6 * 60 * MIN, now: () => t, load: async () => { calls++; throw new Error("quota"); } });
  await assert.rejects(() => c.get(), /quota/);
  await assert.rejects(() => c.get(), /quota/);
  t += 5 * MIN;
  await assert.rejects(() => c.get(), /quota/);
  assert.equal(calls, 1); // negative-cached, DB not hammered
  t += 11 * MIN; // past the 15-minute backoff cap
  await assert.rejects(() => c.get(), /quota/);
  assert.equal(calls, 2);
  c.invalidate();
  await assert.rejects(() => c.get(), /quota/);
  assert.equal(calls, 3); // invalidate clears the breaker
});
