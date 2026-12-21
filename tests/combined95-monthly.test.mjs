// combined95-monthly.test.mjs — monthly points validation must also
// reject future-dated points, dedupe duplicate days (last valid wins),
// sort ascending, and one symbol's bulkDaily failure must not drop the
// remaining symbols in the run.
import test from "node:test";
import assert from "node:assert/strict";
import { loadMonthly } from "../monthly.js";

const catalog = [
  { sym: "AAA", monthly: true, factor: 1, min: 0.2, max: 10 },
  { sym: "BBB", monthly: true, factor: 1, min: 0.2, max: 10 },
  { sym: "CCC", monthly: true, factor: 1, min: 0.2, max: 10 },
];

function harness(series, bulkDaily) {
  const calls = { bulk: [], save: 0 };
  const cache = { prices: {} };
  const args = {
    bulkDaily: bulkDaily || (async (sym, rows, src) => { calls.bulk.push([sym, rows, src]); return rows.length; }),
    cache,
    saveCache: () => { calls.save++; },
    fetchText: async () => JSON.stringify({ series }),
    catalog,
  };
  return { args, cache, calls };
}

async function captureWarn(fn) {
  const warns = [];
  const orig = console.warn;
  console.warn = (...a) => warns.push(a.join(" "));
  try { return { result: await fn(), warns }; }
  finally { console.warn = orig; }
}

test("future-dated point is skipped; latest stays the last past point", async () => {
  const { args, cache, calls } = harness({
    AAA: [["2026-11-01", 4], ["2999-01-01", 9]],
    BBB: [["2026-12-01", 5]],
  });
  const { result: out, warns } = await captureWarn(() => loadMonthly(args));
  assert.deepEqual(out, { AAA: 1, BBB: 1 });
  assert.deepEqual(calls.bulk[0][1], [{ day: "2026-11-01", close: 4 }]);
  assert.equal(cache.prices.AAA.price, 4);
  assert.equal(cache.prices.AAA.t, Date.parse("2026-11-01T00:00:00Z"));
  assert.equal(calls.save, 1);
  assert.ok(warns.some((w) => w.includes("AAA")), "future point is logged, not silently swallowed");
});

test("series with only future-dated points writes nothing; later series still update", async () => {
  const { args, cache, calls } = harness({
    AAA: [["2999-01-01", 9], ["2999-02-01", 9.5]],
    BBB: [["2026-12-01", 5]],
  });
  const { result: out } = await captureWarn(() => loadMonthly(args));
  assert.deepEqual(out, { BBB: 1 });
  assert.deepEqual(calls.bulk.map(([sym]) => sym), ["BBB"]);
  assert.equal(cache.prices.AAA, undefined);
  assert.equal(cache.prices.BBB.price, 5);
  assert.equal(calls.save, 1);
});

test("a point dated today (UTC) is not future and is accepted", async () => {
  const today = new Date().toISOString().slice(0, 10);
  const { args, cache, calls } = harness({ AAA: [[today, 4]] });
  assert.deepEqual(await loadMonthly(args), { AAA: 1 });
  assert.deepEqual(calls.bulk[0][1], [{ day: today, close: 4 }]);
  assert.equal(cache.prices.AAA.price, 4);
});

test("duplicate days dedupe with last valid point winning", async () => {
  const { args, cache, calls } = harness({
    AAA: [
      ["2026-11-01", 4],
      ["2026-12-01", 4.5],
      ["2026-12-01", 6], // last valid for 2026-12-01 wins
      ["2026-11-01", 999], // out of the wide band: not valid, must not supersede
      ["2026-11-01", "junk"], // malformed: must not supersede
    ],
  });
  const { result: out } = await captureWarn(() => loadMonthly(args));
  assert.deepEqual(out, { AAA: 2 });
  assert.deepEqual(calls.bulk[0][1], [
    { day: "2026-11-01", close: 4 },
    { day: "2026-12-01", close: 6 },
  ]);
  assert.equal(cache.prices.AAA.price, 6);
});

test("unsorted series is written ascending and latest is chronological, not last element", async () => {
  const { args, cache, calls } = harness({
    AAA: [["2026-12-01", 6], ["2026-10-01", 3], ["2026-11-01", 4]],
  });
  assert.deepEqual(await loadMonthly(args), { AAA: 3 });
  assert.deepEqual(calls.bulk[0][1], [
    { day: "2026-10-01", close: 3 },
    { day: "2026-11-01", close: 4 },
    { day: "2026-12-01", close: 6 },
  ]);
  assert.equal(cache.prices.AAA.price, 6);
  assert.equal(cache.prices.AAA.t, Date.parse("2026-12-01T00:00:00Z"));
});

test("unsorted tail outside strict band does not reject a valid chronological latest", async () => {
  // 20 is inside the wide history band (max 10 * 2.5) but outside the
  // strict latest band; as the last array element it used to reject
  // the whole series even though the chronological latest is 5.
  const { args, cache, calls } = harness({
    AAA: [["2026-12-01", 5], ["2026-11-01", 20]],
  });
  assert.deepEqual(await loadMonthly(args), { AAA: 2 });
  assert.deepEqual(calls.bulk[0][1], [
    { day: "2026-11-01", close: 20 },
    { day: "2026-12-01", close: 5 },
  ]);
  assert.equal(cache.prices.AAA.price, 5);
});

test("one symbol's bulkDaily throw does not drop remaining symbols", async () => {
  const seen = [];
  const { args, cache, calls } = harness(
    {
      AAA: [["2026-12-01", 4]],
      BBB: [["2026-12-01", 5]],
      CCC: [["2026-12-01", 6]],
    },
    async (sym, rows) => {
      seen.push(sym);
      if (sym === "BBB") throw new Error("write failed for BBB");
      return rows.length;
    },
  );
  const { result: out, warns } = await captureWarn(() => loadMonthly(args));
  assert.deepEqual(seen, ["AAA", "BBB", "CCC"], "symbols after the failure are still attempted");
  assert.deepEqual(out, { AAA: 1, CCC: 1 });
  assert.equal(cache.prices.AAA.price, 4);
  assert.equal(cache.prices.BBB, undefined, "failed symbol is not cached as updated");
  assert.equal(cache.prices.CCC.price, 6);
  assert.equal(calls.save, 1, "saveCache still runs");
  assert.ok(warns.some((w) => w.includes("BBB") && w.includes("write failed for BBB")),
    "failure is logged with symbol and cause, not silently swallowed");
});

test("every bulkDaily throwing resolves empty, still saves cache, logs each failure", async () => {
  const { args, cache, calls } = harness(
    { AAA: [["2026-12-01", 4]], BBB: [["2026-12-01", 5]] },
    async (sym) => { throw new Error(`down: ${sym}`); },
  );
  const { result: out, warns } = await captureWarn(() => loadMonthly(args));
  assert.deepEqual(out, {});
  assert.deepEqual(cache.prices, {});
  assert.equal(calls.save, 1);
  assert.ok(warns.some((w) => w.includes("AAA")));
  assert.ok(warns.some((w) => w.includes("BBB")));
});
