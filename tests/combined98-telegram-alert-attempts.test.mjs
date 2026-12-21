// combined98-telegram-alert-attempts.test.mjs — the in-memory failed-
// delivery counters (tgAlertAttempts / localAlertAttempts in telegram.js)
// must stay bounded. Entries were only deleted on a successful send or a
// blocked chat: an alert that failed 10 times kept its entry forever, and
// an alert removed/deactivated elsewhere while attempts were pending (or
// every alert going away, which hit the `if (!list.length) return` early
// exit) left its entry behind — one permanent Map entry per distinct
// failed alert id for the life of the process.
import test from "node:test";
import assert from "node:assert/strict";
import * as tg from "../telegram.js";

test("alert attempts: prune drops ids no longer active, keeps active counts", () => {
  const attempts = new Map([[1, 3], [2, 10], [3, 1]]);
  const evicted = tg.pruneAlertAttempts(attempts, [2, 3]);
  assert.equal(evicted, 1);
  assert.deepEqual([...attempts.entries()], [[2, 10], [3, 1]]);
});

test("alert attempts: prune with no active alerts clears the whole map", () => {
  const attempts = new Map([[1, 10], [2, 10], [3, 4]]);
  tg.pruneAlertAttempts(attempts, []);
  assert.equal(attempts.size, 0);
});

test("alert attempts: record increments, returns the count, refreshes recency", () => {
  const attempts = new Map();
  assert.equal(tg.recordAlertAttempt(attempts, 7, 3), 1);
  assert.equal(tg.recordAlertAttempt(attempts, 8, 3), 1);
  assert.equal(tg.recordAlertAttempt(attempts, 9, 3), 1);
  // 7 fails again: its count grows and it becomes most-recent, so the
  // next new id evicts 8 (oldest), not 7.
  assert.equal(tg.recordAlertAttempt(attempts, 7, 3), 2);
  tg.recordAlertAttempt(attempts, 10, 3);
  assert.equal(attempts.get(7), 2);
  assert.equal(attempts.get(8), undefined);
  assert.equal(attempts.size, 3);
});

test("alert attempts: spray of distinct ids is capped at max", () => {
  const attempts = new Map();
  for (let i = 0; i < 5000; i++) {
    tg.recordAlertAttempt(attempts, i, 100);
    assert.ok(attempts.size <= 100, `size ${attempts.size} exceeds cap 100`);
  }
  assert.equal(attempts.get(4999), 1, "most recent id survives");
  assert.equal(attempts.get(0), undefined, "oldest spray is evicted");
});

test("alert attempts: prune also enforces the cap on an oversized map", () => {
  const attempts = new Map();
  for (let i = 0; i < 50; i++) attempts.set(i, 10);
  const active = [...attempts.keys()];
  tg.pruneAlertAttempts(attempts, active, 20);
  assert.equal(attempts.size, 20);
  assert.equal(attempts.get(49), 10, "newest entries survive the cap");
  assert.equal(attempts.get(0), undefined);
});

test("alert attempts: a non-finite cap falls back to the exported default", () => {
  assert.ok(Number.isInteger(tg.MAX_ALERT_ATTEMPTS) && tg.MAX_ALERT_ATTEMPTS >= 1);
  const attempts = new Map([[1, 2]]);
  assert.equal(tg.recordAlertAttempt(attempts, 1, NaN), 3);
  assert.equal(attempts.get(1), 3, "entry is not evicted by a NaN cap");
  tg.pruneAlertAttempts(attempts, [1], Infinity);
  assert.equal(attempts.get(1), 3);
});
