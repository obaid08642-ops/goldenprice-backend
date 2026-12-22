// combined118 — api-limits numeric fail-closed (package 118, local only).
// Before: NaN/negative cost or counters passed every cap (NaN comparisons
// are false), future window entries were retained/charged forever, and an
// Infinity entry/body cap meant unbounded.
import { test } from "node:test";
import assert from "node:assert/strict";
import { checkCaps, windowSum, pruneWindow, boundedSet, readResponseBodyCapped } from "../api-limits.js";

const free = { name: "Free", perMin: 110, daily: 1050, monthly: 10500, bandwidthMB: 100 };
const base = { limits: free, cost: 1, minuteUsed: 0, ipMinuteUsed: 0, used: { day: 0, month: 0, monthBytes: 0 } };

test("malformed cost/counters/limits reject, never pass", () => {
  for (const over of [
    { cost: NaN }, { cost: -1000, minuteUsed: 110 }, { cost: Infinity },
    { minuteUsed: NaN }, { ipMinuteUsed: -1 },
    { used: { day: NaN, month: 0, monthBytes: 0 } },
    { used: { day: 0, month: -5, monthBytes: 0 } },
    { used: { day: 0, month: 0, monthBytes: Infinity } },
    { limits: { ...free, perMin: NaN } },
    { limits: { ...free, daily: Infinity } },
    { limits: { ...free, monthly: NaN } },
    { limits: { ...free, bandwidthMB: "100" } },
    { limits: null }, { used: null },
  ]) {
    const v = checkCaps({ ...base, ...over });
    assert.equal(v.ok, false, JSON.stringify(over));
    assert.equal(v.scope, "invalid");
  }
  assert.equal(checkCaps().ok, false);
});

test("documented no-cap monthly/bandwidth (0/null) and normal path unchanged", () => {
  assert.equal(checkCaps(base).ok, true);
  assert.equal(checkCaps({ ...base, limits: { ...free, monthly: null, bandwidthMB: null }, used: { day: 0, month: 999999, monthBytes: 999999999 } }).ok, true);
  assert.equal(checkCaps({ ...base, limits: { ...free, monthly: 0, bandwidthMB: 0 }, used: { day: 0, month: 999999, monthBytes: 999999999 } }).ok, true);
  assert.equal(checkCaps({ ...base, cost: 25, minuteUsed: 85 }).ok, true); // exact boundary
  assert.equal(checkCaps({ ...base, cost: 25, minuteUsed: 86 }).scope, "minute");
});

test("window: poisoned/future entries dropped, skew and live entries kept", () => {
  const now = 1_000_000_000;
  const entries = [
    [now, 25], [now + 60_000, 5], // live + small skew
    [now + 86_400_000, 50], // far future: was charged/retained forever
    [now, NaN], [now, -10], [NaN, 10], ["x", 10], null, "junk",
    [now - 61_000, 40], // expired
  ];
  assert.equal(windowSum(entries, now), 30);
  assert.deepEqual(pruneWindow(entries, now), [[now, 25], [now + 60_000, 5]]);
  assert.equal(windowSum(entries, now, NaN), 30); // malformed window -> default
});

test("boundedSet: Infinity/NaN cap retains one entry, never unbounded", () => {
  for (const cap of [Infinity, NaN, -3, "x"]) {
    const map = new Map();
    for (let i = 0; i < 5; i++) boundedSet(map, i, i, cap);
    assert.equal(map.size, 1, String(cap));
  }
  const map = new Map();
  for (let i = 0; i < 5; i++) boundedSet(map, i, i, 3);
  assert.deepEqual([...map.keys()], [2, 3, 4]);
});

test("readResponseBodyCapped: Infinity cap retains nothing (413), exact cap passes", async () => {
  const body = () => new Response("hello");
  await assert.rejects(readResponseBodyCapped(body(), Infinity), (e) => e.status === 413);
  await assert.rejects(readResponseBodyCapped(body(), NaN), (e) => e.status === 413);
  assert.equal((await readResponseBodyCapped(body(), 5)).toString(), "hello");
});
