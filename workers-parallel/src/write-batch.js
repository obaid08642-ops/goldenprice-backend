// Radar Price — PARALLEL batched write layer (slice 2, 2026-12-25).
//
// Problem: writing each of the 157 assets as its own DB operation every
// minute = 157 x 43,200 = 6,782,400 ops/month = 33.9x the Prisma Free
// budget (200,000 ops/month, one SQL statement = one op). Batching all
// updates into ONE statement per minute = 43,200 ops/month = 21.6%.
// See tools/write-ops-model.mjs for the full accounting, including the
// BEGIN/COMMIT and retry variants.
//
// Design:
//  - In-memory buffer, one row per symbol (newest ts wins). The reliable
//    path is collect+buffer+flush inside ONE scheduled invocation: a
//    Workers isolate is not guaranteed to survive between invocations, so
//    a buffer filled by fetch handlers and drained by a later cron in a
//    different isolate would silently lose rows. Cross-isolate buffering
//    needs a Durable Object (single writer) — a later slice, named in
//    README-AR.md, not pretended here.
//  - Poison/future rejection at enqueue: unknown symbol, non-finite /
//    non-positive / absurd price, future ts beyond clock skew, stale ts
//    beyond 2 cadences, unknown source slot, and price jumps > maxJumpPct
//    vs the last accepted price. A jump is quarantined, not dropped
//    forever: a second consecutive row agreeing with the quarantined
//    price (within confirmTolerancePct) is accepted as a real move, so a
//    genuine crash/rally cannot deadlock against a stale reference while
//    a one-off spike never lands.
//  - Idempotency: batchKey is content-addressed (SHA-256 of the canonical
//    sorted rows), NOT window-addressed. A retry after a lost response —
//    even in the next minute — reproduces the identical key, so the
//    server ledger recognises the duplicate instead of double-applying.
//    Row-level (symbol, ts) conflict handling covers overlapping batches
//    whose keys differ. See src/write-sql.js for the single statement.
//  - Retry with exponential backoff + jitter, Retry-After honoured
//    (deferred to the next scheduled flush if longer than the in-flight
//    cap). Partial application: applied/duplicate rows leave the buffer,
//    failed rows are retried as a subset, then kept for the next flush.
//    A batch that keeps failing fatally is dead-lettered after
//    maxFlushFailures so one poison batch cannot block the buffer forever.
//  - Transport is injected (src/write-transport.js): Workers has no direct
//    TCP to the database in this design, so writes go over HTTP to a
//    switchable endpoint / service binding configured by env, with the
//    token read from env only — no secret ever lives in code.
import { SYMBOLS } from "./catalog-symbols.js";
import { cadenceOf, fetchAsset } from "./sources.js";

export const WRITE_DEFAULTS = {
  maxFutureSkewMs: 120_000, // source clocks may run slightly ahead
  staleCadences: 2, // same staleness rule as sources.js validateQuote
  maxJumpPct: 50, // vs last accepted price; 0 disables the jump guard
  confirmTolerancePct: 2, // second row within this of quarantine = real move
  maxPrice: 1e12, // absolute sanity cap, far above any catalog asset
  attempts: 4, // 1 try + 3 retries inside one flush
  baseDelayMs: 250,
  maxDelayMs: 8_000,
  maxFlushFailures: 5, // fatal/exhausted flushes before dead-lettering
  maxDeadLetters: 1_000,
};

const SOURCE_SLOT_RE = /^(?:slot-[a-c]|quorum:slot-[a-c](?:\+slot-[a-c]){1,2})$/;

export function validateRow(row, { nowMs = Date.now(), referencePrice = null, opts = {} } = {}) {
  const o = { ...WRITE_DEFAULTS, ...opts };
  if (!row || typeof row !== "object") return { ok: false, reason: "not-object" };
  // Exact catalog symbol only. No case-folding: a lowercase or padded
  // symbol means the producer is confused, and silently fixing it could
  // mask an asset mixup.
  if (typeof row.symbol !== "string" || !SYMBOLS.has(row.symbol)) {
    return { ok: false, reason: "unknown-symbol" };
  }
  if (typeof row.price !== "number" || !Number.isFinite(row.price) || row.price <= 0) {
    return { ok: false, reason: "bad-price" };
  }
  if (row.price > o.maxPrice) return { ok: false, reason: "price-too-large" };
  if (typeof row.ts !== "number" || !Number.isFinite(row.ts) || row.ts <= 0) {
    return { ok: false, reason: "bad-ts" };
  }
  if (row.ts - nowMs > o.maxFutureSkewMs) return { ok: false, reason: "future-ts" };
  if (nowMs - row.ts > cadenceOf(row.symbol) * o.staleCadences * 1000) {
    return { ok: false, reason: "stale-ts" };
  }
  if (typeof row.sourceSlot !== "string" || !SOURCE_SLOT_RE.test(row.sourceSlot)) {
    return { ok: false, reason: "bad-source-slot" };
  }
  if (o.maxJumpPct > 0 && referencePrice !== null && referencePrice > 0) {
    const jumpPct = (Math.abs(row.price - referencePrice) / referencePrice) * 100;
    if (jumpPct > o.maxJumpPct) return { ok: false, reason: "jump-too-large", jumpPct };
  }
  return { ok: true };
}

// Canonical row form: sorted by symbol, fixed field order, price via
// String() so the same numeric value always serialises identically.
export function canonicalRows(rows) {
  return [...rows]
    .sort((a, b) => (a.symbol < b.symbol ? -1 : a.symbol > b.symbol ? 1 : 0))
    .map((r) => ({
      symbol: r.symbol,
      price: r.price,
      ts: Math.trunc(r.ts),
      sourceSlot: r.sourceSlot,
    }));
}

export async function batchKeyFor(rows) {
  const canonical = canonicalRows(rows)
    .map((r) => `${r.symbol}|${String(r.price)}|${r.ts}|${r.sourceSlot}`)
    .join("\n");
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(canonical));
  const hex = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
  return `w1:${hex.slice(0, 32)}`;
}

export async function buildBatch(rows, { nowMs = Date.now() } = {}) {
  const canonical = canonicalRows(rows);
  return {
    batchKey: await batchKeyFor(canonical),
    windowStartMs: Math.floor(nowMs / 60_000) * 60_000, // metadata, not in key
    createdAtMs: nowMs,
    rowCount: canonical.length,
    rows: canonical,
  };
}

const defaultSleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export class WriteBuffer {
  constructor(opts = {}) {
    this.opts = { ...WRITE_DEFAULTS, ...opts };
    this.rows = new Map(); // symbol -> accepted row awaiting flush
    this.lastApplied = new Map(); // symbol -> last price the server acked
    this.quarantine = new Map(); // symbol -> jump-rejected candidate row
    this.deadLetters = [];
    this.failuresByKey = new Map(); // batchKey -> failed flush count
    this.inFlight = null;
    this.stats = {
      accepted: 0, replaced: 0, rejected: {}, duplicates: 0,
      flushes: 0, appliedRows: 0, duplicateBatches: 0, partialFlushes: 0,
      retries: 0, deadLettered: 0, statementsUpperBound: 0,
    };
  }

  get size() { return this.rows.size; }
  peek() { return canonicalRows([...this.rows.values()]); }

  #reject(reason, extra = {}) {
    this.stats.rejected[reason] = (this.stats.rejected[reason] || 0) + 1;
    return { accepted: false, reason, ...extra };
  }

  enqueue(row, nowMs = Date.now()) {
    const buffered = row && typeof row.symbol === "string" ? this.rows.get(row.symbol) : undefined;
    const reference = buffered ? buffered.price
      : row && this.lastApplied.has(row.symbol) ? this.lastApplied.get(row.symbol) : null;
    const v = validateRow(row, { nowMs, referencePrice: reference, opts: this.opts });
    if (!v.ok) {
      if (v.reason === "jump-too-large") {
        // Confirmation path: a newer row agreeing with the quarantined
        // candidate proves a real move; accept it and clear quarantine.
        const q = this.quarantine.get(row.symbol);
        if (q && row.ts > q.ts &&
            Math.abs(row.price - q.price) / q.price * 100 <= this.opts.confirmTolerancePct) {
          this.quarantine.delete(row.symbol);
          return this.#accept(row, buffered, "jump-confirmed");
        }
        this.quarantine.set(row.symbol, { ...row });
      }
      return this.#reject(v.reason, v.jumpPct !== undefined ? { jumpPct: v.jumpPct } : {});
    }
    if (buffered) {
      if (row.ts < buffered.ts) return this.#reject("out-of-order");
      if (row.ts === buffered.ts) {
        if (row.price === buffered.price) {
          this.stats.duplicates++;
          return { accepted: false, reason: "duplicate" };
        }
        return this.#reject("ts-conflict"); // same instant, different price: keep first
      }
    }
    this.quarantine.delete(row.symbol);
    return this.#accept(row, buffered);
  }

  #accept(row, buffered, note) {
    const clean = {
      symbol: row.symbol, price: row.price,
      ts: Math.trunc(row.ts), sourceSlot: row.sourceSlot,
    };
    this.rows.set(clean.symbol, clean);
    this.stats.accepted++;
    if (buffered) this.stats.replaced++;
    return { accepted: true, replaced: Boolean(buffered), ...(note ? { note } : {}) };
  }

  enqueueMany(rows, nowMs = Date.now()) {
    const summary = { accepted: 0, rejected: [] };
    for (const row of rows) {
      const r = this.enqueue(row, nowMs);
      if (r.accepted) summary.accepted++;
      else summary.rejected.push({ symbol: row && row.symbol, reason: r.reason });
    }
    return summary;
  }

  // Remove snapshot rows the server acked, but only if the buffered row is
  // still that exact row — a newer row enqueued mid-flush must survive.
  #drainAcked(ackedRows) {
    let drained = 0;
    for (const r of ackedRows) {
      const cur = this.rows.get(r.symbol);
      if (cur && cur.ts === r.ts && cur.price === r.price) {
        this.rows.delete(r.symbol);
        drained++;
      }
      this.lastApplied.set(r.symbol, r.price);
    }
    return drained;
  }

  #registerFailure(batchKey, pendingRows) {
    const n = (this.failuresByKey.get(batchKey) || 0) + 1;
    this.failuresByKey.set(batchKey, n);
    if (n < this.opts.maxFlushFailures) return false;
    // Dead-letter: drop exactly these rows (if unchanged) so one poison
    // batch cannot block every later minute. Bounded + inspectable.
    for (const r of pendingRows) {
      const cur = this.rows.get(r.symbol);
      if (cur && cur.ts === r.ts && cur.price === r.price) this.rows.delete(r.symbol);
      this.deadLetters.push({ ...r, batchKey, failedFlushes: n });
    }
    if (this.deadLetters.length > this.opts.maxDeadLetters) {
      this.deadLetters.splice(0, this.deadLetters.length - this.opts.maxDeadLetters);
    }
    this.stats.deadLettered += pendingRows.length;
    this.failuresByKey.delete(batchKey);
    return true;
  }

  #backoffMs(attempt, rng) {
    const ceiling = Math.min(this.opts.maxDelayMs, this.opts.baseDelayMs * 2 ** (attempt - 1));
    return Math.round(ceiling * (0.5 + rng() / 2)); // jitter: 50–100% of ceiling
  }

  // Flush the whole buffer as ONE batch (one DB statement server-side).
  // Concurrent calls coalesce onto the in-flight flush.
  flush(transport, { nowMs = Date.now(), sleep = defaultSleep, rng = Math.random } = {}) {
    if (this.inFlight) return this.inFlight;
    this.inFlight = this.#flush(transport, { nowMs, sleep, rng })
      .finally(() => { this.inFlight = null; });
    return this.inFlight;
  }

  async #flush(transport, { nowMs, sleep, rng }) {
    const snapshot = this.peek();
    if (!snapshot.length) {
      // Quiet minute = zero statements. This is what keeps the monthly
      // count at the ceiling, not above it.
      return { status: "empty", rows: 0, attempts: 0, statementsUpperBound: 0, kept: 0 };
    }
    this.stats.flushes++;
    let pending = snapshot;
    let statements = 0; // every send may have reached the DB: count it
    let lastError = null;

    for (let attempt = 1; attempt <= this.opts.attempts; attempt++) {
      const batch = await buildBatch(pending, { nowMs });
      let res;
      try {
        statements++;
        this.stats.statementsUpperBound++;
        res = await transport.send(batch);
      } catch (e) {
        lastError = e;
        if (e && e.retryable === false) {
          const dead = this.#registerFailure(batch.batchKey, pending);
          return {
            status: dead ? "dead-lettered" : "fatal", batchKey: batch.batchKey,
            rows: snapshot.length, attempts: attempt, statementsUpperBound: statements,
            kept: dead ? 0 : pending.length, error: String(e.message || e),
          };
        }
        if (attempt === this.opts.attempts) break;
        this.stats.retries++;
        const retryAfterMs = e && Number.isFinite(e.retryAfterMs) ? e.retryAfterMs : null;
        if (retryAfterMs !== null && retryAfterMs > this.opts.maxDelayMs) {
          // Server asked for a longer wait than one invocation should
          // hold: keep rows, next scheduled flush retries the same key.
          return {
            status: "deferred", batchKey: batch.batchKey, rows: snapshot.length,
            attempts: attempt, statementsUpperBound: statements,
            kept: pending.length, retryAfterMs,
          };
        }
        await sleep(retryAfterMs !== null ? retryAfterMs : this.#backoffMs(attempt, rng));
        continue;
      }

      if (res.status === "applied" || res.status === "duplicate") {
        const ackedSymbols = new Set(
          res.status === "duplicate" && !res.applied && !res.duplicates
            ? pending.map((r) => r.symbol)
            : [...(res.applied || []), ...(res.duplicates || [])],
        );
        const acked = pending.filter((r) => ackedSymbols.has(r.symbol));
        const unacked = pending.filter((r) => !ackedSymbols.has(r.symbol));
        this.#drainAcked(acked);
        this.stats.appliedRows += acked.length;
        if (res.status === "duplicate") this.stats.duplicateBatches++;
        this.failuresByKey.delete(batch.batchKey);
        if (!unacked.length) {
          return {
            status: res.status, batchKey: batch.batchKey, rows: snapshot.length,
            applied: acked.length, attempts: attempt,
            statementsUpperBound: statements, kept: 0,
          };
        }
        pending = unacked; // server acked a subset without saying partial
        if (attempt === this.opts.attempts) break;
        this.stats.retries++;
        await sleep(this.#backoffMs(attempt, rng));
        continue;
      }

      if (res.status === "partial") {
        this.stats.partialFlushes++;
        const failedSymbols = new Set((res.failed || []).map((f) => f.symbol));
        const acked = pending.filter((r) => !failedSymbols.has(r.symbol));
        this.#drainAcked(acked);
        this.stats.appliedRows += acked.length;
        pending = pending.filter((r) => failedSymbols.has(r.symbol));
        if (!pending.length) {
          return {
            status: "applied", batchKey: batch.batchKey, rows: snapshot.length,
            applied: snapshot.length, attempts: attempt,
            statementsUpperBound: statements, kept: 0,
          };
        }
        if (attempt === this.opts.attempts) break;
        this.stats.retries++;
        await sleep(this.#backoffMs(attempt, rng));
        continue; // retry only the failed subset; its key is content-derived
      }

      // Unknown status from transport: treat as retryable protocol error.
      // Safe because the batch key makes the retry idempotent.
      lastError = new Error(`unknown transport status: ${res && res.status}`);
      if (attempt === this.opts.attempts) break;
      this.stats.retries++;
      await sleep(this.#backoffMs(attempt, rng));
    }

    const batch = await buildBatch(pending, { nowMs });
    const dead = this.#registerFailure(batch.batchKey, pending);
    return {
      status: dead ? "dead-lettered" : "failed-kept", batchKey: batch.batchKey,
      rows: snapshot.length, attempts: this.opts.attempts,
      statementsUpperBound: statements, kept: dead ? 0 : pending.length,
      error: lastError ? String(lastError.message || lastError) : null,
    };
  }
}

// One scheduled sweep: fetch every asset through the multi-source layer,
// enqueue the valid quotes, flush once. Fetch failures and rejected rows
// are reported per symbol, never silently swallowed; the batch still
// flushes with whatever valid rows it has (a missing asset keeps its last
// price server-side, which is the correct degradation).
export async function collectAndFlush(buffer, {
  fetchSlot, strategy = "alternating", transport,
  nowMs = Date.now(), sleep, rng, concurrency = 25,
} = {}) {
  const symbols = [...SYMBOLS];
  const fetched = [];
  for (let i = 0; i < symbols.length; i += concurrency) {
    const chunk = symbols.slice(i, i + concurrency);
    fetched.push(...await Promise.all(
      chunk.map((sym) => fetchAsset(sym, { strategy, fetchSlot, nowMs })),
    ));
  }
  const fetchFailed = fetched.filter((r) => !r.ok)
    .map((r) => ({ symbol: r.symbol, reason: r.reason }));
  const enq = buffer.enqueueMany(
    fetched.filter((r) => r.ok)
      .map((r) => ({ symbol: r.symbol, price: r.price, ts: r.ts, sourceSlot: r.sourceSlot })),
    nowMs,
  );
  const flush = transport
    ? await buffer.flush(transport, { nowMs, sleep, rng })
    : { status: "buffered-only", kept: buffer.size, statementsUpperBound: 0 };
  return {
    assets: symbols.length, fetchedOk: fetched.length - fetchFailed.length,
    fetchFailed, enqueued: enq.accepted, rejected: enq.rejected, flush,
  };
}
