import { test } from "node:test";
import assert from "node:assert/strict";
import { SYMBOLS } from "../src/catalog-symbols.js";
import {
  WriteBuffer, validateRow, buildBatch, batchKeyFor, collectAndFlush,
} from "../src/write-batch.js";
import { createRefStore, applyBatchRef, snapshotRef } from "../src/write-store-ref.js";
import { buildBatchStatement, BATCH_SQL } from "../src/write-sql.js";
import { diffJson } from "../src/compare.js";
import { monthlyOps, writeOpsScenarios } from "../tools/write-ops-model.mjs";

const NOW = 1_798_208_533_000;
const noSleep = async () => {};
const rng0 = () => 0;
const row = (symbol, price, ts = NOW, sourceSlot = "slot-a") => ({ symbol, price, ts, sourceSlot });
const allRows = () => [...SYMBOLS].map((s, i) => row(s, 100 + i));
const refTransport = (store, opts = {}) => ({
  kind: "ref",
  send: async (batch) => applyBatchRef(store, batch, { nowMs: NOW, ...opts }),
});

test("full 157-asset batch = 1 statement, store matches field-by-field", async () => {
  const store = createRefStore();
  const buffer = new WriteBuffer();
  assert.equal(buffer.enqueueMany(allRows(), NOW).accepted, 157);
  const res = await buffer.flush(refTransport(store), { nowMs: NOW, sleep: noSleep, rng: rng0 });
  assert.equal(res.status, "applied");
  assert.equal(res.applied, 157);
  assert.equal(res.statementsUpperBound, 1);
  assert.equal(store.statements, 1);
  assert.equal(buffer.size, 0);
  const expectedLatest = {};
  for (const r of allRows()) expectedLatest[r.symbol] = { price: r.price, ts: r.ts, sourceSlot: r.sourceSlot };
  const d = diffJson(
    { latest: expectedLatest, tickCount: 157, ledgerKeys: [res.batchKey], statements: 1 },
    snapshotRef(store),
  );
  assert.deepEqual(d.diffs, []);
});

test("batch key is content-addressed: order/window independent, price sensitive", async () => {
  const rows = [row("BTC", 90000), row("ETH", 3000)];
  const k1 = await batchKeyFor(rows);
  assert.equal(k1, await batchKeyFor([...rows].reverse()));
  const b1 = await buildBatch(rows, { nowMs: NOW });
  const b2 = await buildBatch(rows, { nowMs: NOW + 5 * 60_000 });
  assert.equal(b1.batchKey, b2.batchKey); // retry next minute = same key
  assert.notEqual(b1.windowStartMs, b2.windowStartMs);
  assert.notEqual(k1, await batchKeyFor([row("BTC", 90001), row("ETH", 3000)]));
});

test("duplicate replay: duplicate ack, store unchanged, still 1 statement", async () => {
  const store = createRefStore();
  const transport = refTransport(store);
  const b1 = new WriteBuffer();
  b1.enqueueMany(allRows(), NOW);
  await b1.flush(transport, { nowMs: NOW, sleep: noSleep, rng: rng0 });
  const before = snapshotRef(store);
  const b2 = new WriteBuffer();
  // Same rows enqueued while still fresh, flushed a minute later: the
  // content-addressed key is identical, so the ledger dedupes. (Re-
  // enqueueing the old rows a minute later would correctly hit the
  // stale guard for BTC/ETH — replay is a transport-level concern.)
  b2.enqueueMany(allRows(), NOW);
  const res = await b2.flush(transport, { nowMs: NOW + 60_000, sleep: noSleep, rng: rng0 });
  assert.equal(res.status, "duplicate");
  assert.equal(b2.size, 0);
  const after = snapshotRef(store);
  assert.equal(after.statements, before.statements + 1);
  assert.deepEqual({ ...after, statements: 0 }, { ...before, statements: 0 });
});

test("lost response: retry with same key applies exactly once", async () => {
  const store = createRefStore();
  const buffer = new WriteBuffer();
  buffer.enqueueMany(allRows(), NOW);
  let calls = 0;
  const transport = {
    send: async (batch) => {
      const r = applyBatchRef(store, batch, { nowMs: NOW });
      if (calls++ === 0) throw new Error("response lost");
      return r;
    },
  };
  const res = await buffer.flush(transport, { nowMs: NOW, sleep: noSleep, rng: rng0 });
  assert.equal(res.status, "duplicate");
  assert.equal(res.attempts, 2);
  assert.equal(store.ticks.size, 157);
});

test("partial failure: failed subset retried, then kept if still failing", async () => {
  const store = createRefStore();
  const buffer = new WriteBuffer();
  buffer.enqueueMany(allRows(), NOW);
  const fail = new Set(["BTC", "ETH", "GOLD"]);
  let calls = 0;
  const flaky = {
    send: async (batch) => applyBatchRef(store, batch, {
      nowMs: NOW, failSymbols: calls++ === 0 ? fail : new Set(),
    }),
  };
  const res = await buffer.flush(flaky, { nowMs: NOW, sleep: noSleep, rng: rng0 });
  assert.equal(res.status, "applied");
  assert.equal(res.attempts, 2);
  assert.equal(store.ticks.size, 157);
  assert.equal(buffer.size, 0);

  // Persistent partial: applied rows drain, failed rows stay buffered.
  const store2 = createRefStore();
  const buffer2 = new WriteBuffer({ attempts: 2 });
  buffer2.enqueueMany(allRows(), NOW);
  const alwaysPartial = {
    send: async (batch) => applyBatchRef(store2, batch, { nowMs: NOW, failSymbols: fail }),
  };
  const res2 = await buffer2.flush(alwaysPartial, { nowMs: NOW, sleep: noSleep, rng: rng0 });
  assert.equal(res2.status, "failed-kept");
  assert.equal(res2.kept, 3);
  assert.deepEqual(buffer2.peek().map((r) => r.symbol), ["BTC", "ETH", "GOLD"]);
  assert.equal(store2.ticks.size, 154);
});

test("poisoned/future values rejected with reasons, good rows unaffected", () => {
  const buffer = new WriteBuffer();
  assert.equal(buffer.enqueue(row("BTC", 90000), NOW).accepted, true);
  const cases = [
    [row("ETH", 3000, NOW + 600_000), "future-ts"],
    [row("ETH", Number.NaN), "bad-price"],
    [row("ETH", Infinity), "bad-price"],
    [row("ETH", 0), "bad-price"],
    [row("ETH", -1), "bad-price"],
    [row("ETH", "3000"), "bad-price"],
    [row("ETH", 1e13), "price-too-large"],
    [row("NOSUCH", 1), "unknown-symbol"],
    [row("eth", 3000), "unknown-symbol"],
    [row("GOLD", 4500, NOW - 3_600_000), "stale-ts"],
    [row("GOLD", 4500, NOW, "slot-z"), "bad-source-slot"],
    [row("BTC", 900000, NOW + 1000, "slot-b"), "jump-too-large"],
    [row("BTC", 91000, NOW - 1000), "out-of-order"],
    [row("BTC", 91000, NOW), "ts-conflict"],
    [null, "not-object"],
  ];
  for (const [r, reason] of cases) {
    const got = buffer.enqueue(r, NOW);
    assert.equal(got.accepted, false, JSON.stringify(r));
    assert.equal(got.reason, reason, JSON.stringify(r));
  }
  assert.equal(buffer.size, 1);
  assert.equal(buffer.peek()[0].price, 90000); // spike never replaced the good row
  // exact duplicate is a counted no-op, not an error
  assert.equal(buffer.enqueue(row("BTC", 90000), NOW).reason, "duplicate");
  assert.equal(validateRow(row("BTC", 1, NOW + 60_000), { nowMs: NOW }).ok, true); // within skew
});

test("jump guard: spike quarantined, confirmed real move accepted", () => {
  const buffer = new WriteBuffer();
  buffer.enqueue(row("BTC", 100), NOW);
  // +80% spike: quarantined
  assert.equal(buffer.enqueue(row("BTC", 180, NOW + 1000), NOW + 1000).reason, "jump-too-large");
  // next row back near the reference: spike was poison, normal row lands
  assert.equal(buffer.enqueue(row("BTC", 101, NOW + 2000), NOW + 2000).accepted, true);
  // genuine move: first row quarantined, second agreeing row confirms
  assert.equal(buffer.enqueue(row("BTC", 180, NOW + 3000), NOW + 3000).reason, "jump-too-large");
  const confirmed = buffer.enqueue(row("BTC", 182, NOW + 4000), NOW + 4000);
  assert.equal(confirmed.accepted, true);
  assert.equal(confirmed.note, "jump-confirmed");
  assert.equal(buffer.peek()[0].price, 182);
});

test("retry backoff grows, is capped, Retry-After defers long waits", async () => {
  const delays = [];
  const sleep = async (ms) => { delays.push(ms); };
  const buffer = new WriteBuffer({ attempts: 4, baseDelayMs: 250, maxDelayMs: 8000 });
  buffer.enqueue(row("BTC", 90000), NOW);
  let calls = 0;
  const transport = {
    send: async () => {
      calls++;
      if (calls < 4) throw new Error("down");
      return { status: "applied", applied: ["BTC"] };
    },
  };
  const res = await buffer.flush(transport, { nowMs: NOW, sleep, rng: rng0 });
  assert.equal(res.status, "applied");
  assert.equal(res.attempts, 4);
  assert.deepEqual(delays, [125, 250, 500]); // 250/500/1000 ceilings, jitter floor 50%

  const buffer2 = new WriteBuffer();
  buffer2.enqueue(row("BTC", 90000), NOW);
  const throttled = {
    send: async () => {
      const e = new Error("429"); e.retryable = true; e.retryAfterMs = 60_000; throw e;
    },
  };
  const res2 = await buffer2.flush(throttled, { nowMs: NOW, sleep, rng: rng0 });
  assert.equal(res2.status, "deferred");
  assert.equal(res2.kept, 1);
  assert.equal(buffer2.size, 1); // kept for the next scheduled flush
});

test("fatal failure: no in-flush retry, dead-letter after maxFlushFailures", async () => {
  const buffer = new WriteBuffer({ maxFlushFailures: 2 });
  buffer.enqueue(row("BTC", 90000), NOW);
  let calls = 0;
  const fatal = {
    send: async () => {
      calls++;
      const e = new Error("422 validation"); e.retryable = false; throw e;
    },
  };
  const r1 = await buffer.flush(fatal, { nowMs: NOW, sleep: noSleep, rng: rng0 });
  assert.equal(r1.status, "fatal");
  assert.equal(calls, 1);
  assert.equal(buffer.size, 1);
  const r2 = await buffer.flush(fatal, { nowMs: NOW, sleep: noSleep, rng: rng0 });
  assert.equal(r2.status, "dead-lettered");
  assert.equal(buffer.size, 0);
  assert.equal(buffer.deadLetters.length, 1);
  assert.equal(buffer.deadLetters[0].symbol, "BTC");
});

test("empty buffer flush sends nothing (quiet minute = 0 ops); concurrent flush coalesces", async () => {
  const buffer = new WriteBuffer();
  let calls = 0;
  const transport = { send: async () => { calls++; return { status: "applied", applied: ["BTC"] }; } };
  assert.equal((await buffer.flush(transport, { nowMs: NOW })).status, "empty");
  assert.equal(calls, 0);
  buffer.enqueue(row("BTC", 90000), NOW);
  const [a, b] = await Promise.all([
    buffer.flush(transport, { nowMs: NOW, sleep: noSleep }),
    buffer.flush(transport, { nowMs: NOW, sleep: noSleep }),
  ]);
  assert.equal(calls, 1);
  assert.equal(a, b);
});

test("newer row enqueued mid-flush survives the drain", async () => {
  const buffer = new WriteBuffer();
  buffer.enqueue(row("BTC", 90000), NOW);
  const transport = {
    send: async () => {
      buffer.enqueue(row("BTC", 90500, NOW + 5000), NOW + 5000);
      return { status: "applied", applied: ["BTC"] };
    },
  };
  const res = await buffer.flush(transport, { nowMs: NOW, sleep: noSleep });
  assert.equal(res.status, "applied");
  assert.equal(buffer.size, 1);
  assert.equal(buffer.peek()[0].price, 90500);
  assert.equal(buffer.lastApplied.get("BTC"), 90000);
});

test("collectAndFlush: sweep all 157 via sources, one flush, failures named", async () => {
  const store = createRefStore();
  const buffer = new WriteBuffer();
  const fetchSlot = async (slot, sym) => {
    if (sym === "BTC") throw new Error("slot down");
    return { symbol: sym, price: 100, ts: NOW };
  };
  // BTC: all slots down -> named fetch failure; everything else lands.
  const res = await collectAndFlush(buffer, {
    fetchSlot, transport: refTransport(store), nowMs: NOW, sleep: noSleep, rng: rng0,
  });
  assert.equal(res.assets, 157);
  assert.equal(res.fetchedOk, 156);
  assert.deepEqual(res.fetchFailed, [{ symbol: "BTC", reason: "all-slots-failed" }]);
  assert.equal(res.flush.status, "applied");
  assert.equal(res.flush.statementsUpperBound, 1);
  assert.equal(store.ticks.size, 156);
});

test("single-statement SQL: ledger + ticks + latest in one statement", async () => {
  const batch = await buildBatch([row("BTC", 90000.5), row("ETH", 3000)], { nowMs: NOW });
  const stmt = buildBatchStatement(batch);
  assert.equal(stmt.statementCount, 1);
  assert.equal((stmt.sql.match(/;/g) || []).length, 0); // one statement, no separators
  for (const frag of ["ingest_batches", "price_ticks", "latest_prices", "ON CONFLICT (idempotency_key) DO NOTHING", "unnest"]) {
    assert.ok(stmt.sql.includes(frag), frag);
  }
  assert.deepEqual(stmt.params[1], ["BTC", "ETH"]);
  assert.deepEqual(stmt.params[2], ["90000.5", "3000"]); // numeric as string
  assert.equal(BATCH_SQL, stmt.sql);
});

test("ops model arithmetic: batched fits Free, per-asset does not", () => {
  const s = writeOpsScenarios();
  assert.equal(s.perAssetPerMinute.opsPerMonth, 6_782_400);
  assert.equal(s.perAssetPerMinute.fitsFree, false);
  assert.equal(s.batched1min.opsPerMonth, 43_200);
  assert.equal(s.batched1min.pctOfFree, 21.6);
  assert.equal(s.batched1min.headroomOps, 156_800);
  assert.equal(s.batched1min31days.opsPerMonth, 44_640);
  assert.equal(s.batched1minExplicitTxn.opsPerMonth, 129_600);
  assert.equal(s.batched1minSeparateIdempotencyCheck.opsPerMonth, 86_400);
  assert.equal(s.batched5min.opsPerMonth, 8_640);
  assert.equal(s.batchedPlusLiveTouches, 114_480);
  assert.ok(s.batched1minWithRetries.opsPerMonth < 45_000);
  assert.equal(monthlyOps({ flushEveryMin: 15 }).opsPerMonth, 2_880);
});

test("scheduled wiring: write off by default, flushes when transport injected, config error captured", async () => {
  const { scheduled } = await import("../src/worker.js");
  const warmFetch = async () => new Response(JSON.stringify({ ok: 1 }), {
    status: 200, headers: { "content-type": "application/json", "cache-control": "public, s-maxage=10" },
  });
  const off = await scheduled({ ORIGIN_URL: "https://origin.invalid" }, { fetch: warmFetch, cache: null });
  assert.equal(off.write.status, "off");
  assert.equal(off.write.statementsUpperBound, 0);
  assert.equal(off.warmed.length, 3);

  const store = createRefStore();
  const buffer = new WriteBuffer();
  buffer.enqueue(row("BTC", 90000), NOW);
  const on = await scheduled(
    { ORIGIN_URL: "https://origin.invalid" },
    { fetch: warmFetch, cache: null, writeBuffer: buffer, writeTransport: refTransport(store), sleep: noSleep, rng: rng0 },
  );
  assert.equal(on.write.status, "applied");
  assert.equal(store.ticks.size, 1);
  assert.equal(buffer.size, 0);

  const bad = await scheduled(
    { ORIGIN_URL: "https://origin.invalid", WRITE_TRANSPORT: "http" },
    { fetch: warmFetch, cache: null },
  );
  assert.equal(bad.write.status, "config-error"); // captured, warming unaffected
  assert.equal(bad.warmed.length, 3);
});
