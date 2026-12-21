// KeyedCadenceCache admission-queue bound: maxKeys bounded retained
// entries and concurrent loads, but the FIFO waiter queue behind them
// was unbounded — a distinct-key flood while loads block retained one
// closure per caller (probe before the fix: maxKeys 2, 5,000 distinct
// keys -> 4,998 waiting) and drained via O(n^2) Array.shift().
// Run: node --test tests/keyed-cadence-queue-bound.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { KeyedCadenceCache } from "../db-cadence.js";

const tick = () => new Promise((r) => setTimeout(r, 10));
const within = (p, ms = 2000) => Promise.race([
  p, new Promise((_, reject) => setTimeout(() => reject(new Error("timed out (admission wedged)")), ms)),
]);

test("distinct-key flood: queue is capped, excess rejected 503, admitted still load", async () => {
  const kc = new KeyedCadenceCache({ maxKeys: 2, maxWaiters: 4 });
  const releases = [];
  const ps = [];
  for (let i = 0; i < 100; i++) {
    ps.push(kc.get(`k${i}`, () => new Promise((resolve) => {
      releases.push(() => resolve(i));
    })).then((v) => ({ ok: v }), (e) => ({ err: e })));
  }
  await tick();
  assert.equal(kc.entries.size, 2, "only maxKeys loaders start");
  assert.equal(kc.stats().waiting, 4, "queue stops at maxWaiters, not 98");
  assert.equal(kc.stats().rejectedWaiters, 94);
  // Drain: the 2 in flight + 4 queued all resolve with their own values.
  let settled = 0;
  for (const p of ps) p.then(() => settled++);
  while (settled < 100) {
    for (const release of releases.splice(0)) release();
    await tick();
    assert.ok(kc.stats().waiting <= 4, "waiting never exceeds the cap while draining");
  }
  const results = await within(Promise.all(ps));
  assert.deepEqual(results.slice(0, 6).map((r) => r.ok), [0, 1, 2, 3, 4, 5]);
  for (const r of results.slice(6)) {
    assert.equal(r.err.code, "KEYED_CACHE_QUEUE_FULL");
    assert.equal(r.err.status, 503);
  }
  assert.equal(kc.stats().waiting, 0);
});

test("default maxWaiters is 8 per load slot; invalid values fall back, 0 means no queueing", async () => {
  assert.equal(new KeyedCadenceCache({ maxKeys: 8 }).maxWaiters, 64);
  assert.equal(new KeyedCadenceCache({}).maxWaiters, 4096);
  assert.equal(new KeyedCadenceCache({ maxKeys: 2, maxWaiters: NaN }).maxWaiters, 16);
  assert.equal(new KeyedCadenceCache({ maxKeys: 2, maxWaiters: -5 }).maxWaiters, 0);

  const kc = new KeyedCadenceCache({ maxKeys: 1, maxWaiters: 0 });
  let release;
  const first = kc.get("a", () => new Promise((resolve) => { release = () => resolve("A"); }));
  await assert.rejects(within(kc.get("b", async () => "B")),
    (e) => e.code === "KEYED_CACHE_QUEUE_FULL" && e.status === 503);
  release();
  assert.equal(await within(first), "A");
  // Slot freed: the previously rejected key loads normally on retry.
  assert.equal(await within(kc.get("b", async () => "B")), "B");
});

test("re-asking an in-flight or queued key never consumes queue space twice over the cap", async () => {
  const kc = new KeyedCadenceCache({ maxKeys: 1, maxWaiters: 1 });
  const releases = [];
  const blocking = (v) => () => new Promise((resolve) => releases.push(() => resolve(v)));
  const a = kc.get("a", blocking("A"));
  const b = kc.get("b", blocking("B")); // the one queued waiter
  // "a" is already in flight: shares its load, no queue slot needed,
  // so it is admitted even though the queue is full.
  const a2 = kc.get("a", async () => "dup");
  await assert.rejects(within(kc.get("c", async () => "C")),
    (e) => e.code === "KEYED_CACHE_QUEUE_FULL");
  await tick();
  for (const release of releases.splice(0)) release();
  assert.equal(await within(a), "A");
  assert.equal(await within(a2), "A");
  await tick();
  for (const release of releases.splice(0)) release();
  assert.equal(await within(b), "B");
  assert.equal(kc.stats().waiting, 0);
  assert.equal(kc.stats().rejectedWaiters, 1);
});
