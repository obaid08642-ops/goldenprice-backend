import assert from "node:assert/strict";
import { emptyState, seed, check, drainPending, requeuePending } from "../gateway/src/ratelimit.js";

const NOW = Date.UTC(2026, 11, 22, 3, 0, 0);
const LIM = { perMin: 10, daily: 10, monthly: 10 };

// Invalid cost fails closed and mutates nothing (was: -5 credited the
// counters, NaN poisoned them forever and every later cost passed).
for (const cost of [-5, 0, NaN, Infinity, "5", true, null, {}]) {
  const st = emptyState();
  const r = check(st, { cost, limits: LIM, nowMs: NOW });
  assert.equal(r.ok, false, String(cost));
  assert.equal(st.day.n, 0, String(cost));
  assert.deepEqual(st.pending, {}, String(cost));
}
// After a NaN attempt the quota still binds.
{
  const st = emptyState();
  check(st, { cost: NaN, limits: LIM, nowMs: NOW });
  assert.equal(check(st, { cost: 11, limits: LIM, nowMs: NOW }).ok, false);
  assert.equal(check(st, { cost: 10, limits: LIM, nowMs: NOW }).ok, true);
}

// Malformed limits fail closed; documented 0/null = no cap still works.
for (const bad of [NaN, Infinity, -1, "10", true]) {
  const st = emptyState();
  assert.equal(check(st, { cost: 1, limits: { daily: bad }, nowMs: NOW }).ok, false, String(bad));
}
assert.equal(check(emptyState(), { cost: 9999, limits: { perMin: 0, daily: null }, nowMs: NOW }).ok, true);

// Poisoned persisted state is sanitized, not obeyed.
{
  const st = emptyState();
  st.day = { date: "2026-12-22", n: NaN };
  st.month = { ym: "2026-12", n: "x" };
  st.minute = [{ t: NOW, c: NaN }, { t: "x", c: 5 }, null, { t: NOW, c: 3 }];
  const r = check(st, { cost: 8, limits: LIM, nowMs: NOW });
  assert.equal(r.ok, false); // 3 valid minute units + 8 > 10
  assert.equal(r.usedDay, 0);
  assert.equal(check(st, { cost: 7, limits: LIM, nowMs: NOW }).ok, true);
  assert.equal(st.day.n, 7);
  assert.equal(st.month.n, 7);
}

// Seed bases: only finite positive numbers count.
{
  const st = seed(emptyState(),
    { baseDay: -50, baseDayDate: "2026-12-22", baseMonth: Infinity, baseMonthYm: "2026-12" }, NOW);
  assert.equal(st.day.n, 0);
  assert.equal(st.month.n, 0);
  const ok = seed(emptyState(),
    { baseDay: 498, baseDayDate: "2026-12-22", baseMonth: 498, baseMonthYm: "2026-12" }, NOW);
  assert.equal(ok.day.n, 498);
}

// Pending drain/requeue drop poisoned deltas instead of flushing them.
{
  const st = emptyState();
  st.pending = { "2026-12-22": 5, "2026-12-21": NaN, "2026-12-20": -3 };
  assert.deepEqual(drainPending(st), [{ day: "2026-12-22", hits: 5, credits: 5, bytes: 0 }]);
  requeuePending(st, [{ day: "2026-12-22", hits: NaN }, { day: "2026-12-22", hits: 2 }, null, { hits: 9 }]);
  assert.deepEqual(st.pending, { "2026-12-22": { hits: 2, credits: 2, bytes: 0 } });
}

// Invalid clock fails closed instead of throwing RangeError.
assert.equal(check(emptyState(), { cost: 1, limits: LIM, nowMs: NaN }).ok, false);

// Normal path unchanged.
{
  const st = emptyState();
  const r = check(st, { cost: 5, limits: LIM, nowMs: NOW });
  assert.deepEqual([r.ok, r.usedDay, r.usedMonth, r.remainingDay], [true, 5, 5, 5]);
  assert.deepEqual(st.pending, { "2026-12-22": { hits: 1, credits: 5, bytes: 0 } });
}

console.log("combined117 gateway-ratelimit-numeric: PASS");
