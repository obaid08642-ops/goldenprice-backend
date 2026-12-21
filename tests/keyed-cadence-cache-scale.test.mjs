// KeyedCadenceCache scale bound: maxKeys must bound concurrent loads,
// not just retained entries. Regression: soonest-expiry eviction evicted
// in-flight entries first (expiresAt 0), so a scan of N distinct keys
// ran N concurrent loads despite the cap, and re-asking an evicted
// in-flight key started a duplicate load.
// Run: node --test tests/keyed-cadence-cache-scale.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { KeyedCadenceCache } from "../db-cadence.js";

const tick = () => new Promise((r) => setTimeout(r, 10));
// Fail fast instead of hanging the suite if admission ever wedges.
const within = (p, ms = 2000) => Promise.race([
  p, new Promise((_, reject) => setTimeout(() => reject(new Error("timed out (admission wedged)")), ms)),
]);

test("distinct-key scan: concurrent loaders never exceed maxKeys", async () => {
  const kc = new KeyedCadenceCache({ maxKeys: 8 });
  let started = 0, concurrent = 0, peak = 0;
  const releases = [];
  const ps = [];
  for (let i = 0; i < 64; i++) {
    ps.push(kc.get(`k${i}`, () => new Promise((resolve) => {
      started++; concurrent++; peak = Math.max(peak, concurrent);
      releases.push(() => { concurrent--; resolve(i); });
    })));
  }
  await tick();
  assert.equal(started, 8, "only maxKeys loaders may start while all block");
  assert.equal(kc.entries.size, 8);
  let settled = 0;
  for (const p of ps) p.then(() => settled++);
  while (settled < 64) {
    for (const release of releases.splice(0)) release();
    await tick();
    assert.ok(kc.entries.size <= 8, "retained entries stay capped");
  }
  assert.deepEqual(await within(Promise.all(ps)), Array.from({ length: 64 }, (_, i) => i));
  assert.equal(peak, 8);
  assert.equal(started, 64, "every key eventually loads exactly once");
});

test("re-asking an in-flight key at capacity shares its load, no duplicate", async () => {
  const kc = new KeyedCadenceCache({ maxKeys: 2 });
  const releases = [];
  const blocking = (v) => () => new Promise((resolve) => releases.push(() => resolve(v)));
  const a = kc.get("a", blocking("A"));
  const b = kc.get("b", blocking("B"));
  let dupStarted = 0;
  const a2 = kc.get("a", async () => { dupStarted++; return "dup"; });
  await tick();
  assert.equal(dupStarted, 0);
  for (const release of releases.splice(0)) release();
  assert.equal(await within(a), "A");
  assert.equal(await within(a2), "A");
  assert.equal(await within(b), "B");
  assert.equal(dupStarted, 0);
});

test("negative: a rejected load frees its slot for a waiting key", async () => {
  const kc = new KeyedCadenceCache({ maxKeys: 1 });
  let releaseBad;
  const bad = kc.get("bad", () => new Promise((_, reject) => { releaseBad = () => reject(new Error("db down")); }));
  const good = kc.get("good", async () => "ok");
  await tick();
  releaseBad();
  await assert.rejects(within(bad), /db down/);
  assert.equal(await within(good), "ok", "waiter admitted after rejection, not wedged");
});

test("negative: a synchronously throwing loader does not wedge the cache", async () => {
  const kc = new KeyedCadenceCache({ maxKeys: 1 });
  await assert.rejects(within(kc.get("boom", () => { throw new Error("sync boom"); })), /sync boom/);
  assert.equal(await within(kc.get("next", async () => "ok")), "ok");
});

test("maxKeys below 1 is clamped so admission cannot wait forever", async () => {
  const kc = new KeyedCadenceCache({ maxKeys: 0 });
  assert.equal(kc.maxKeys, 1);
  assert.equal(await within(kc.get("x", async () => 42)), 42);
});
