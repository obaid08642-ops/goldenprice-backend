// Radar Price — write receiver for batched price ticks (workers-parallel slice).
//
// Pure, dependency-free ESM: runs unchanged in Cloudflare Workers and Node >= 18.
// It validates one incoming batch (one batched write per minute), rejects
// poisoned / future-dated / unknown-origin payloads, and generates
// parameterized, idempotent SQL upserts. It never opens a DB connection and
// never executes SQL — the caller runs the statements in one transaction,
// after authenticating the caller (e.g. HMAC/shared secret at the edge).
// Origin allowlisting here is a second line of defence, not authentication.
//
// Expected batch shape (exact keys, no extras):
//   {
//     batchId: string,            // caller-generated, unique per source
//     source:  string,            // must be in config.allowedSources
//     sentAt:  number,            // epoch ms
//     ticks: [{ assetId, ts, price, currency?, volume? }, ...]
//   }

const BATCH_KEYS = new Set(['batchId', 'source', 'sentAt', 'ticks']);
const TICK_KEYS = new Set(['assetId', 'ts', 'price', 'currency', 'volume']);
const BATCH_ID_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{7,127}$/;
const ASSET_ID_RE = /^[A-Z0-9][A-Z0-9._-]{0,31}$/;
const CURRENCY_RE = /^[A-Z]{3}$/;
const IDENT_RE = /^[a-z_][a-z0-9_]{0,62}$/;

export const RECEIVER_DEFAULTS = Object.freeze({
  maxTicksPerBatch: 1_000,
  maxFutureSkewMs: 120_000, // clocks drift; >2 min in the future = poison/clock bug
  maxAgeMs: 15 * 60_000, // stale ticks would rewrite history; null disables (backfill)
  maxPrice: 1e9,
  maxErrors: 50,
  chunkRows: 500, // 500 rows x 4 params = 2,000 params, far under Postgres' 65,535
});

function isPlainObject(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

function checkExactKeys(obj, allowed, path, errors) {
  for (const key of Object.keys(obj)) {
    // Also catches __proto__/constructor pollution attempts: they are extras.
    if (!allowed.has(key)) errors.push({ path: `${path}.${key}`, code: 'unexpected_key', message: `unexpected key "${key}"` });
  }
}

function checkTs(ts, path, now, { maxFutureSkewMs, maxAgeMs }, errors) {
  if (typeof ts !== 'number' || !Number.isInteger(ts) || ts <= 0) {
    errors.push({ path, code: 'invalid_ts', message: 'ts must be a positive integer (epoch ms)' });
    return false;
  }
  if (ts > now + maxFutureSkewMs) {
    errors.push({ path, code: 'future_ts', message: `ts is more than ${maxFutureSkewMs}ms in the future` });
    return false;
  }
  if (maxAgeMs !== null && ts < now - maxAgeMs) {
    errors.push({ path, code: 'stale_ts', message: `ts is older than maxAgeMs (${maxAgeMs}ms)` });
    return false;
  }
  return true;
}

/**
 * Strictly validate a batch. Never throws on bad input; returns
 * { ok: true, batch } with a normalized copy (ticks sorted, exact-duplicate
 * ticks collapsed) or { ok: false, errors: [{path, code, message}] }.
 *
 * config: { allowedSources: string[] (required, non-empty),
 *           allowedOrigins?: string[], origin?: string (request Origin header),
 *           now?: number, ...RECEIVER_DEFAULTS overrides }
 */
export function validateBatch(input, config = {}) {
  const cfg = { ...RECEIVER_DEFAULTS, ...config };
  const now = cfg.now ?? Date.now();
  const errors = [];
  const fail = () => ({ ok: false, errors: errors.slice(0, cfg.maxErrors) });

  if (!Array.isArray(cfg.allowedSources) || cfg.allowedSources.length === 0) {
    // Fail closed: no allowlist configured = nothing is trusted.
    return { ok: false, errors: [{ path: 'config.allowedSources', code: 'not_configured', message: 'allowedSources must be a non-empty array' }] };
  }
  if (Array.isArray(cfg.allowedOrigins) && cfg.allowedOrigins.length > 0) {
    if (typeof cfg.origin !== 'string' || !cfg.allowedOrigins.includes(cfg.origin)) {
      errors.push({ path: 'origin', code: 'unknown_origin', message: 'request origin is not allowlisted' });
    }
  }
  if (!isPlainObject(input)) {
    errors.push({ path: '$', code: 'not_object', message: 'batch must be an object' });
    return fail();
  }
  checkExactKeys(input, BATCH_KEYS, '$', errors);

  if (typeof input.batchId !== 'string' || !BATCH_ID_RE.test(input.batchId)) {
    errors.push({ path: '$.batchId', code: 'invalid_batch_id', message: 'batchId must be 8-128 chars of [A-Za-z0-9._-]' });
  }
  if (typeof input.source !== 'string' || !cfg.allowedSources.includes(input.source)) {
    errors.push({ path: '$.source', code: 'unknown_source', message: 'source is not allowlisted' });
  }
  checkTs(input.sentAt, '$.sentAt', now, cfg, errors);

  if (!Array.isArray(input.ticks) || input.ticks.length === 0) {
    errors.push({ path: '$.ticks', code: 'invalid_ticks', message: 'ticks must be a non-empty array' });
    return fail();
  }
  if (input.ticks.length > cfg.maxTicksPerBatch) {
    errors.push({ path: '$.ticks', code: 'too_many_ticks', message: `ticks exceeds maxTicksPerBatch (${cfg.maxTicksPerBatch})` });
    return fail();
  }

  const seen = new Map(); // "assetId|ts" -> price, for duplicate detection
  const ticks = [];
  input.ticks.forEach((tick, i) => {
    const path = `$.ticks[${i}]`;
    if (errors.length >= cfg.maxErrors) return;
    if (!isPlainObject(tick)) {
      errors.push({ path, code: 'not_object', message: 'tick must be an object' });
      return;
    }
    checkExactKeys(tick, TICK_KEYS, path, errors);
    let valid = true;
    if (typeof tick.assetId !== 'string' || !ASSET_ID_RE.test(tick.assetId)) {
      errors.push({ path: `${path}.assetId`, code: 'invalid_asset_id', message: 'assetId must match [A-Z0-9][A-Z0-9._-]{0,31}' });
      valid = false;
    }
    if (!checkTs(tick.ts, `${path}.ts`, now, cfg, errors)) valid = false;
    // Strings like "12.3", NaN, Infinity, 0 and negatives are all poison here:
    // prices must arrive as real JSON numbers in a sane range.
    if (typeof tick.price !== 'number' || !Number.isFinite(tick.price) || tick.price <= 0 || tick.price > cfg.maxPrice) {
      errors.push({ path: `${path}.price`, code: 'invalid_price', message: `price must be a finite number in (0, ${cfg.maxPrice}]` });
      valid = false;
    }
    if (tick.currency !== undefined && (typeof tick.currency !== 'string' || !CURRENCY_RE.test(tick.currency))) {
      errors.push({ path: `${path}.currency`, code: 'invalid_currency', message: 'currency must be a 3-letter uppercase code' });
      valid = false;
    }
    if (tick.volume !== undefined && (typeof tick.volume !== 'number' || !Number.isFinite(tick.volume) || tick.volume < 0)) {
      errors.push({ path: `${path}.volume`, code: 'invalid_volume', message: 'volume must be a finite number >= 0' });
      valid = false;
    }
    if (!valid) return;

    const dupKey = `${tick.assetId}|${tick.ts}`;
    if (seen.has(dupKey)) {
      if (seen.get(dupKey) !== tick.price) {
        // Same series+instant, two prices: ambiguous/poisoned — reject batch.
        errors.push({ path, code: 'conflicting_duplicate', message: `conflicting prices for ${tick.assetId} @ ${tick.ts}` });
      }
      return; // exact duplicate: collapse silently
    }
    seen.set(dupKey, tick.price);
    ticks.push({
      assetId: tick.assetId,
      ts: tick.ts,
      price: tick.price,
      ...(tick.currency !== undefined ? { currency: tick.currency } : {}),
      ...(tick.volume !== undefined ? { volume: tick.volume } : {}),
    });
  });

  if (errors.length > 0) return fail();
  ticks.sort((a, b) => a.assetId.localeCompare(b.assetId) || a.ts - b.ts);
  return {
    ok: true,
    batch: { batchId: input.batchId, source: input.source, sentAt: input.sentAt, ticks },
  };
}

/** Canonical JSON (stable key order) — the fingerprint input. */
export function canonicalBatchJson(batch) {
  const ticks = [...batch.ticks]
    .sort((a, b) => a.assetId.localeCompare(b.assetId) || a.ts - b.ts)
    .map((t) => [t.assetId, t.ts, t.price, t.currency ?? null, t.volume ?? null]);
  return JSON.stringify([batch.source, batch.batchId, ticks]);
}

/**
 * Content fingerprint (cyrb53, hex). Detects "same batchId, different
 * content" replays; it is an integrity check, not a security hash.
 */
export function batchFingerprint(batch) {
  const str = canonicalBatchJson(batch);
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < str.length; i += 1) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0');
}

export function idempotencyKey(batch) {
  return `${batch.source}:${batch.batchId}`;
}

/**
 * In-memory idempotency store (tests / single isolate only — production must
 * use the DB table from buildIdempotencySql, since Workers isolates do not
 * share memory). Entries expire after ttlMs (default 24h: far beyond the
 * 1-batch/minute retry window, small enough to bound memory).
 */
export class MemoryIdempotencyStore {
  constructor({ ttlMs = 24 * 60 * 60_000, now = () => Date.now() } = {}) {
    this.ttlMs = ttlMs;
    this.now = now;
    this.map = new Map();
  }

  /** Returns 'new' | 'duplicate' (same content) | 'conflict' (same id, other content). */
  claim(key, fingerprint) {
    const t = this.now();
    for (const [k, v] of this.map) if (v.expiresAt <= t) this.map.delete(k);
    const existing = this.map.get(key);
    if (existing) return existing.fingerprint === fingerprint ? 'duplicate' : 'conflict';
    this.map.set(key, { fingerprint, expiresAt: t + this.ttlMs });
    return 'new';
  }
}

function assertIdent(name, label) {
  if (typeof name !== 'string' || !IDENT_RE.test(name)) {
    throw new TypeError(`${label} must be a plain SQL identifier (a-z, 0-9, _), got: ${String(name)}`);
  }
  return name;
}

/**
 * Claim statement for the durable idempotency table. Run FIRST, in the same
 * transaction as the upserts: one returned row = new batch, proceed;
 * zero rows = replay — then SELECT the stored fingerprint to distinguish
 * harmless duplicate from conflicting reuse of the batchId.
 * Assumes: ingest_batches(idempotency_key PK, source, batch_id, fingerprint, received_at).
 */
export function buildIdempotencySql(batch, { table = 'ingest_batches', receivedAt = Date.now() } = {}) {
  const t = assertIdent(table, 'table');
  return {
    sql:
      `INSERT INTO "${t}" ("idempotency_key", "source", "batch_id", "fingerprint", "received_at") ` +
      'VALUES ($1, $2, $3, $4, $5) ON CONFLICT ("idempotency_key") DO NOTHING RETURNING "idempotency_key"',
    params: [idempotencyKey(batch), batch.source, batch.batchId, batchFingerprint(batch), new Date(receivedAt).toISOString()],
  };
}

/**
 * Batched parameterized upsert statements for a validated batch.
 * One statement per chunkRows ticks; every value is a bound parameter —
 * nothing from the payload is ever interpolated into SQL text.
 * The `WHERE ... IS DISTINCT FROM` guard makes replays true no-ops
 * (no useless row updates / WAL / dead tuples).
 * Assumes unique key (asset_id, source, ts) on the target table.
 * tsFormat: 'iso' for timestamptz columns, 'epochMs' for bigint columns.
 */
export function buildUpsertSql(batch, {
  table = 'price_ticks_1m',
  chunkRows = RECEIVER_DEFAULTS.chunkRows,
  tsFormat = 'iso',
} = {}) {
  const t = assertIdent(table, 'table');
  if (!Number.isInteger(chunkRows) || chunkRows < 1 || chunkRows > 10_000) {
    throw new RangeError('chunkRows must be an integer in [1, 10000]');
  }
  if (tsFormat !== 'iso' && tsFormat !== 'epochMs') throw new RangeError("tsFormat must be 'iso' or 'epochMs'");

  // Optional fields are persisted iff the batch carries them (column must
  // then exist); they are never silently dropped.
  const withCurrency = batch.ticks.some((tick) => tick.currency !== undefined);
  const withVolume = batch.ticks.some((tick) => tick.volume !== undefined);
  const columns = ['asset_id', 'source', 'ts', 'price',
    ...(withCurrency ? ['currency'] : []), ...(withVolume ? ['volume'] : [])];
  const updateCols = ['price', ...(withCurrency ? ['currency'] : []), ...(withVolume ? ['volume'] : [])];

  const statements = [];
  for (let start = 0; start < batch.ticks.length; start += chunkRows) {
    const chunk = batch.ticks.slice(start, start + chunkRows);
    const params = [];
    const tuples = chunk.map((tick) => {
      const base = params.length;
      params.push(tick.assetId, batch.source, tsFormat === 'iso' ? new Date(tick.ts).toISOString() : tick.ts, tick.price);
      if (withCurrency) params.push(tick.currency ?? null);
      if (withVolume) params.push(tick.volume ?? null);
      return `(${columns.map((_, i) => `$${base + i + 1}`).join(', ')})`;
    });
    statements.push({
      sql:
        `INSERT INTO "${t}" (${columns.map((c) => `"${c}"`).join(', ')}) VALUES ${tuples.join(', ')} ` +
        'ON CONFLICT ("asset_id", "source", "ts") DO UPDATE SET ' +
        updateCols.map((c) => `"${c}" = EXCLUDED."${c}"`).join(', ') +
        ` WHERE "${t}"."price" IS DISTINCT FROM EXCLUDED."price"`,
      params,
      rowCount: chunk.length,
    });
  }
  return statements;
}

/**
 * Full receive pipeline (minus DB execution):
 * validate -> claim idempotency -> build statements.
 * Returns one of:
 *   { status: 'rejected', errors }
 *   { status: 'duplicate', idempotencyKey, fingerprint }   // safe to ACK 200
 *   { status: 'conflict',  idempotencyKey, fingerprint }   // ACK 409, alert
 *   { status: 'accepted',  idempotencyKey, fingerprint, batch, statements,
 *     idempotencyStatement }
 * If no store is passed, every valid batch is 'accepted' and the caller must
 * rely on buildIdempotencySql's claim row inside its transaction.
 */
export function receiveBatch(input, config = {}, { store = null, table, chunkRows, tsFormat } = {}) {
  const result = validateBatch(input, config);
  if (!result.ok) return { status: 'rejected', errors: result.errors };
  const { batch } = result;
  const key = idempotencyKey(batch);
  const fingerprint = batchFingerprint(batch);

  if (store) {
    const claim = store.claim(key, fingerprint);
    if (claim === 'duplicate') return { status: 'duplicate', idempotencyKey: key, fingerprint };
    if (claim === 'conflict') return { status: 'conflict', idempotencyKey: key, fingerprint };
  }

  return {
    status: 'accepted',
    idempotencyKey: key,
    fingerprint,
    batch,
    idempotencyStatement: buildIdempotencySql(batch, { receivedAt: config.now ?? Date.now() }),
    statements: buildUpsertSql(batch, { table, chunkRows, tsFormat }),
  };
}
