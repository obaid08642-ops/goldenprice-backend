// Brief stampede: /api/brief caches for 30 min in server.js, but the
// cache check-then-build had no singleflight — at expiry every concurrent
// request ran its own full catalogue walk (measured pre-fix: 20 callers,
// 157-asset catalogue => 20 getOverview calls, 3160 dailyHistory calls,
// peak 160 history calls in flight). buildBrief/buildWeeklyBrief now
// share one in-flight build, the monthly.js pattern.
import test from "node:test";
import assert from "node:assert/strict";
import { buildBrief, buildWeeklyBrief } from "../brief.js";

const catalog = Array.from({ length: 157 }, (_, i) => ({ sym: i === 0 ? "GOLD" : `S${i}`, name: `N${i}`, kind: "x" }));
const bySym = Object.fromEntries(catalog.map((c) => [c.sym, c]));

function deps() {
  const calls = { ov: 0, hist: 0 };
  return {
    calls,
    getOverview: async () => { calls.ov++; await new Promise((r) => setTimeout(r, 5)); return { updated: "t", items: {} }; },
    dailyHistory: async () => {
      calls.hist++;
      await new Promise((r) => setTimeout(r, 2));
      // 13th anchors the weekly change; 19th->20th is the daily change.
      return [{ date: "2026-12-13", value: 100 }, { date: "2026-12-19", value: 105 }, { date: "2026-12-20", value: 110 }];
    },
    catalog, bySym,
  };
}

test("20 concurrent buildBrief callers share one catalogue walk", async () => {
  const d = deps();
  const out = await Promise.all(Array.from({ length: 20 }, () => buildBrief(d)));
  assert.equal(d.calls.ov, 1);
  // 157 symbols x 10d (headline deduped by the per-build memo) + GOLD 370d.
  assert.equal(d.calls.hist, 158);
  for (const o of out) assert.equal(o, out[0]);
  assert.equal(out[0].levels[0].sym, "GOLD");
  assert.equal(out[0].gainers.length, 5);
});

test("concurrent buildWeeklyBrief callers share one walk; daily and weekly stay independent", async () => {
  const d = deps();
  const [weekly, daily] = await Promise.all([
    Promise.all(Array.from({ length: 10 }, () => buildWeeklyBrief(d))),
    buildBrief(d),
  ]);
  for (const o of weekly) assert.equal(o, weekly[0]);
  assert.equal(weekly[0].moverCount, 157);
  assert.notEqual(daily, weekly[0]);
  assert.equal(d.calls.ov, 2); // one daily build + one weekly build, no more
});

test("a failed build is shared, then the slot clears so a retry rebuilds", async () => {
  let ov = 0;
  const bad = {
    getOverview: async () => { ov++; throw new Error("overview down"); },
    dailyHistory: async () => [], catalog, bySym,
  };
  const settled = await Promise.allSettled([buildBrief(bad), buildBrief(bad), buildBrief(bad)]);
  assert.equal(ov, 1);
  for (const s of settled) { assert.equal(s.status, "rejected"); assert.match(s.reason.message, /overview down/); }
  const d = deps();
  const ok = await buildBrief(d);
  assert.equal(ok.levels[0].sym, "GOLD");
});

test("sequential calls are not cached beyond the in-flight build", async () => {
  const d = deps();
  const a = await buildBrief(d);
  const b = await buildBrief(d);
  assert.notEqual(a, b);
  assert.equal(d.calls.ov, 2);
  assert.deepEqual(a, b);
});
