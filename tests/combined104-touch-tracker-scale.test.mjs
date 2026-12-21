// combined104: TouchTracker scale bound. record() runs on EVERY SQL call
// (db.js sqlFn wrapper), but once the 20,000-entry cap was reached each
// record spliced the head off a 20,000-element array — O(cap) element
// moves per database touch, forever (probe: first 20k records 3.2 ms,
// next 20k 611 ms) — and stats() pruned the 24 h window with one
// Array.shift() per expired entry, O(n^2) (probe: 204 ms synchronous
// block pruning a full buffer). The fix is a head index with amortized
// compaction, the same pattern KeyedCadenceCache waiters already use,
// so record/stats stay O(1) amortized while the retained window,
// capped flag and counts are unchanged. A non-finite cap also used to
// disable the bound entirely (length > NaN/Infinity is never true),
// growing `times` without limit; it now falls back to the default cap.
// Run: node --test tests/combined104-touch-tracker-scale.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { TouchTracker } from "../db-cadence.js";

// Deterministic scale probe: count head-removal calls instead of timing.
function countHeadRemovals(fn) {
  const origSplice = Array.prototype.splice;
  const origShift = Array.prototype.shift;
  let splices = 0, shifts = 0;
  Array.prototype.splice = function (...args) { splices++; return origSplice.apply(this, args); };
  Array.prototype.shift = function (...args) { shifts++; return origShift.apply(this, args); };
  try { return { result: fn(), splices, shifts }; }
  finally { Array.prototype.splice = origSplice; Array.prototype.shift = origShift; }
}

test("104 record past the cap does no O(cap) head removal per touch", () => {
  let t = 0;
  const tr = new TouchTracker({ now: () => t, cap: 100 });
  for (let i = 0; i < 100; i++) { t = i * 1000; tr.record(); }
  const { splices, shifts } = countHeadRemovals(() => {
    for (let i = 100; i < 2100; i++) { t = i * 1000; tr.record(); }
  });
  assert.equal(splices + shifts, 0,
    `record past cap must not splice/shift the retained window (got ${splices} splices, ${shifts} shifts)`);
  const s = tr.stats();
  assert.equal(s.totalTouches, 2100);
  assert.equal(s.touchesLast24h, 100, "retained window is still exactly cap");
  assert.equal(s.capped, true);
  assert.equal(s.lastTouchAt, 2099 * 1000);
});

test("104 stats pruning an expired full buffer is not shift-per-entry", () => {
  let t = 0;
  const tr = new TouchTracker({ now: () => t, cap: 500 });
  for (let i = 0; i < 500; i++) { t = i; tr.record(); }
  t = 25 * 3600 * 1000; // everything expired from the 24 h window
  const { result: s, splices, shifts } = countHeadRemovals(() => tr.stats());
  assert.equal(splices + shifts, 0,
    `stats prune must advance a head index, not shift per entry (got ${splices} splices, ${shifts} shifts)`);
  assert.equal(s.touchesLast24h, 0);
  assert.equal(s.touchesLastHour, 0);
  assert.equal(s.lastTouchAt, null);
  assert.equal(s.totalTouches, 500);
});

test("104 retained window, hour count and compaction stay exact at scale", () => {
  let t = 0;
  const tr = new TouchTracker({ now: () => t, cap: 10 });
  // 5,000 touches, one per minute: compaction must recycle the dead
  // prefix instead of letting the backing array grow with total touches.
  for (let i = 0; i < 5000; i++) { t = i * 60 * 1000; tr.record(); }
  assert.ok(tr.times.length <= 10 + 2048,
    `backing array bounded by cap + compaction slack, got ${tr.times.length}`);
  const s = tr.stats();
  assert.equal(s.touchesLast24h, 10);
  assert.equal(s.touchesLastHour, 10, "last 10 touches span 9 minutes");
  assert.equal(s.lastTouchAt, 4999 * 60 * 1000);
  assert.equal(s.lastTouchAgeSec, 0);
  // Partial expiry: advance 5 minutes past the newest touch; the oldest
  // retained entries are still inside 24 h, hour count drops exactly.
  t += 56 * 60 * 1000;
  const s2 = tr.stats();
  assert.equal(s2.touchesLast24h, 10);
  assert.equal(s2.touchesLastHour, 5, "touches at -56..-65 min: 5 inside the hour");
  assert.equal(s2.lastTouchAgeSec, 56 * 60);
});

test("104 non-finite cap falls back to the bounded default, never unbounded", () => {
  for (const cap of [NaN, Infinity, -Infinity]) {
    let t = 0;
    const tr = new TouchTracker({ now: () => t, cap });
    for (let i = 0; i < 20001; i++) { t = i; tr.record(); }
    const s = tr.stats();
    assert.equal(s.touchesLast24h, 20000, `cap=${cap} retains the default 20000`);
    assert.equal(s.capped, true, `cap=${cap} reports capped`);
    assert.equal(s.totalTouches, 20001);
  }
});

test("104 negative: under-cap behaviour unchanged, capped stays false", () => {
  let t = 100 * 3600 * 1000;
  const tr = new TouchTracker({ now: () => t });
  tr.record(); t += 30 * 60 * 1000; tr.record(); t += 40 * 60 * 1000; tr.record();
  const s = tr.stats();
  assert.equal(s.touchesLastHour, 2);
  assert.equal(s.touchesLast24h, 3);
  assert.equal(s.capped, false);
  assert.equal(s.lastTouchAgeSec, 0);
});
