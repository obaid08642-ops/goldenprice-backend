import { test } from "node:test";
import assert from "node:assert/strict";
import { SlidingWindowLimiter, AdminFailTracker, applyHttpTimeouts, HTTP_TIMEOUTS } from "../server-hardening.js";

test("limiter: sliding window semantics preserved", () => {
  const l = new SlidingWindowLimiter({ maxKeys: 10 });
  const t0 = 1_000_000;
  assert.equal(l.limited("a", 3, 1000, t0), false);
  assert.equal(l.limited("a", 3, 1000, t0 + 100), false);
  assert.equal(l.limited("a", 3, 1000, t0 + 200), false);
  assert.equal(l.limited("a", 3, 1000, t0 + 300), true);
  // Exactly at the window edge the oldest hit expires (now - t < window).
  assert.equal(l.limited("a", 3, 1000, t0 + 1000), false);
  assert.equal(l.limited("b", 3, 1000, t0 + 300), false);
});

test("limiter: key spray is bounded, active keys survive", () => {
  const l = new SlidingWindowLimiter({ maxKeys: 100 });
  for (let i = 0; i < 5000; i++) l.limited("spray:" + i, 5, 3600e3, 1000 + i);
  assert.equal(l.size, 100);
  l.limited("legit", 2, 3600e3, 100000);
  for (let i = 0; i < 50; i++) l.limited("spray2:" + i, 5, 3600e3, 100001 + i);
  // legit was refreshed recently, still counted (second hit allowed, third not)
  assert.equal(l.limited("legit", 2, 3600e3, 100100), false);
  assert.equal(l.limited("legit", 2, 3600e3, 100101), true);
});

test("limiter: prune drops stale buckets", () => {
  const l = new SlidingWindowLimiter();
  l.limited("old", 5, 1000, 0);
  l.limited("new", 5, 1000, 100000);
  l.prune(24 * 3600e3, 100000 + 24 * 3600e3 + 1);
  assert.equal(l.size, 0);
});

test("admin fails: threshold lock, expiry, bounded spray", () => {
  const a = new AdminFailTracker({ maxKeys: 50, threshold: 10, windowMs: 900000 });
  const t0 = 5_000_000;
  for (let i = 0; i < 9; i++) a.recordFailure("1.1.1.1", t0 + i);
  assert.equal(a.locked("1.1.1.1", t0 + 10), false);
  a.recordFailure("1.1.1.1", t0 + 10);
  assert.equal(a.locked("1.1.1.1", t0 + 11), true);
  assert.equal(a.locked("1.1.1.1", t0 + 900001), false);
  assert.equal(a.size, 0); // expired record dropped, not kept forever
  for (let i = 0; i < 5000; i++) a.recordFailure("spray" + i, t0 + i);
  assert.equal(a.size, 50);
});

test("http timeouts are explicit and applied", () => {
  const s = {};
  applyHttpTimeouts(s);
  assert.equal(s.headersTimeout, HTTP_TIMEOUTS.headersTimeout);
  assert.ok(s.headersTimeout < s.requestTimeout);
  assert.ok(s.timeout > 0);
  assert.ok(s.keepAliveTimeout > 0);
});
