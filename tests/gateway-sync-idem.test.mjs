// Usage-flush idempotency (backend side): a gateway retry after a
// lost response reposts the same flushId and must not double-count
// api_hits. Run: node --test tests/gateway-sync-idem.test.mjs
// No database: a fake sql tag captures statements and returns canned
// rows, so these tests prove the orchestration and statement shape —
// claim+apply in ONE statement, duplicate short-circuit, lazy table
// creation, legacy no-flushId path — not live Postgres execution.
import test from "node:test";
import assert from "node:assert/strict";
import {
  validFlushId, parseUsagePayload, applyUsageFlush, ensureFlushTable,
} from "../gateway/backend/gateway-sync.js";

const UUID = "123e4567-e89b-12d3-a456-426614174000";

// Fake pg-sql-tag: sql`` returns a thenable fragment carrying its
// strings/values, like the real one; nested fragments flatten into
// the captured call. `replies` is a queue of row arrays (or Errors)
// consumed by awaited top-level statements, in order. Building a
// fragment that is only embedded in another statement consumes no
// reply — but this fake cannot tell the two apart at build time, so
// replies are consumed lazily on first await, exactly like the real
// tag executes only when awaited.
function fakeSql(replies = []) {
  const calls = [];
  const flatten = (values) => values.flatMap((v) =>
    v && typeof v === "object" && Array.isArray(v.__strings) ? flatten(v.__values) : [v]);
  const textOf = (strings, values) => strings.reduce((acc, s, i) => {
    if (i === 0) return s;
    const v = values[i - 1];
    const inner = v && typeof v === "object" && Array.isArray(v.__strings)
      ? textOf(v.__strings, v.__values) : "?";
    return acc + inner + s;
  }, "");
  const sql = (strings, ...values) => {
    const frag = { __strings: [...strings], __values: values };
    let promise = null;
    const run = () => {
      if (!promise) {
        calls.push({ text: textOf(frag.__strings, frag.__values), values: flatten(values) });
        const reply = replies.length ? replies.shift() : [];
        promise = reply instanceof Error ? Promise.reject(reply) : Promise.resolve(reply);
      }
      return promise;
    };
    frag.then = (resolve, reject) => run().then(resolve, reject);
    frag.catch = (onRejected) => run().catch(onRejected);
    return frag;
  };
  return { sql, calls };
}

test("flushId shape validation", () => {
  assert.ok(validFlushId(UUID));
  assert.ok(validFlushId("flush-1234_abcd:ef.gh"));
  assert.ok(!validFlushId("short"));
  assert.ok(!validFlushId("x".repeat(129)));
  assert.ok(!validFlushId("-leading-dash-1234"));
  assert.ok(!validFlushId("has space in it 1234"));
  assert.ok(!validFlushId("semi;colon--1234"));
  assert.ok(!validFlushId(12345678));
  assert.ok(!validFlushId(null));
  assert.ok(!validFlushId(undefined));
});

test("parseUsagePayload: legacy, malformed id, normalization", () => {
  // Old gateway: no flushId -> legacy (null), deltas still applied.
  assert.deepEqual(
    parseUsagePayload({ clientId: 7, deltas: [{ day: "2026-12-21", hits: 3 }] }),
    { clientId: 7, deltas: [{ day: "2026-12-21", hits: 3, credits: 3, bytes: 0 }], flushId: null });
  assert.equal(parseUsagePayload({ clientId: 7, flushId: null,
    deltas: [{ day: "2026-12-21", hits: 3 }] }).flushId, null);
  // Present but malformed: error, never silently legacy.
  assert.equal(parseUsagePayload({ clientId: 7, flushId: "nope",
    deltas: [{ day: "2026-12-21", hits: 3 }] }).error, "bad flushId");
  assert.equal(parseUsagePayload({ clientId: 7, flushId: 42,
    deltas: [{ day: "2026-12-21", hits: 3 }] }).error, "bad flushId");
  assert.equal(parseUsagePayload({ clientId: 0,
    deltas: [{ day: "2026-12-21", hits: 3 }] }).error, "bad deltas");
  assert.equal(parseUsagePayload({ clientId: 7, deltas: [] }).error, "bad deltas");
  assert.equal(parseUsagePayload(null).error, "bad deltas");
  // Duplicate days summed, invalid entries skipped (as before).
  assert.deepEqual(
    parseUsagePayload({ clientId: "7", flushId: UUID, deltas: [
      { day: "2026-12-21", hits: 3 }, { day: "2026-12-21", hits: 4 },
      { day: "2026-12-20", hits: 2 }, { day: "bogus", hits: 9 },
      { day: "2026-12-19", hits: 0 }, { day: "2026-12-19", hits: 10000001 },
      null,
    ] }),
    { clientId: 7, flushId: UUID, deltas: [
      { day: "2026-12-21", hits: 7, credits: 7, bytes: 0 }, { day: "2026-12-20", hits: 2, credits: 2, bytes: 0 }] });
});

test("applyUsageFlush with flushId: claim+apply in one statement, duplicate applies nothing", async () => {
  const { sql, calls } = fakeSql([
    [],                              // CREATE TABLE (lazy, once)
    [{ inserted: true, applied_count: 2 }],   // first post: claimed
    [{ inserted: false, applied_count: 0 }],  // retry: already claimed
  ]);
  const payload = { clientId: 7, flushId: UUID,
    deltas: [{ day: "2026-12-21", hits: 5 }, { day: "2026-12-20", hits: 2 }] };
  assert.deepEqual(await applyUsageFlush(sql, payload),
    { ok: true, duplicate: false, applied: 2 });
  assert.deepEqual(await applyUsageFlush(sql, payload),
    { ok: true, duplicate: true, applied: 0 });

  assert.equal(calls.length, 3); // create + one statement per post
  assert.match(calls[0].text, /CREATE TABLE IF NOT EXISTS gateway_usage_flushes/);
  assert.match(calls[0].text, /flush_id TEXT PRIMARY KEY/);
  for (const call of calls.slice(1)) {
    // Claim and apply are the same statement: no crash window
    // between them, and the apply is gated on the claim.
    assert.match(call.text, /INSERT INTO gateway_usage_flushes/);
    assert.match(call.text, /ON CONFLICT \(flush_id\) DO NOTHING/);
    assert.match(call.text, /INSERT INTO api_hits/);
    assert.match(call.text, /WHERE EXISTS \(SELECT 1 FROM claimed\)/);
    assert.match(call.text, /ON CONFLICT \(day, client_id\)/);
    assert.ok(call.values.includes(UUID));
    assert.ok(call.values.includes(7));
    assert.ok(call.values.includes("2026-12-21") && call.values.includes(5));
    assert.ok(call.values.includes("2026-12-20") && call.values.includes(2));
  }
});

test("ensureFlushTable: once per sql, retried after failure", async () => {
  const a = fakeSql([[], []]);
  await ensureFlushTable(a.sql);
  await ensureFlushTable(a.sql);
  assert.equal(a.calls.length, 1);
  const b = fakeSql([new Error("db down"), []]);
  await assert.rejects(() => ensureFlushTable(b.sql), /db down/);
  await ensureFlushTable(b.sql); // failure forgotten, creation retried
  assert.equal(b.calls.length, 2);
});

test("applyUsageFlush legacy (no flushId): direct inserts, no dedupe table", async () => {
  const { sql, calls } = fakeSql([[], []]);
  const out = await applyUsageFlush(sql, { clientId: 7, flushId: null,
    deltas: [{ day: "2026-12-21", hits: 5 }, { day: "2026-12-20", hits: 2 }] });
  assert.deepEqual(out, { ok: true, duplicate: false, applied: 2 });
  assert.equal(calls.length, 2);
  for (const call of calls) {
    assert.match(call.text, /INSERT INTO api_hits/);
    assert.doesNotMatch(call.text, /gateway_usage_flushes/);
  }
});

test("applyUsageFlush: empty deltas claim nothing; storage failure propagates", async () => {
  const empty = fakeSql();
  assert.deepEqual(
    await applyUsageFlush(empty.sql, { clientId: 7, flushId: UUID, deltas: [] }),
    { ok: true, duplicate: false, applied: 0 });
  assert.equal(empty.calls.length, 0); // flushId not burned on a no-op

  const failing = fakeSql([[], new Error("connection reset")]);
  await assert.rejects(
    () => applyUsageFlush(failing.sql, { clientId: 7, flushId: UUID,
      deltas: [{ day: "2026-12-21", hits: 5 }] }),
    /connection reset/); // handler turns this into a 500; gateway retries same id
});
