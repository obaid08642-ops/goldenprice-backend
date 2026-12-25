// Write-layer simulation: full 157-asset batch, duplicate replay, partial
// failure, poisoned values, and lost-response retry — each compared
// field-by-field (src/compare.js diffJson) against an independently built
// expected store. Run: node tools/simulate-write.mjs (exit 1 on mismatch)
import { SYMBOLS } from "../src/catalog-symbols.js";
import { WriteBuffer, buildBatch } from "../src/write-batch.js";
import { createRefStore, applyBatchRef, snapshotRef } from "../src/write-store-ref.js";
import { diffJson } from "../src/compare.js";
import { writeOpsScenarios } from "./write-ops-model.mjs";

let failures = 0, checks = 0;
const check = (cond, msg) => { checks++; if (!cond) { failures++; console.error("FAIL", msg); } };
const noSleep = async () => {};
const rng0 = () => 0;

const NOW = 1_798_208_533_000; // fixed instant: deterministic simulation
const priceOf = (sym) => [...sym].reduce((a, c) => a + c.charCodeAt(0), 0) * 1.5;
const allRows = (ts = NOW) => [...SYMBOLS].map((s) => ({
  symbol: s, price: priceOf(s), ts, sourceSlot: "slot-a",
}));
// Expected snapshot built from first principles, not from the store code.
const expectedSnapshot = (rows, { tickCount, ledgerKeys, statements }) => {
  const latest = {};
  for (const r of [...rows].sort((a, b) => a.symbol.localeCompare(b.symbol))) {
    latest[r.symbol] = { price: r.price, ts: r.ts, sourceSlot: r.sourceSlot };
  }
  return { latest, tickCount, ledgerKeys: [...ledgerKeys].sort(), statements };
};
const compareStore = (store, expected, label) => {
  const d = diffJson(expected, snapshotRef(store));
  check(d.diffs.length === 0, `${label}: ${JSON.stringify(d.diffs.slice(0, 3))}`);
};

// A) Full batch: 157 assets, one statement, field-by-field equality.
{
  const store = createRefStore();
  const buffer = new WriteBuffer();
  const enq = buffer.enqueueMany(allRows(), NOW);
  check(enq.accepted === 157 && enq.rejected.length === 0, `A enqueue ${JSON.stringify(enq.rejected)}`);
  const transport = { kind: "ref", send: async (batch) => applyBatchRef(store, batch, { nowMs: NOW }) };
  const res = await buffer.flush(transport, { nowMs: NOW, sleep: noSleep, rng: rng0 });
  check(res.status === "applied" && res.applied === 157, `A flush ${JSON.stringify(res)}`);
  check(res.statementsUpperBound === 1 && store.statements === 1, "A must be exactly 1 statement");
  check(buffer.size === 0, "A buffer drained");
  const batch = await buildBatch(allRows(), { nowMs: NOW });
  check(res.batchKey === batch.batchKey, "A batch key is content-addressed");
  compareStore(store, expectedSnapshot(allRows(), {
    tickCount: 157, ledgerKeys: [batch.batchKey], statements: 1,
  }), "A store");

  // B) Duplicate replay: same rows re-enqueued next minute, same key,
  // server says duplicate, store unchanged except the statement count.
  const buffer2 = new WriteBuffer();
  buffer2.enqueueMany(allRows(), NOW); // enqueued fresh, flushed next minute
  const res2 = await buffer2.flush(transport, { nowMs: NOW + 60_000, sleep: noSleep, rng: rng0 });
  check(res2.status === "duplicate" && res2.batchKey === batch.batchKey, `B replay ${JSON.stringify(res2)}`);
  check(buffer2.size === 0, "B buffer drained on duplicate ack");
  compareStore(store, expectedSnapshot(allRows(), {
    tickCount: 157, ledgerKeys: [batch.batchKey], statements: 2,
  }), "B store unchanged (duplicate check still costs 1 statement)");
}

// C) Partial failure: 10 symbols fail first, subset retry lands them.
{
  const store = createRefStore();
  const buffer = new WriteBuffer();
  buffer.enqueueMany(allRows(), NOW);
  const failFirst = new Set([...SYMBOLS].slice(0, 10));
  let calls = 0;
  const transport = {
    kind: "ref",
    send: async (batch) => applyBatchRef(store, batch, {
      nowMs: NOW, failSymbols: calls++ === 0 ? failFirst : new Set(),
    }),
  };
  const res = await buffer.flush(transport, { nowMs: NOW, sleep: noSleep, rng: rng0 });
  check(res.status === "applied" && res.attempts === 2, `C flush ${JSON.stringify(res)}`);
  check(store.statements === 2, "C = 1 batch statement + 1 subset retry");
  check(buffer.size === 0, "C buffer drained");
  const snap = snapshotRef(store);
  check(snap.tickCount === 157 && Object.keys(snap.latest).length === 157, "C all 157 landed");
  const d = diffJson(expectedSnapshot(allRows(), {
    tickCount: 157, ledgerKeys: snap.ledgerKeys, statements: 2,
  }), snap);
  check(d.diffs.length === 0, `C store ${JSON.stringify(d.diffs.slice(0, 3))}`);
}

// D) Poisoned values: every poison rejected with its reason, only the
// good rows flush, store equals good-only expectation.
{
  const store = createRefStore();
  const buffer = new WriteBuffer();
  buffer.enqueue({ symbol: "BTC", price: 90_000, ts: NOW, sourceSlot: "slot-a" }, NOW);
  const poison = [
    [{ symbol: "ETH", price: 3_000, ts: NOW + 10 * 60_000, sourceSlot: "slot-a" }, "future-ts"],
    [{ symbol: "ETH", price: Number.NaN, ts: NOW, sourceSlot: "slot-a" }, "bad-price"],
    [{ symbol: "ETH", price: -5, ts: NOW, sourceSlot: "slot-a" }, "bad-price"],
    [{ symbol: "ETH", price: "3000", ts: NOW, sourceSlot: "slot-a" }, "bad-price"],
    [{ symbol: "ETH", price: 1e15, ts: NOW, sourceSlot: "slot-a" }, "price-too-large"],
    [{ symbol: "NOSUCH", price: 1, ts: NOW, sourceSlot: "slot-a" }, "unknown-symbol"],
    [{ symbol: "eth", price: 3_000, ts: NOW, sourceSlot: "slot-a" }, "unknown-symbol"],
    [{ symbol: "GOLD", price: 4_500, ts: NOW - 3_600_000, sourceSlot: "slot-a" }, "stale-ts"],
    [{ symbol: "GOLD", price: 4_500, ts: NOW, sourceSlot: "slot-z" }, "bad-source-slot"],
    [{ symbol: "BTC", price: 900_000, ts: NOW + 1_000, sourceSlot: "slot-b" }, "jump-too-large"],
    [{ symbol: "BTC", price: 91_000, ts: NOW - 1_000, sourceSlot: "slot-a" }, "out-of-order"],
  ];
  for (const [row, reason] of poison) {
    const r = buffer.enqueue(row, NOW);
    check(!r.accepted && r.reason === reason, `D poison ${reason}: got ${JSON.stringify(r)}`);
  }
  buffer.enqueue({ symbol: "ETH", price: 3_000, ts: NOW, sourceSlot: "slot-b" }, NOW);
  buffer.enqueue({ symbol: "GOLD", price: 4_500, ts: NOW, sourceSlot: "slot-a" }, NOW);
  const transport = { kind: "ref", send: async (batch) => applyBatchRef(store, batch, { nowMs: NOW }) };
  const res = await buffer.flush(transport, { nowMs: NOW, sleep: noSleep, rng: rng0 });
  check(res.status === "applied" && res.applied === 3, `D flush ${JSON.stringify(res)}`);
  const good = [
    { symbol: "BTC", price: 90_000, ts: NOW, sourceSlot: "slot-a" },
    { symbol: "ETH", price: 3_000, ts: NOW, sourceSlot: "slot-b" },
    { symbol: "GOLD", price: 4_500, ts: NOW, sourceSlot: "slot-a" },
  ];
  const batch = await buildBatch(good, { nowMs: NOW });
  compareStore(store, expectedSnapshot(good, {
    tickCount: 3, ledgerKeys: [batch.batchKey], statements: 1,
  }), "D store = good rows only, BTC spike never landed");
}

// E) Lost response: server applied, response lost, retry hits the ledger.
{
  const store = createRefStore();
  const buffer = new WriteBuffer();
  buffer.enqueueMany(allRows(), NOW);
  let calls = 0;
  const transport = {
    kind: "ref",
    send: async (batch) => {
      const r = applyBatchRef(store, batch, { nowMs: NOW });
      if (calls++ === 0) throw new Error("response lost in transit");
      return r;
    },
  };
  const res = await buffer.flush(transport, { nowMs: NOW, sleep: noSleep, rng: rng0 });
  check(res.status === "duplicate" && res.attempts === 2, `E flush ${JSON.stringify(res)}`);
  check(store.ticks.size === 157, "E applied exactly once, no double ticks");
  check(buffer.size === 0, "E buffer drained");
}

console.log("ops model:", JSON.stringify(writeOpsScenarios(), null, 1));
console.log(`write simulation checks: ${checks}`);
console.log(failures ? `\nWRITE SIMULATION FAILED: ${failures}` : "\nWRITE SIMULATION OK: batch/duplicate/partial/poison/lost-response all match");
process.exit(failures ? 1 : 0);
