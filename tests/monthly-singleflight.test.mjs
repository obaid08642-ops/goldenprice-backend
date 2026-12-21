// monthly-singleflight.test.mjs — loadMonthly must run once for
// concurrent callers (boot timeout / 6-day interval / heal path in
// server.js are uncoordinated), and a failure must clear the slot so
// the next call retries instead of replaying the rejection forever.
import test from "node:test";
import assert from "node:assert/strict";
import { loadMonthly } from "../monthly.js";

const catalog = [{ sym: "TEA", monthly: true, factor: 1, min: 0.2, max: 10 }];
const payload = JSON.stringify({ series: { TEA: [["2026-11-01", 4], ["2026-12-01", 5]] } });

function harness(fetchText) {
  const calls = { bulk: [], save: 0 };
  const cache = { prices: {} };
  const args = {
    bulkDaily: async (sym, rows, src) => { calls.bulk.push([sym, rows, src]); return rows.length; },
    cache,
    saveCache: () => { calls.save++; },
    fetchText,
    catalog,
  };
  return { args, cache, calls };
}

test("concurrent callers share one run: one fetch, one write pass, same result", async () => {
  let fetchCalls = 0, release;
  const gate = new Promise((res) => { release = res; });
  const { args, cache, calls } = harness(async () => { fetchCalls++; await gate; return payload; });

  const p1 = loadMonthly(args);
  const p2 = loadMonthly(args);
  const p3 = loadMonthly(args);
  assert.equal(fetchCalls, 1, "second/third callers must not start another fetch while one is in flight");

  release();
  const [r1, r2, r3] = await Promise.all([p1, p2, p3]);
  assert.equal(r1, r2, "concurrent callers share the same result object");
  assert.equal(r2, r3);
  assert.deepEqual(r1, { TEA: 2 });
  assert.equal(fetchCalls, 1);
  assert.equal(calls.bulk.length, 1, "bulkDaily write pass runs once, not once per caller");
  assert.deepEqual(calls.bulk[0][0], "TEA");
  assert.equal(calls.save, 1, "saveCache runs once");
  assert.equal(cache.prices.TEA.price, 5);
  assert.equal(cache.prices.TEA.src, "worldbank-pinksheet");

  // Settled success clears the slot: a later (sequential) call re-runs,
  // so the 6-day interval still refreshes instead of serving a cached run.
  const again = await loadMonthly(args);
  assert.deepEqual(again, { TEA: 2 });
  assert.equal(fetchCalls, 2, "call after settle starts a fresh run");
  assert.equal(calls.save, 2);
});

test("concurrent failure is shared once, then retry after failure runs fresh", async () => {
  let fetchCalls = 0, rejectGate;
  const gate = new Promise((_, rej) => { rejectGate = rej; });
  const boom = new Error("pinksheet fetch failed");
  const { args, cache, calls } = harness(async () => {
    fetchCalls++;
    if (fetchCalls === 1) { await gate; throw boom; }
    return payload;
  });

  const p1 = loadMonthly(args);
  const p2 = loadMonthly(args);
  assert.equal(fetchCalls, 1, "concurrent caller joins the failing run instead of fetching again");
  rejectGate(boom);
  const settled = await Promise.allSettled([p1, p2]);
  assert.deepEqual(settled.map((s) => s.status), ["rejected", "rejected"]);
  assert.equal(settled[0].reason, boom, "original error propagates unchanged");
  assert.equal(settled[1].reason, boom, "joining caller sees the same rejection");
  assert.equal(calls.bulk.length, 0);
  assert.equal(calls.save, 0);

  // Failure cleared the slot: the next call retries and can succeed.
  const retried = await loadMonthly(args);
  assert.deepEqual(retried, { TEA: 2 });
  assert.equal(fetchCalls, 2, "retry after failure performs a new fetch");
  assert.equal(calls.bulk.length, 1);
  assert.equal(calls.save, 1);
  assert.equal(cache.prices.TEA.price, 5);
});
