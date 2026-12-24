// AdminFailTracker cap eviction must not unlock a locked IP while a
// sub-threshold record could be dropped instead. Before the fix,
// eviction was strictly by insertion order: with the map at the cap,
// ONE new IP evicted the oldest record even when that record was the
// locked one — a spray undid the lockout.
import test from "node:test";
import assert from "node:assert/strict";
import { AdminFailTracker } from "../server-hardening.js";

const NOW = 1_000_000;

test("one new IP at the cap evicts a sub-threshold record, not the locked IP", () => {
  const t = new AdminFailTracker({ maxKeys: 3, threshold: 2, windowMs: 900_000 });
  assert.equal(t.recordFailure("A", NOW), 1);
  assert.equal(t.recordFailure("A", NOW + 1), 2);
  assert.equal(t.locked("A", NOW + 1), true);
  t.recordFailure("B", NOW + 2); // sub-threshold
  t.recordFailure("C", NOW + 3); // sub-threshold, map now at cap
  assert.equal(t.size, 3);
  t.recordFailure("D", NOW + 4); // forces one eviction
  assert.equal(t.size, 3, "cap still bounds memory");
  assert.equal(t.locked("A", NOW + 5), true, "locked IP stays locked");
  // B (oldest sub-threshold) was the victim: its count restarts.
  assert.equal(t.recordFailure("B", NOW + 6), 1);
});

test("when every record is locked, the earliest-promoted locked IP is evicted", () => {
  const t = new AdminFailTracker({ maxKeys: 2, threshold: 1, windowMs: 900_000 });
  t.recordFailure("A", NOW);
  t.recordFailure("B", NOW + 1);
  assert.equal(t.locked("A", NOW + 1), true);
  assert.equal(t.locked("B", NOW + 1), true);
  t.recordFailure("C", NOW + 2);
  assert.equal(t.size, 2);
  assert.equal(t.locked("A", NOW + 3), false, "oldest locked evicted at the cap");
  assert.equal(t.locked("B", NOW + 3), true);
  assert.equal(t.locked("C", NOW + 3), true);
});

test("an expired locked record is evicted before a live sub-threshold one", () => {
  const t = new AdminFailTracker({ maxKeys: 2, threshold: 2, windowMs: 1000 });
  t.recordFailure("A", NOW);
  t.recordFailure("A", NOW + 1); // locked, until NOW+1000
  t.recordFailure("B", NOW + 900); // sub-threshold, until NOW+1900; at cap
  t.recordFailure("C", NOW + 1000); // A expired at this instant
  assert.equal(t.size, 2);
  // B survived: its next failure is its second, reaching the threshold.
  assert.equal(t.recordFailure("B", NOW + 1001), 2);
  assert.equal(t.locked("B", NOW + 1001), true);
});

test("expiry and counts keep their previous semantics", () => {
  const t = new AdminFailTracker({ maxKeys: 10, threshold: 2, windowMs: 1000 });
  assert.equal(t.recordFailure("A", NOW), 1);
  assert.equal(t.locked("A", NOW), false);
  assert.equal(t.recordFailure("A", NOW + 10), 2);
  assert.equal(t.locked("A", NOW + 10), true);
  assert.equal(t.recordFailure("A", NOW + 20), 3, "failures while locked still count");
  assert.equal(t.locked("A", NOW + 1000), false, "window runs from the first failure");
  assert.equal(t.size, 0, "expired record dropped on sight");
  assert.equal(t.recordFailure("A", NOW + 1001), 1, "count restarts after expiry");
});
