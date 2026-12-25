// Reference in-memory store implementing the write-endpoint semantics of
// src/write-sql.js, for simulation and tests ONLY. It is not a database,
// connects nowhere, and must never be wired as a production transport:
// its job is to make the contract executable so batch / duplicate /
// partial / poison behaviour can be compared field-by-field before the
// real endpoint exists.
//
// Semantics mirrored from the single SQL statement:
//  - one applyBatchRef call = one statement (store.statements++), even
//    for a duplicate replay — the ledger check costs an operation.
//  - ledger hit => duplicate, nothing changes.
//  - tick (symbol, ts) conflict => first write wins, row reported as
//    duplicate; latest price only moves forward in ts.
// Partial failure: a single SQL statement is atomic, so per-row failure
// cannot happen inside it. It can still be reported by an endpoint that
// pre-validates rows or applies in chunks, and the buffer handles it —
// failSymbols simulates that endpoint behaviour. A partial batch is NOT
// entered in the ledger as fully applied: replaying it must retry the
// failed rows while the applied ones dedupe by (symbol, ts).

export function createRefStore() {
  return {
    ledger: new Map(), // batchKey -> {rowCount, appliedAtMs}
    ticks: new Map(), // "SYM|ts" -> row
    latest: new Map(), // symbol -> row
    statements: 0,
  };
}

export function applyBatchRef(store, batch, { failSymbols = new Set(), nowMs = Date.now() } = {}) {
  store.statements++;
  const symbols = batch.rows.map((r) => r.symbol);
  if (store.ledger.has(batch.batchKey)) {
    return { status: "duplicate", applied: [], duplicates: symbols, failed: [] };
  }
  const applied = [], duplicates = [], failed = [];
  for (const row of batch.rows) {
    if (failSymbols.has(row.symbol)) {
      failed.push({ symbol: row.symbol, reason: "simulated-row-failure" });
      continue;
    }
    const tickKey = `${row.symbol}|${row.ts}`;
    if (store.ticks.has(tickKey)) {
      duplicates.push(row.symbol); // first write wins
    } else {
      store.ticks.set(tickKey, { ...row });
      applied.push(row.symbol);
    }
    const cur = store.latest.get(row.symbol);
    if (!cur || row.ts > cur.ts) store.latest.set(row.symbol, { ...row });
  }
  if (!failed.length) {
    store.ledger.set(batch.batchKey, { rowCount: batch.rowCount, appliedAtMs: nowMs });
    return { status: "applied", applied, duplicates, failed };
  }
  return { status: "partial", applied, duplicates, failed };
}

// Plain sorted snapshot for field-by-field diffJson comparison.
export function snapshotRef(store) {
  const latest = {};
  for (const sym of [...store.latest.keys()].sort()) {
    const r = store.latest.get(sym);
    latest[sym] = { price: r.price, ts: r.ts, sourceSlot: r.sourceSlot };
  }
  return {
    latest,
    tickCount: store.ticks.size,
    ledgerKeys: [...store.ledger.keys()].sort(),
    statements: store.statements,
  };
}
