import test from "node:test";
import assert from "node:assert/strict";
import { egressSaverFromEnv, DEFAULT_WINDOW_MS } from "../db-cadence.js";

test("saver on by default: stretched read windows, nonessential writes paused", () => {
  const s = egressSaverFromEnv({});
  assert.equal(s.enabled, true);
  assert.equal(s.overviewWindowMs, 6 * 60 * 60 * 1000);
  assert.equal(s.historyWindowMs, 6 * 60 * 60 * 1000);
  assert.equal(s.maxHistoryDays, 3650);
  assert.equal(s.pageHits, false);
  assert.equal(s.prune, false);
});

test("DB_EGRESS_SAVER=0 restores normal cadence exactly", () => {
  const s = egressSaverFromEnv({ DB_EGRESS_SAVER: "0" });
  assert.equal(s.enabled, false);
  for (const k of ["overviewWindowMs", "historyWindowMs", "ticksWindowMs", "alertsWindowMs", "symbolsWindowMs"])
    assert.equal(s[k], DEFAULT_WINDOW_MS, k);
  assert.equal(s.pageHits, true);
  assert.equal(s.prune, true);
});
