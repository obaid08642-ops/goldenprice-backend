// flush-prune.test.mjs — gateway flush claim retention pruning (db.js).
// Run: node --test tests/flush-prune.test.mjs
// Statement-shape tests with a fake sql tag (no live Postgres), same
// pattern as gateway-sync-idem.test.mjs. The helper lives in a pure
// module so the test needs no database driver.
import { test } from "node:test";
import assert from "node:assert/strict";
import { pruneGatewayFlushClaims, FLUSH_CLAIM_RETENTION_DAYS } from "../gateway/backend/flush-prune.js";

function fakeSql(deleteRows = []) {
  const calls = [];
  const sql = (strings, ...values) => {
    calls.push({ text: strings.join("?"), values });
    return Promise.resolve(/DELETE/.test(strings.join("")) ? deleteRows : []);
  };
  return { sql, calls };
}

test("retention is 30 days: far past the gateway's 5-minute retry cadence", () => {
  assert.equal(FLUSH_CLAIM_RETENTION_DAYS, 30);
});

test("prune creates table+index if absent, then deletes only expired claims", async () => {
  const { sql, calls } = fakeSql([{ flush_id: "a" }, { flush_id: "b" }]);
  const n = await pruneGatewayFlushClaims(sql);
  assert.equal(n, 2);
  assert.equal(calls.length, 3);
  assert.match(calls[0].text, /CREATE TABLE IF NOT EXISTS gateway_usage_flushes/);
  assert.match(calls[1].text, /CREATE INDEX IF NOT EXISTS gateway_usage_flushes_applied_at/);
  assert.match(calls[2].text, /DELETE FROM gateway_usage_flushes/);
  assert.match(calls[2].text, /applied_at < now\(\) - \(\?::int \* interval '1 day'\)/);
  assert.deepEqual(calls[2].values, [30]);
});

test("custom retention is passed through as a bound parameter", async () => {
  const { sql, calls } = fakeSql([]);
  assert.equal(await pruneGatewayFlushClaims(sql, 90), 0);
  assert.deepEqual(calls[2].values, [90]);
});

test("no database configured: prune is a no-op", async () => {
  assert.equal(await pruneGatewayFlushClaims(null), 0);
});
