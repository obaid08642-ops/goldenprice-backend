// monthly-malformed-series.test.mjs — one malformed upstream series/point
// must not sink the whole Pink Sheet run. Regression tests for the defect
// where a null point threw TypeError out of loadMonthly (every later
// series lost its update, saveCache never ran), a non-array series threw
// "pts.map is not a function", an invalid day reached bulkDaily and
// cached t: NaN, and `true` coerced to a close of 1.
import test from "node:test";
import assert from "node:assert/strict";
import { loadMonthly } from "../monthly.js";

const catalog = [
  { sym: "BAD", monthly: true, factor: 1, min: 0.2, max: 10 },
  { sym: "TEA", monthly: true, factor: 1, min: 0.2, max: 10 },
];

function harness(series) {
  const calls = { bulk: [], save: 0 };
  const cache = { prices: {} };
  const args = {
    bulkDaily: async (sym, rows, src) => { calls.bulk.push([sym, rows, src]); return rows.length; },
    cache,
    saveCache: () => { calls.save++; },
    fetchText: async () => JSON.stringify({ series }),
    catalog,
  };
  return { args, cache, calls };
}

test("null point is skipped; its series and later series still update", async () => {
  const { args, cache, calls } = harness({
    BAD: [["2026-11-01", 4], null, ["2026-12-01", 4.5]],
    TEA: [["2026-12-01", 5]],
  });
  const out = await loadMonthly(args);
  assert.deepEqual(out, { BAD: 2, TEA: 1 });
  assert.deepEqual(calls.bulk[0][1], [
    { day: "2026-11-01", close: 4 },
    { day: "2026-12-01", close: 4.5 },
  ]);
  assert.equal(calls.save, 1, "saveCache runs despite the malformed point");
  assert.equal(cache.prices.BAD.price, 4.5);
  assert.ok(Number.isFinite(cache.prices.BAD.t));
  assert.equal(cache.prices.TEA.price, 5);
});

test("non-array series is skipped, not fatal to later series", async () => {
  const { args, cache, calls } = harness({
    BAD: "oops",
    TEA: [["2026-12-01", 5]],
  });
  assert.deepEqual(await loadMonthly(args), { TEA: 1 });
  assert.deepEqual(calls.bulk.map(([sym]) => sym), ["TEA"]);
  assert.equal(calls.save, 1);
  assert.equal(cache.prices.BAD, undefined);
});

test("invalid days and non-number values never reach bulkDaily or cache", async () => {
  const { args, cache, calls } = harness({
    BAD: [
      ["not-a-date", 4],
      ["2026-02-31", 4], // rollover date Date.parse would normalise
      ["2026-12-01", true], // used to coerce to close 1
      ["2026-12-01", "5"], // string value, not a number
      ["2026-12-01", null],
      "junk",
      ["2026-12-01", 6],
    ],
    TEA: [["2026-12-01", 5]],
  });
  assert.deepEqual(await loadMonthly(args), { BAD: 1, TEA: 1 });
  assert.deepEqual(calls.bulk[0][1], [{ day: "2026-12-01", close: 6 }]);
  assert.equal(cache.prices.BAD.price, 6);
  assert.ok(Number.isFinite(cache.prices.BAD.t), "cached timestamp is never NaN");
  assert.equal(calls.save, 1);
});

test("all-malformed payload resolves empty and still saves cache", async () => {
  const { args, cache, calls } = harness({ BAD: [null], TEA: 42 });
  assert.deepEqual(await loadMonthly(args), {});
  assert.equal(calls.bulk.length, 0);
  assert.equal(calls.save, 1);
  assert.deepEqual(cache.prices, {});
});
