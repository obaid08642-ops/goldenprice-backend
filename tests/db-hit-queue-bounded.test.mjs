// db-hit-queue-bounded.test.mjs — hitQueue / apiHitQueue bounds (db.js).
//
// Defect pinned here (measured red before the fix):
//  - apiHitQueue had NO cap: 25,000 distinct clientIds queued 25,000 keys.
//  - hitQueue was capped at admission (10,000) but flush-failure re-merge
//    (mergeHit) was not: 10,000 queued + 10,000 new distinct paths during
//    a failing flush re-merged to 20,000 keys, +10,000 per failed cycle.
//  - apiHitQueue re-merge had the same hole (20,000 -> 40,000).
// Fix contract: both queues stay <= cap at all times (an in-flight flush
// batch reserves its slots, so re-merge after a failure always fits and
// earlier counts are preserved); existing keys always aggregate (never
// evicted); a new API client at cap first triggers one coalesced
// emergency flush (healthy DB => admitted, zero loss), and only if the
// queue is still full is the usage dropped AND counted in
// dbHealth().droppedApiUsage — never silently.
//
// db.js needs DATABASE_URL to queue anything and imports pg via
// pg-sql-tag.js, so each scenario runs in a child process (this file
// re-executed with DB_QUEUE_SCENARIO set) with the "pg" module stubbed
// by a loader hook: no live Postgres, no node_modules needed.
// Run: node --test tests/db-hit-queue-bounded.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const HIT_CAP = 10000;
const API_CAP = 20000;

if (process.env.DB_QUEUE_SCENARIO) {
  const { register } = await import("node:module");
  globalThis.__fakePg = { fail: true, calls: [] };
  const stub = `export default { Pool: class {
    on() { return this; } // real pg Pool is an EventEmitter (pool-config attaches an error handler)
    async query(text, params) {
      const f = globalThis.__fakePg;
      f.calls.push({ text, params });
      if (f.fail) throw new Error("fake db down");
      return { rows: [] };
    } } };`;
  const stubUrl = "data:text/javascript," + encodeURIComponent(stub);
  register("data:text/javascript," + encodeURIComponent(
    `export async function resolve(spec, ctx, next) {
       if (spec === "pg") return { url: ${JSON.stringify(stubUrl)}, shortCircuit: true };
       return next(spec, ctx);
     }`));
  process.env.DATABASE_URL = "postgres://fake/fake";
  process.env.DB_EGRESS_SAVER = "0"; // pageHits on
  process.env.DB_CADENCE_WINDOW_MIN = "60"; // no window flush mid-scenario
  const db = await import("../db.js");
  const fake = globalThis.__fakePg;
  const queued = (name) => db.dbHealth().batch.queues[name].queued;
  const flushed = (table) => fake.calls
    .filter((c) => c.text.includes(`INSERT INTO ${table}`))
    .map((c) => ({
      rows: c.params[1].length,
      hitsSum: c.params[table === "api_hits" ? 2 : 6].reduce((s, n) => s + n, 0),
      creditsSum: table === "api_hits" ? c.params[3].reduce((s, n) => s + n, 0) : null,
      bytesSum: table === "api_hits" ? c.params[4].reduce((s, n) => s + n, 0) : null,
      pathLen: table === "page_hits" ? c.params[1][0].length : null,
      refLen: table === "page_hits" ? c.params[2][0].length : null,
      countryLen: table === "page_hits" ? c.params[3][0].length : null,
      deviceLen: table === "page_hits" ? c.params[4][0].length : null,
      langLen: table === "page_hits" ? c.params[5][0].length : null,
    }));
  const out = { caps: { hit: db.MAX_QUEUED_HIT_KEYS ?? null, api: db.MAX_QUEUED_API_HIT_KEYS ?? null } };
  const scenario = process.env.DB_QUEUE_SCENARIO;

  if (scenario === "api-flood") {
    fake.fail = true;
    for (let id = 1; id <= 25000; id++) await db.recordApiHit(id, 1);
    await db.recordApiHit(1, 5); // existing key at cap: must still aggregate
    await db.recordApiBytes(1, 100);
    await db.recordApiBytes(999999, 50); // new key at cap, DB down: dropped+counted
    out.queued = queued("apiHits");
    out.pending1 = db.pendingApiUsage(1);
    out.pending25000 = db.pendingApiUsage(25000);
    out.droppedApiUsage = db.dbHealth().droppedApiUsage ?? null;
    out.pgCalls = fake.calls.length;
  } else if (scenario === "api-overflow-flush") {
    fake.fail = false;
    for (let id = 1; id <= API_CAP; id++) await db.recordApiHit(id, 1);
    await db.recordApiHit(API_CAP + 1, 3); // at cap: emergency flush, then admit
    await db.recordApiBytes(API_CAP + 1, 70);
    out.queued = queued("apiHits");
    out.pendingNew = db.pendingApiUsage(API_CAP + 1);
    out.flushedApi = flushed("api_hits");
    out.droppedApiUsage = db.dbHealth().droppedApiUsage ?? null;
  } else if (scenario === "hit-flood") {
    fake.fail = false;
    for (let i = 0; i < HIT_CAP; i++) await db.recordHit(`/p${i}`, "", "EG", "desktop", "en");
    await db.recordHit("/p0", "", "EG", "desktop", "en"); // existing: aggregates
    await db.recordHit("/overflow", "", "EG", "desktop", "en"); // new at cap: dropped
    out.queuedBeforeFlush = queued("pageHits");
    out.droppedHits = db.dbHealth().droppedHits;
    await db.flushDbBatches("test");
    out.queuedAfterFlush = queued("pageHits");
    out.flushedPage = flushed("page_hits");
  } else if (scenario === "hit-merge-fail") {
    fake.fail = true;
    for (let i = 0; i < HIT_CAP; i++) await db.recordHit(`/a${i}`, "", "EG", "desktop", "en");
    const flushing = db.flushDbBatches("test"); // batch leaves queue, SQL fails
    const during = [];
    for (let i = 0; i < HIT_CAP; i++) during.push(db.recordHit(`/b${i}`, "", "EG", "desktop", "en"));
    await flushing;
    await Promise.all(during);
    out.queuedAfterFailedFlush = queued("pageHits");
    out.droppedHits = db.dbHealth().droppedHits;
    fake.fail = false;
    await db.flushDbBatches("test");
    out.flushedPage = flushed("page_hits"); // original counts preserved exactly
    out.queuedAfterFlush = queued("pageHits");
  } else if (scenario === "api-merge-fail") {
    fake.fail = true;
    for (let id = 1; id <= API_CAP; id++) await db.recordApiHit(id, 1);
    const flushing = db.flushDbBatches("test");
    const during = [];
    for (let id = API_CAP + 1; id <= API_CAP * 2; id++) during.push(db.recordApiHit(id, 1));
    await flushing;
    await Promise.all(during);
    out.queuedAfterFailedFlush = queued("apiHits");
    out.droppedApiUsage = db.dbHealth().droppedApiUsage ?? null;
    out.pgCalls = fake.calls.length;
    fake.fail = false;
    await db.flushDbBatches("test");
    out.flushedApi = flushed("api_hits");
    out.queuedAfterFlush = queued("apiHits");
  } else if (scenario === "validation") {
    fake.fail = false;
    await db.recordApiHit("42", 2);
    await db.recordApiHit("evil-string", 1);
    await db.recordApiHit(-3, 1);
    await db.recordApiHit(0, 1);
    await db.recordApiBytes("42", 10);
    out.apiQueued = queued("apiHits");
    out.pending42 = db.pendingApiUsage(42);
    out.pending42Str = db.pendingApiUsage("42");
    await db.recordHit("/" + "x".repeat(5000), "r".repeat(500), "EGYPT", "d".repeat(100), "english-long");
    await db.flushDbBatches("test");
    out.flushedPage = flushed("page_hits");
  } else {
    throw new Error(`unknown scenario ${scenario}`);
  }
  console.log(JSON.stringify(out));
  process.exit(0);
}

function run(scenario) {
  const stdout = execFileSync(process.execPath, [fileURLToPath(import.meta.url)], {
    env: { ...process.env, DB_QUEUE_SCENARIO: scenario },
    encoding: "utf8",
    timeout: 120000,
  });
  return JSON.parse(stdout.trim().split("\n").at(-1));
}

test("apiHitQueue: 25,000 distinct clients stay at cap, existing key still aggregates, drops counted", () => {
  const r = run("api-flood");
  assert.deepEqual(r.caps, { hit: HIT_CAP, api: API_CAP });
  assert.equal(r.queued, API_CAP, "queue must not grow past cap");
  assert.deepEqual(r.pending1, { hits: 2, credits: 6, bytes: 100 }, "admitted client counts exact at cap");
  assert.deepEqual(r.pending25000, { hits: 0, credits: 0, bytes: 0 });
  assert.deepEqual(r.droppedApiUsage, { hits: 5000, credits: 5000, bytes: 50 }, "every dropped unit counted");
  assert.equal(r.pgCalls, 1, "one coalesced emergency-flush attempt, then cooldown (no retry storm)");
});

test("apiHitQueue at cap with healthy DB: emergency flush drains, new client admitted with zero loss", () => {
  const r = run("api-overflow-flush");
  assert.equal(r.flushedApi.length, 1);
  assert.equal(r.flushedApi[0].rows, API_CAP);
  assert.equal(r.flushedApi[0].hitsSum, API_CAP);
  assert.equal(r.flushedApi[0].creditsSum, API_CAP);
  assert.equal(r.queued, 1);
  assert.deepEqual(r.pendingNew, { hits: 1, credits: 3, bytes: 70 });
  assert.deepEqual(r.droppedApiUsage, { hits: 0, credits: 0, bytes: 0 });
});

test("hitQueue: 10,000 distinct paths at cap, existing aggregates, overflow dropped+counted, flush exact", () => {
  const r = run("hit-flood");
  assert.equal(r.queuedBeforeFlush, HIT_CAP);
  assert.equal(r.droppedHits, 1);
  assert.equal(r.queuedAfterFlush, 0);
  assert.equal(r.flushedPage.length, 1);
  assert.equal(r.flushedPage[0].rows, HIT_CAP);
  assert.equal(r.flushedPage[0].hitsSum, HIT_CAP + 1);
});

test("hitQueue flush-failure re-merge cannot exceed cap and preserves original counts", () => {
  const r = run("hit-merge-fail");
  assert.equal(r.queuedAfterFailedFlush, HIT_CAP, "re-merge must not double the queue");
  assert.equal(r.droppedHits, HIT_CAP, "during-flush spray dropped+counted, originals kept");
  assert.equal(r.flushedPage.at(-1).rows, HIT_CAP);
  assert.equal(r.flushedPage.at(-1).hitsSum, HIT_CAP);
  assert.equal(r.queuedAfterFlush, 0);
});

test("apiHitQueue flush-failure re-merge cannot exceed cap and preserves original counts", () => {
  const r = run("api-merge-fail");
  assert.equal(r.queuedAfterFailedFlush, API_CAP, "re-merge must not double the queue");
  assert.deepEqual(r.droppedApiUsage, { hits: API_CAP, credits: API_CAP, bytes: 0 });
  assert.equal(r.pgCalls, 1, "20,000 overflow waiters coalesce onto the in-flight flush");
  assert.equal(r.flushedApi.at(-1).rows, API_CAP);
  assert.equal(r.flushedApi.at(-1).hitsSum, API_CAP);
  assert.equal(r.queuedAfterFlush, 0);
});

test("clientId validated/coerced and hit key fields length-bounded", () => {
  const r = run("validation");
  assert.equal(r.apiQueued, 1, "only the valid numeric clientId queues");
  assert.deepEqual(r.pending42, { hits: 1, credits: 2, bytes: 10 });
  assert.deepEqual(r.pending42Str, { hits: 1, credits: 2, bytes: 10 });
  assert.equal(r.flushedPage[0].pathLen, 200);
  assert.equal(r.flushedPage[0].refLen, 100);
  assert.equal(r.flushedPage[0].countryLen, 2);
  assert.ok(r.flushedPage[0].deviceLen <= 16);
  assert.ok(r.flushedPage[0].langLen <= 16);
});
