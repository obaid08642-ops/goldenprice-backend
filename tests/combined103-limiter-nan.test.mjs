import { test } from "node:test";
import assert from "node:assert/strict";
import { SlidingWindowLimiter, AdminFailTracker } from "../server-hardening.js";

test("NaN maxKeys falls back to a real cap", () => {
  const l = new SlidingWindowLimiter({ maxKeys: NaN });
  assert.equal(l.maxKeys, 50000);
  const small = new SlidingWindowLimiter({ maxKeys: 0 });
  assert.equal(small.maxKeys, 50000);
  assert.equal(new SlidingWindowLimiter({ maxKeys: 3.9 }).maxKeys, 3);
});

test("NaN windowMs expires instead of growing forever", () => {
  const l = new SlidingWindowLimiter();
  assert.equal(l.limited("k", 2, NaN, 1000), false);
  assert.equal(l.limited("k", 2, NaN, 1001), false);
  assert.equal(l.limited("k", 2, NaN, 1002), true);
  // fallback window is 60s: after it, hits expire
  assert.equal(l.limited("k", 2, NaN, 1000 + 61000), false);
});

test("invalid max/now do not disable limiting", () => {
  const l = new SlidingWindowLimiter();
  assert.equal(l.limited("k", NaN, 60000, 1000), false);
  assert.equal(l.limited("k", NaN, 60000, 1001), true);
  assert.equal(typeof l.limited("k2", 5, 60000, NaN), "boolean");
});

test("AdminFailTracker invalid config falls back", () => {
  const t = new AdminFailTracker({ maxKeys: NaN, threshold: 0, windowMs: -5 });
  assert.equal(t.maxKeys, 10000);
  assert.equal(t.threshold, 10);
  assert.equal(t.windowMs, 15 * 60 * 1000);
  for (let i = 0; i < 10; i++) t.recordFailure("1.2.3.4", 1000);
  assert.equal(t.locked("1.2.3.4", 1001), true);
  assert.equal(t.locked("1.2.3.4", NaN), false); // NaN now -> real now, expired
});
