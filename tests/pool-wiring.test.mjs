// Guard: createPool (the only pg.Pool in the repo, used by db.js) must
// actually carry the bounded pool-config.js settings and an idle-client
// 'error' listener. pool-config.js was added + unit-tested but never
// imported anywhere, so the live pool had no query_timeout (a stuck
// query pins a connection forever) and no error handler (one dropped
// idle client crashes the whole process via unhandled 'error').
import test from "node:test";
import assert from "node:assert/strict";
import { createPool } from "../pg-sql-tag.js";
import {
  POOL_MAX,
  POOL_QUERY_TIMEOUT_MS,
  POOL_CONNECTION_TIMEOUT_MS,
  POOL_IDLE_TIMEOUT_MS,
  POOL_MAX_USES,
} from "../pool-config.js";

test("createPool wires pool-config bounds + idle error handler", async () => {
  const pool = createPool("postgres://example.invalid/db");
  try {
    assert.equal(pool.options.max, POOL_MAX);
    assert.equal(pool.options.query_timeout, POOL_QUERY_TIMEOUT_MS);
    assert.equal(pool.options.connectionTimeoutMillis, POOL_CONNECTION_TIMEOUT_MS);
    assert.equal(pool.options.idleTimeoutMillis, POOL_IDLE_TIMEOUT_MS);
    assert.equal(pool.options.maxUses, POOL_MAX_USES);
    assert.equal(pool.options.keepAlive, true);
    assert.ok(pool.listenerCount("error") >= 1, "idle-client error listener attached");
    // Emitting an idle error must be handled, never throw/crash.
    assert.doesNotThrow(() =>
      pool.emit("error", Object.assign(new Error("socket dropped"), { code: "ECONNRESET" })),
    );
  } finally {
    await pool.end();
  }
});
