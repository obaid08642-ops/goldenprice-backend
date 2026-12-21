// Range parameters reaching the keyed history/ticks caches and the
// `${range}::int` SQL casts must be integers inside a hard bound.
// Before this, /api/ticks/:symbol?hours=24.5 (or 24.500001, abc, -5)
// flowed verbatim through server.js's Math.min(720, Number(...)) into
// recentTicks: every fractional spelling minted a distinct
// ticksCache key (defeating the cadence cache, evicting legitimate
// entries, one DB query per spelling) and a non-integer/NaN value was
// bound to an ::int parameter. dailyHistory had the same fractional
// hole whenever the egress saver was off (no bucketing to mask it).
// Run: node --test tests/tick-history-range-int.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { clampIntRange } from "../db-cadence.js";

test("fractional spellings collapse to one integer cache key", () => {
  for (const v of [24, 24.1, 24.5, 24.999999, "24.500001"]) {
    assert.equal(clampIntRange(v, 24, 720), 24, String(v));
  }
  assert.equal(clampIntRange(30.9, 365, 36500), 30);
  assert.equal(clampIntRange(0.5, 24, 720), 1);
});

test("malformed and out-of-bound values are clamped, never NaN", () => {
  assert.equal(clampIntRange("abc", 24, 720), 24);
  assert.equal(clampIntRange(NaN, 24, 720), 24);
  assert.equal(clampIntRange(undefined, 365, 36500), 365);
  assert.equal(clampIntRange(null, 24, 720), 24);
  assert.equal(clampIntRange(0, 24, 720), 24);
  assert.equal(clampIntRange(-5, 24, 720), 1);
  assert.equal(clampIntRange(-Infinity, 24, 720), 1);
  assert.equal(clampIntRange(1e9, 24, 720), 720);
  assert.equal(clampIntRange(Infinity, 24, 720), 720);
  assert.equal(clampIntRange(36500, 365, 36500), 36500);
});

test("db.js normalises both ranges at the database boundary", () => {
  const src = readFileSync(new URL("../db.js", import.meta.url), "utf8");
  assert.match(src, /days = clampIntRange\(days, 365, EGRESS_SAVER\.maxHistoryDays\)/);
  assert.match(src, /hours = clampIntRange\(hours, 24, 720\)/);
});
