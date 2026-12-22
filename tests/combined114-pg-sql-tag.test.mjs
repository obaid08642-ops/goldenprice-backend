import { test } from "node:test";
import assert from "node:assert/strict";
import { makeSql } from "../pg-sql-tag.js";

function fakePool(impl) {
  const calls = [];
  return { calls, query: async (text, params) => { calls.push([text, params]); return impl(text, params); } };
}

test("plain + nested fragment params stay ordered", async () => {
  const pool = fakePool(() => ({ rows: [{ ok: 1 }] }));
  const sql = makeSql(pool);
  const inner = sql`now() + (${3}::int)`;
  const rows = await sql`SELECT ${"a"} AS a, ${inner} AS t, ${null} AS n, ${undefined} AS u`;
  assert.deepEqual(rows, [{ ok: 1 }]);
  assert.equal(pool.calls[0][0], "SELECT $1 AS a, now() + ($2::int) AS t, $3 AS n, $4 AS u");
  assert.deepEqual(pool.calls[0][1], ["a", 3, null, null]);
});

test("fragment exposes finally like a real promise", async () => {
  const pool = fakePool(() => ({ rows: [] }));
  const sql = makeSql(pool);
  let fin = 0;
  await sql`SELECT 1`.finally(() => { fin++; });
  assert.equal(fin, 1);
});

test("non-template call fails fast instead of sending garbled SQL", async () => {
  const pool = fakePool(() => ({ rows: [] }));
  const sql = makeSql(pool);
  await assert.rejects(async () => { await sql("SELECT 1"); }, TypeError);
  assert.equal(pool.calls.length, 0);
});

test("sync pool throw becomes rejection, catchable via .catch", async () => {
  const pool = { query() { throw new Error("boom"); } };
  const sql = makeSql(pool);
  const got = await sql`SELECT 1`.catch((e) => e.message);
  assert.equal(got, "boom");
});

test("failed run is not cached forever: re-await retries", async () => {
  let n = 0;
  const pool = fakePool(() => { if (++n === 1) throw new Error("transient"); return { rows: [{ n }] }; });
  const sql = makeSql(pool);
  const frag = sql`SELECT 1`;
  await assert.rejects(async () => { await frag; }, /transient/);
  assert.deepEqual(await frag, [{ n: 2 }]);
});

test("cyclic fragment rejects instead of overflowing the stack", async () => {
  const pool = fakePool(() => ({ rows: [] }));
  const sql = makeSql(pool);
  const frag = sql`SELECT ${1}`;
  frag.values.push(frag);
  frag.strings = ["SELECT ", " , ", ""];
  await assert.rejects(async () => { await frag; }, TypeError);
  assert.equal(pool.calls.length, 0);
});
