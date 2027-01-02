// db.js - Postgres storage for price history (optional: no-op without DATABASE_URL)
//
// Touch cadence (db-cadence.js): periodic reads are served from aligned
// in-memory snapshots and periodic writes are batched, so background work
// touches the database in one window every 15 minutes instead of every
// 60 s / 5 min. User-driven operations (creating an alert, admin actions,
// history/chart cache misses) still touch it immediately. Local mutations
// update or invalidate their snapshot at once, so nothing a user just did
// is hidden by a cache. DB_CADENCE_WINDOW_MIN=1 is the rollback lever.
import { makeSql, createPool } from "./pg-sql-tag.js";
import { pruneGatewayFlushClaims } from "./gateway/backend/flush-prune.js";
import crypto from "node:crypto";
import { CadenceCache, KeyedCadenceCache, WindowFlusher, TouchTracker, aggregateTicks, mergeQueuedTicks, applyQueuedDaily, cuModel, windowMsFromEnv, egressSaverFromEnv, clampIntRange } from "./db-cadence.js";
import { publicSrc } from "./data-quality.js";
import { runRetention, ensurePrivacyTable } from "./privacy-rights.js";
import { hashApiKey, hashStatusToken, keyPrefix } from "./api-key-hash.js";

const URL = process.env.DATABASE_URL || "";
const rawSql = URL ? makeSql(createPool(URL)) : null;
export const dbEnabled = !!rawSql;
export const DB_WINDOW_MS = windowMsFromEnv();
export const EGRESS_SAVER = egressSaverFromEnv();

// Every SQL call through this wrapper is counted for /api/health. (A nested
// sql`` fragment built as a parameter also counts; that only happens on
// rare admin paths and slightly overstates touches there.)
const touchTracker = new TouchTracker();
function sqlFn(...args) { touchTracker.record(); return rawSql(...args); }
if (rawSql) {
  for (const k of Object.keys(rawSql)) {
    const v = rawSql[k];
    sqlFn[k] = typeof v === "function" ? (...a) => { touchTracker.record(); return v.apply(rawSql, a); } : v;
  }
}
const sql = rawSql ? sqlFn : null;
export { sql };

// ---- batched writes: ticks (+daily OHLC), page hits, API hits ----
// Both hit queues are hard-bounded by distinct keys: hitQueue keys carry
// caller-controlled path/ref, apiHitQueue keys are per client per day, and
// neither may grow with a distinct-key flood or a long database outage.
// An in-flight flush batch reserves its slots (hit/apiFlushInflight), so
// admission during a flush cannot fill the space the batch needs if the
// flush fails and re-merges — re-merge therefore always fits and earlier
// counts are preserved. Existing keys always aggregate and are never
// evicted; only a NEW key at cap is refused, and every refused unit is
// counted (droppedHits / droppedApiUsage in dbHealth), never silent.
const MAX_QUEUED_TICKS = 20000;
export const MAX_QUEUED_HIT_KEYS = 10000;
export const MAX_QUEUED_API_HIT_KEYS = 20000; // aligns clients.js MAX_CACHED_KEYS
const API_OVERFLOW_FLUSH_COOLDOWN_MS = 60000;
const tickQueue = []; // {symbol, price, src, ts}
const hitQueue = new Map(); // key -> {day,path,ref,country,device,lang,hits,queuedAt}
const apiHitQueue = new Map(); // key -> {day,clientId,hits,credits,bytes,queuedAt}
let droppedTicks = 0, droppedHits = 0;
const droppedApiUsage = { hits: 0, credits: 0, bytes: 0 };
let hitFlushInflight = 0, apiFlushInflight = 0;
let apiOverflowFlush = null, lastApiOverflowFailAt = 0;
const flusher = new WindowFlusher({ windowMs: DB_WINDOW_MS });
flusher.register("ticks", { size: () => tickQueue.length, oldestAt: () => tickQueue[0]?.ts || 0, flush: flushTicks });
flusher.register("pageHits", { size: () => hitQueue.size, oldestAt: () => hitQueue.values().next().value?.queuedAt || 0, flush: flushHits });
flusher.register("apiHits", { size: () => apiHitQueue.size, oldestAt: () => apiHitQueue.values().next().value?.queuedAt || 0, flush: flushApiHits });

export async function flushDbBatches(reason = "manual") {
  if (!sql) return 0;
  return flusher.flushNow(reason);
}

// API usage still queued in memory; requireKey adds these to the persisted
// totals when it re-bases its in-memory counters, so batching can never
// undercount a client's usage (weighted credits or response bytes).
export function pendingApiUsage(clientId, sinceDay = "") {
  const id = Number(clientId);
  const out = { hits: 0, credits: 0, bytes: 0 };
  for (const r of apiHitQueue.values()) if (r.clientId === id && r.day >= sinceDay) { out.hits += r.hits; out.credits += r.credits; out.bytes += r.bytes; }
  return out;
}
// Returns false only for a NEW key refused at cap; an existing key always
// aggregates, so an admitted client's counting is never broken by the cap.
function queueApiUsage(clientId, { hits = 0, credits = 0, bytes = 0 }) {
  const day = new Date().toISOString().slice(0, 10);
  const key = `${day}|${clientId}`;
  const cur = apiHitQueue.get(key);
  if (cur) { cur.hits += hits; cur.credits += credits; cur.bytes += bytes; }
  else if (apiHitQueue.size + apiFlushInflight >= MAX_QUEUED_API_HIT_KEYS) return false;
  else apiHitQueue.set(key, { day, clientId, hits, credits, bytes, queuedAt: Date.now() });
  flusher.poke();
  return true;
}
// A new client at cap is billing-relevant, so before dropping anything we
// try one coalesced emergency flush: with a healthy database it drains
// the queue and the usage is admitted with zero loss. Concurrent overflow
// callers share that single attempt, and after a failed attempt a
// cooldown stops a distinct-client flood from turning into a flush-retry
// storm against a down database. Only usage still refused after that is
// dropped, counted unit-for-unit in droppedApiUsage.
async function queueApiUsageOrDrop(clientId, usage) {
  if (queueApiUsage(clientId, usage)) return;
  if (apiOverflowFlush) {
    await apiOverflowFlush.catch(() => {});
    if (queueApiUsage(clientId, usage)) return;
  } else if (Date.now() - lastApiOverflowFailAt >= API_OVERFLOW_FLUSH_COOLDOWN_MS) {
    apiOverflowFlush = (async () => { await flushDbBatches("api-queue-full").catch(() => {}); })();
    try { await apiOverflowFlush; } finally { apiOverflowFlush = null; }
    if (queueApiUsage(clientId, usage)) return;
    lastApiOverflowFailAt = Date.now();
  }
  droppedApiUsage.hits += usage.hits || 0;
  droppedApiUsage.credits += usage.credits || 0;
  droppedApiUsage.bytes += usage.bytes || 0;
}

async function flushTicks() {
  const batch = tickQueue.splice(0, tickQueue.length);
  if (!batch.length) return 0;
  const daily = aggregateTicks(batch);
  try {
    // One statement: raw ticks and their daily-OHLC fold land atomically,
    // so a retry after a failure can never double-insert the ticks.
    await sql`WITH t AS (
        INSERT INTO price_ticks (symbol, ts, price, src)
        SELECT sym, ts, price, src FROM unnest(
          ${batch.map((x) => x.symbol)}::text[], ${batch.map((x) => new Date(x.ts).toISOString())}::timestamptz[],
          ${batch.map((x) => x.price)}::float8[], ${batch.map((x) => x.src || "")}::text[]
        ) AS u(sym, ts, price, src) RETURNING 1)
      INSERT INTO price_daily (symbol, day, open, high, low, close, n, src)
      SELECT sym, day, o, h, l, c, n, src FROM unnest(
        ${daily.map((x) => x.symbol)}::text[], ${daily.map((x) => x.day)}::date[],
        ${daily.map((x) => x.open)}::float8[], ${daily.map((x) => x.high)}::float8[],
        ${daily.map((x) => x.low)}::float8[], ${daily.map((x) => x.close)}::float8[],
        ${daily.map((x) => x.n)}::int[], ${daily.map((x) => x.src || "")}::text[]
      ) AS u(sym, day, o, h, l, c, n, src)
      ON CONFLICT (symbol, day) DO UPDATE SET
        high = GREATEST(price_daily.high, EXCLUDED.high),
        low = LEAST(price_daily.low, EXCLUDED.low),
        close = EXCLUDED.close, n = price_daily.n + EXCLUDED.n, src = EXCLUDED.src`;
    return batch.length;
  } catch (e) {
    tickQueue.unshift(...batch);
    if (tickQueue.length > MAX_QUEUED_TICKS) {
      droppedTicks += tickQueue.length - MAX_QUEUED_TICKS;
      tickQueue.splice(0, tickQueue.length - MAX_QUEUED_TICKS);
    }
    throw e;
  }
}

async function flushHits() {
  const batch = [...hitQueue.values()];
  if (!batch.length) return 0;
  hitQueue.clear();
  hitFlushInflight = batch.length; // reserve slots for a failure re-merge
  try {
    await sql`INSERT INTO page_hits (day, path, ref, country, device, lang, hits)
      SELECT day, path, ref, country, device, lang, hits FROM unnest(
        ${batch.map((x) => x.day)}::date[], ${batch.map((x) => x.path)}::text[],
        ${batch.map((x) => x.ref)}::text[], ${batch.map((x) => x.country)}::text[],
        ${batch.map((x) => x.device)}::text[], ${batch.map((x) => x.lang)}::text[],
        ${batch.map((x) => x.hits)}::int[]
      ) AS u(day, path, ref, country, device, lang, hits)
      ON CONFLICT (day, path, ref, country, device, lang)
      DO UPDATE SET hits = page_hits.hits + EXCLUDED.hits`;
    return batch.reduce((sum, x) => sum + x.hits, 0);
  } catch (e) {
    for (const r of batch) mergeHit(r);
    throw e;
  } finally {
    hitFlushInflight = 0;
  }
}
function mergeHit(r) {
  const key = [r.day, r.path, r.ref, r.country, r.device, r.lang].join("\u0000");
  const cur = hitQueue.get(key);
  if (cur) cur.hits += r.hits;
  // The inflight reservation guarantees room; this cap is the backstop so
  // re-merge can never push the queue past MAX_QUEUED_HIT_KEYS.
  else if (hitQueue.size >= MAX_QUEUED_HIT_KEYS) droppedHits += r.hits;
  else hitQueue.set(key, r);
}

async function flushApiHits() {
  const batch = [...apiHitQueue.values()];
  if (!batch.length) return 0;
  apiHitQueue.clear();
  apiFlushInflight = batch.length; // reserve slots for a failure re-merge
  try {
    await sql`INSERT INTO api_hits (day, client_id, hits, credits, bytes)
      SELECT day, client_id, hits, credits, bytes FROM unnest(
        ${batch.map((x) => x.day)}::date[], ${batch.map((x) => x.clientId)}::int[],
        ${batch.map((x) => x.hits)}::int[], ${batch.map((x) => x.credits)}::bigint[],
        ${batch.map((x) => x.bytes)}::bigint[]
      ) AS u(day, client_id, hits, credits, bytes)
      ON CONFLICT (day, client_id) DO UPDATE SET hits = api_hits.hits + EXCLUDED.hits,
        credits = api_hits.credits + EXCLUDED.credits, bytes = api_hits.bytes + EXCLUDED.bytes`;
    return batch.reduce((sum, x) => sum + x.hits, 0);
  } catch (e) {
    for (const r of batch) {
      const key = `${r.day}|${r.clientId}`;
      const cur = apiHitQueue.get(key);
      if (cur) { cur.hits += r.hits; cur.credits += r.credits; cur.bytes += r.bytes; }
      // Inflight reservation guarantees room; cap is the backstop, and any
      // unit it ever refuses is counted, not silently lost.
      else if (apiHitQueue.size >= MAX_QUEUED_API_HIT_KEYS) {
        droppedApiUsage.hits += r.hits; droppedApiUsage.credits += r.credits; droppedApiUsage.bytes += r.bytes;
      } else apiHitQueue.set(key, r);
    }
    throw e;
  } finally {
    apiFlushInflight = 0;
  }
}

const TICK_MIN_GAP_MS = 5 * 60 * 1000; // at most one raw tick per symbol per 5 min
const lastTick = new Map();

export async function initDb() {
  if (!sql) return false;
  await sql`CREATE TABLE IF NOT EXISTS price_ticks (
    symbol TEXT NOT NULL, ts TIMESTAMPTZ NOT NULL DEFAULT now(),
    price DOUBLE PRECISION NOT NULL, src TEXT)`;
  await sql`CREATE INDEX IF NOT EXISTS price_ticks_sym_ts ON price_ticks (symbol, ts DESC)`;
  await sql`CREATE TABLE IF NOT EXISTS price_daily (
    symbol TEXT NOT NULL, day DATE NOT NULL,
    open DOUBLE PRECISION, high DOUBLE PRECISION, low DOUBLE PRECISION, close DOUBLE PRECISION,
    n INT NOT NULL DEFAULT 1, src TEXT, PRIMARY KEY (symbol, day))`;
  await sql`CREATE TABLE IF NOT EXISTS contact_messages (id SERIAL PRIMARY KEY, ts TIMESTAMPTZ NOT NULL DEFAULT now(), name TEXT, email TEXT, message TEXT, ip TEXT)`;
  await sql`CREATE TABLE IF NOT EXISTS api_keys (key TEXT PRIMARY KEY, email TEXT NOT NULL, purpose TEXT, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), disabled BOOLEAN NOT NULL DEFAULT false)`;
  await sql`CREATE TABLE IF NOT EXISTS alerts (id SERIAL PRIMARY KEY, email TEXT NOT NULL, sym TEXT NOT NULL, dir TEXT NOT NULL, target DOUBLE PRECISION NOT NULL, label TEXT, lang TEXT, token TEXT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), fired_at TIMESTAMPTZ)`;
  await sql`CREATE TABLE IF NOT EXISTS push_tokens (token TEXT PRIMARY KEY, platform TEXT, lang TEXT, cc TEXT, updated_at TIMESTAMPTZ NOT NULL DEFAULT now())`;
  await sql`CREATE TABLE IF NOT EXISTS push_subscriptions (endpoint TEXT PRIMARY KEY, p256dh TEXT NOT NULL, auth TEXT NOT NULL, lang TEXT, cc TEXT, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now())`;
  await sql`CREATE TABLE IF NOT EXISTS push_alerts (id SERIAL PRIMARY KEY, endpoint TEXT NOT NULL, sub_hash TEXT NOT NULL, sym TEXT NOT NULL, dir TEXT NOT NULL, target DOUBLE PRECISION NOT NULL, label TEXT, currency TEXT, lang TEXT, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), last_fired_at TIMESTAMPTZ, active BOOLEAN NOT NULL DEFAULT true)`;
  await sql`CREATE INDEX IF NOT EXISTS push_alerts_active ON push_alerts (sym) WHERE active`;
  await sql`CREATE INDEX IF NOT EXISTS push_alerts_sub ON push_alerts (sub_hash) WHERE active`;
  // Post-948 audit: lookup columns with no index (seq scan per call as
  // tables grow) — pushAlertSyms/deletePushSubscription key on
  // endpoint, confirm/cancel email alerts key on token, token rotation
  // rewrites native_alerts by raw token, API-client dedupe/billing
  // key on canonical_email/email/subscription_id, invoices and
  // webhook alerts list by client_id.
  await sql`CREATE INDEX IF NOT EXISTS push_alerts_endpoint ON push_alerts (endpoint)`;
  await sql`CREATE INDEX IF NOT EXISTS alerts_token ON alerts (token) WHERE fired_at IS NULL`;
  // Personal price alerts bound to a native app token (native-price-alerts.js
  // holds the same DDL as one string for its unit test; executed here as
  // separate statements because the sql tag does not run multi-statements).
  // CASCADE from push_tokens: pruning a dead token deletes its alerts.
  await sql`CREATE TABLE IF NOT EXISTS native_alerts (id BIGSERIAL PRIMARY KEY, token TEXT NOT NULL REFERENCES push_tokens(token) ON DELETE CASCADE, token_hash TEXT NOT NULL, sym TEXT NOT NULL, dir TEXT NOT NULL CHECK (dir IN ('above','below')), target DOUBLE PRECISION NOT NULL CHECK (target > 0), label TEXT NOT NULL DEFAULT '', currency TEXT NOT NULL DEFAULT '', lang TEXT NOT NULL DEFAULT 'en', cc TEXT NOT NULL DEFAULT '', fired_at TIMESTAMPTZ, created_at TIMESTAMPTZ NOT NULL DEFAULT now())`;
  await sql`CREATE INDEX IF NOT EXISTS native_alerts_token_hash_idx ON native_alerts (token_hash)`;
  await sql`CREATE INDEX IF NOT EXISTS native_alerts_token_idx ON native_alerts (token)`;
  await sql`CREATE INDEX IF NOT EXISTS native_alerts_active_idx ON native_alerts (sym) WHERE fired_at IS NULL`;
  await sql`CREATE TABLE IF NOT EXISTS tg_alerts (id SERIAL PRIMARY KEY, chat_id BIGINT NOT NULL, sym TEXT NOT NULL, dir TEXT NOT NULL, target DOUBLE PRECISION NOT NULL, label TEXT, lang TEXT, cc TEXT, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), last_fired_at TIMESTAMPTZ, active BOOLEAN NOT NULL DEFAULT true)`;
  await sql`CREATE INDEX IF NOT EXISTS tg_alerts_active ON tg_alerts (sym) WHERE active`;
  await sql`CREATE INDEX IF NOT EXISTS tg_alerts_chat ON tg_alerts (chat_id) WHERE active`;
  // Local-price alerts (/localalert): change subscriptions are recurring
  // (last_value/last_cur are the dedupe baseline, advanced only after a
  // successful send); threshold rows keep the twins' one-shot semantics.
  await sql`CREATE TABLE IF NOT EXISTS tg_local_alerts (id SERIAL PRIMARY KEY, chat_id BIGINT NOT NULL, cc TEXT NOT NULL, series TEXT NOT NULL, grams DOUBLE PRECISION, mode TEXT NOT NULL, dir TEXT, target DOUBLE PRECISION, lang TEXT, last_value DOUBLE PRECISION, last_cur TEXT, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), last_fired_at TIMESTAMPTZ, active BOOLEAN NOT NULL DEFAULT true)`;
  await sql`CREATE INDEX IF NOT EXISTS tg_local_alerts_chat ON tg_local_alerts (chat_id) WHERE active`;
  // Daily digest (v2): opt-in flag + last-sent day on the subscription, and a
  // stored sub_hash so management endpoints can address a subscription without
  // the raw endpoint (same hash the alerts rows already carry).
  await sql`ALTER TABLE push_subscriptions ADD COLUMN IF NOT EXISTS digest BOOLEAN NOT NULL DEFAULT false`;
  await sql`ALTER TABLE push_subscriptions ADD COLUMN IF NOT EXISTS last_digest_date DATE`;
  await sql`ALTER TABLE push_subscriptions ADD COLUMN IF NOT EXISTS sub_hash TEXT`;
  // Notification settings (2026-12-25): the device's explicit choice —
  // master on/off, types (alerts/daily/news), quiet hours + tz offset and
  // favorite symbols — as one JSONB contract (notification-prefs.js).
  // NULL means "never chose": senders must treat a legacy native token as
  // OFF (it was registered by an auto-prompt) and a legacy web
  // subscription as alerts-only (it exists via an explicit alert action).
  await sql`ALTER TABLE push_tokens ADD COLUMN IF NOT EXISTS prefs JSONB`;
  // Phase 5 iOS fix: 'fcm' tokens are FCM registration tokens (the only
  // kind FCM HTTP v1 accepts); 'apns' rows are raw APNs device tokens
  // from the old Capacitor iOS path and must never enter the FCM sender
  // (push-token-kind.js). NULL = legacy row, classified by platform.
  await sql`ALTER TABLE push_tokens ADD COLUMN IF NOT EXISTS token_kind TEXT`;
  await sql`UPDATE push_tokens SET token_kind = CASE WHEN platform = 'ios' THEN 'apns' ELSE 'fcm' END WHERE token_kind IS NULL`;
  await sql`ALTER TABLE push_subscriptions ADD COLUMN IF NOT EXISTS prefs JSONB`;
  // Crossing latch: first observed threshold crossing, stamped when
  // delivery defers (quiet hours / prefs off / send backoff) so a
  // price that crosses back before delivery cannot lose the alert.
  await sql`ALTER TABLE native_alerts ADD COLUMN IF NOT EXISTS crossed_at TIMESTAMPTZ`;
  await sql`ALTER TABLE push_alerts ADD COLUMN IF NOT EXISTS crossed_at TIMESTAMPTZ`;
  // Post-950: email + Telegram twins get the same latch (they alone
  // re-derived the crossing each pass, so a recross during a mail/bot
  // outage or attempt-cap death lost the alert forever), and native
  // digest dedupe moves to the DB (was an in-memory Set: duplicate
  // digest after every restart, unbounded growth, no send backoff).
  await sql`ALTER TABLE alerts ADD COLUMN IF NOT EXISTS crossed_at TIMESTAMPTZ`;
  await sql`ALTER TABLE tg_alerts ADD COLUMN IF NOT EXISTS crossed_at TIMESTAMPTZ`;
  await sql`ALTER TABLE push_tokens ADD COLUMN IF NOT EXISTS last_digest_date DATE`;
  await sql`CREATE INDEX IF NOT EXISTS push_subscriptions_sub ON push_subscriptions (sub_hash)`;
  const unhashed = await sql`SELECT endpoint FROM push_subscriptions WHERE sub_hash IS NULL`;
  for (const r of unhashed) await sql`UPDATE push_subscriptions SET sub_hash = ${crypto.createHash("sha256").update(String(r.endpoint)).digest("hex")} WHERE endpoint = ${r.endpoint}`;
  await sql`CREATE TABLE IF NOT EXISTS page_hits (day DATE NOT NULL, path TEXT NOT NULL, ref TEXT NOT NULL DEFAULT '', country TEXT NOT NULL DEFAULT '', device TEXT NOT NULL DEFAULT '', lang TEXT NOT NULL DEFAULT '', hits INT NOT NULL DEFAULT 0, PRIMARY KEY (day, path, ref, country, device, lang))`;
  await sql`CREATE TABLE IF NOT EXISTS api_hits (day DATE NOT NULL, client_id INT NOT NULL, hits INT NOT NULL DEFAULT 0, PRIMARY KEY (day, client_id))`;
  // Credit ladder (2026-12-10): credits = weighted usage (plans.js
  // CREDIT_COSTS), bytes = response bytes actually sent (post-gzip) for the
  // fair-use bandwidth cap. Legacy rows counted 1 hit = 1 request, so seed
  // credits from hits once; after that credits >= hits on every row.
  await sql`ALTER TABLE api_hits ADD COLUMN IF NOT EXISTS credits BIGINT NOT NULL DEFAULT 0`;
  await sql`ALTER TABLE api_hits ADD COLUMN IF NOT EXISTS bytes BIGINT NOT NULL DEFAULT 0`;
  await sql`UPDATE api_hits SET credits = hits WHERE credits = 0 AND hits > 0`;
  // Monthly rollup for page_hits retention (see pruneTicks): daily rows
  // older than the retention window are folded here, then deleted.
  await sql`CREATE TABLE IF NOT EXISTS page_hits_monthly (month DATE NOT NULL, path TEXT NOT NULL, ref TEXT NOT NULL DEFAULT '', country TEXT NOT NULL DEFAULT '', device TEXT NOT NULL DEFAULT '', lang TEXT NOT NULL DEFAULT '', hits INT NOT NULL DEFAULT 0, PRIMARY KEY (month, path, ref, country, device, lang))`;
  await sql`CREATE INDEX IF NOT EXISTS alerts_active ON alerts (sym) WHERE fired_at IS NULL`;
  await sql`CREATE TABLE IF NOT EXISTS api_clients (
    id SERIAL PRIMARY KEY, email TEXT NOT NULL, purpose TEXT, requested_plan TEXT NOT NULL DEFAULT 'free', requested_scopes TEXT[] NOT NULL DEFAULT '{}',
    status TEXT NOT NULL DEFAULT 'pending', plan TEXT NOT NULL DEFAULT 'free', scopes TEXT[] NOT NULL DEFAULT '{}', api_key TEXT UNIQUE, status_token TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(), approved_at TIMESTAMPTZ, expires_at TIMESTAMPTZ, provider TEXT, provider_ref TEXT, note TEXT)`;
  await sql`CREATE INDEX IF NOT EXISTS api_clients_status ON api_clients (status)`;
  // Payment-events ledger (clients.js claimEvent): every provider event
  // (capture / refund / chargeback / crypto finished / refunded) is
  // claimed exactly once by UNIQUE(provider, event_ref), so a replayed
  // webhook or the capture-on-return + webhook pair can never extend a
  // plan twice. clients.js keeps the same CREATE IF NOT EXISTS lazily as
  // a belt-and-braces guard for a database initDb has not reached yet.
  // Phase 6 retention/billing: period + auto-renew subscription +
  // dunning + churn-save state on the client row; lifecycle email
  // dedupe ledger; double opt-in subscriptions (newsletter/alerts).
  await sql`ALTER TABLE api_clients ADD COLUMN IF NOT EXISTS billing_period TEXT NOT NULL DEFAULT 'monthly'`;
  await sql`ALTER TABLE api_clients ADD COLUMN IF NOT EXISTS auto_renew BOOLEAN NOT NULL DEFAULT false`;
  await sql`ALTER TABLE api_clients ADD COLUMN IF NOT EXISTS subscription_id TEXT`;
  await sql`ALTER TABLE api_clients ADD COLUMN IF NOT EXISTS dunning_since TIMESTAMPTZ`;
  await sql`ALTER TABLE api_clients ADD COLUMN IF NOT EXISTS save_discount_pct INT NOT NULL DEFAULT 0`;
  // Claim stamp for the churn-save discount (post-962 audit): pct is
  // cleared on consume, so without this the 30% could be re-armed after
  // every renewal forever. One claim per year, like save_paused_at.
  await sql`ALTER TABLE api_clients ADD COLUMN IF NOT EXISTS save_discount_claimed_at TIMESTAMPTZ`;
  await sql`ALTER TABLE api_clients ADD COLUMN IF NOT EXISTS save_paused_at TIMESTAMPTZ`;
  // Phase 7 instant free keys: email verification + issuance provenance.
  await sql`ALTER TABLE api_clients ADD COLUMN IF NOT EXISTS verify_code_hash TEXT`;
  await sql`ALTER TABLE api_clients ADD COLUMN IF NOT EXISTS verify_expires_at TIMESTAMPTZ`;
  await sql`ALTER TABLE api_clients ADD COLUMN IF NOT EXISTS verify_attempts INT NOT NULL DEFAULT 0`;
  await sql`ALTER TABLE api_clients ADD COLUMN IF NOT EXISTS email_verified_at TIMESTAMPTZ`;
  await sql`ALTER TABLE api_clients ADD COLUMN IF NOT EXISTS issued_via TEXT`;
  await sql`ALTER TABLE api_clients ADD COLUMN IF NOT EXISTS key_shown_at TIMESTAMPTZ`;
  await sql`ALTER TABLE api_clients ADD COLUMN IF NOT EXISTS signup_ip_hash TEXT`;
  await sql`ALTER TABLE api_clients ADD COLUMN IF NOT EXISTS canonical_email TEXT`;
  // Phase 10: api_key + status_token hashed at rest (api-key-hash.js).
  // Backward-compatible migration: add hash columns, backfill from any
  // legacy plaintext, then NULL the plaintext. Lookups in clients.js
  // accept hash or legacy plaintext, so old/new code can overlap a deploy.
  // status_token was NOT NULL; new rows store only its hash.
  await sql`ALTER TABLE api_clients ADD COLUMN IF NOT EXISTS api_key_hash TEXT`;
  await sql`ALTER TABLE api_clients ADD COLUMN IF NOT EXISTS api_key_prefix TEXT`;
  await sql`ALTER TABLE api_clients ADD COLUMN IF NOT EXISTS prev_api_key_hash TEXT`;
  await sql`ALTER TABLE api_clients ADD COLUMN IF NOT EXISTS prev_expires_at TIMESTAMPTZ`;
  await sql`ALTER TABLE api_clients ADD COLUMN IF NOT EXISTS key_rotated_at TIMESTAMPTZ`;
  await sql`ALTER TABLE api_clients ADD COLUMN IF NOT EXISTS status_token_hash TEXT`;
  await sql`ALTER TABLE api_clients ALTER COLUMN status_token DROP NOT NULL`;
  await sql`CREATE UNIQUE INDEX IF NOT EXISTS api_clients_key_hash ON api_clients (api_key_hash) WHERE api_key_hash IS NOT NULL`;
  await sql`CREATE INDEX IF NOT EXISTS api_clients_prev_key_hash ON api_clients (prev_api_key_hash) WHERE prev_api_key_hash IS NOT NULL`;
  await sql`CREATE INDEX IF NOT EXISTS api_clients_canonical_email ON api_clients (canonical_email) WHERE canonical_email IS NOT NULL`;
  // One ACTIVE free key per canonical inbox, enforced by the database
  // (post-962 audit): the /api/keys dup check is read-then-insert, so
  // two parallel requests both created pending rows and both verified
  // into two free keys (double quota). The verify UPDATE also carries
  // a NOT EXISTS guard; this partial unique index is the race-proof
  // backstop. If legacy duplicates already exist the index cannot
  // build — log and continue (init must not die) rather than fail boot;
  // the NOT EXISTS guard still stops new duplicates sequentially.
  try {
    await sql`CREATE UNIQUE INDEX IF NOT EXISTS api_clients_one_free_per_inbox ON api_clients (canonical_email) WHERE status = 'approved' AND plan = 'free' AND canonical_email IS NOT NULL`;
  } catch (e) { console.error("one-free-per-inbox index deferred (legacy duplicates?)", e.message || e); }
  await sql`CREATE INDEX IF NOT EXISTS api_clients_email ON api_clients (email)`;
  // Post-956 audit: privacy export/delete and suppression match
  // lower(email) on five tables, and instant-key abuse checks match
  // signup_ip_hash + recency — all sequential scans without these.
  await sql`CREATE INDEX IF NOT EXISTS api_clients_lower_email ON api_clients (lower(email))`;
  await sql`CREATE INDEX IF NOT EXISTS api_clients_signup_ip ON api_clients (signup_ip_hash, created_at DESC) WHERE signup_ip_hash IS NOT NULL`;
  await sql`CREATE INDEX IF NOT EXISTS api_keys_lower_email ON api_keys (lower(email))`;
  await sql`CREATE INDEX IF NOT EXISTS alerts_lower_email ON alerts (lower(email))`;
  await sql`CREATE INDEX IF NOT EXISTS contact_lower_email ON contact_messages (lower(email))`;
  await sql`CREATE INDEX IF NOT EXISTS push_tokens_updated ON push_tokens (updated_at DESC)`;
  await sql`CREATE INDEX IF NOT EXISTS api_clients_subscription ON api_clients (subscription_id) WHERE subscription_id IS NOT NULL`;
  const legacyKeys = await sql`SELECT id, api_key, status_token FROM api_clients WHERE api_key IS NOT NULL OR status_token IS NOT NULL`;
  for (const r of legacyKeys)
    await sql`UPDATE api_clients SET api_key_hash = COALESCE(api_key_hash, ${r.api_key ? hashApiKey(r.api_key) : null}),
      api_key_prefix = COALESCE(api_key_prefix, ${r.api_key ? keyPrefix(r.api_key) : null}),
      status_token_hash = COALESCE(status_token_hash, ${r.status_token ? hashStatusToken(r.status_token) : null}),
      api_key = NULL, status_token = NULL WHERE id = ${r.id}`;
  // Legacy api_keys table: same treatment (key column holds the hash now
  // for new rows; old plaintext rows backfilled + nulled via key_hash).
  await sql`ALTER TABLE api_keys ADD COLUMN IF NOT EXISTS key_hash TEXT`;
  await sql`ALTER TABLE api_keys ALTER COLUMN key DROP NOT NULL`;
  const legacyApiKeys = await sql`SELECT key FROM api_keys WHERE key IS NOT NULL AND key_hash IS NULL`;
  for (const r of legacyApiKeys)
    await sql`UPDATE api_keys SET key_hash = ${hashApiKey(r.key)}, key = NULL WHERE key = ${r.key}`;
  await sql`CREATE TABLE IF NOT EXISTS email_suppressions (email TEXT PRIMARY KEY, reason TEXT NOT NULL, source TEXT NOT NULL DEFAULT 'resend', created_at TIMESTAMPTZ NOT NULL DEFAULT now())`;
  await sql`CREATE TABLE IF NOT EXISTS ad_telemetry_daily (day DATE NOT NULL, event TEXT NOT NULL, slot TEXT NOT NULL, network TEXT NOT NULL DEFAULT '', page TEXT NOT NULL DEFAULT 'home', lang TEXT NOT NULL DEFAULT '', n BIGINT NOT NULL DEFAULT 0, PRIMARY KEY (day, event, slot, network, page, lang))`;
  await sql`CREATE TABLE IF NOT EXISTS retention_events (id SERIAL PRIMARY KEY, client_id INT NOT NULL, kind TEXT NOT NULL, cycle TEXT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), UNIQUE (client_id, kind, cycle))`;
  // Webhook price alerts (Phase 7): subscriber-owned, secret shown once.
  await sql`CREATE TABLE IF NOT EXISTS webhook_alerts (id BIGSERIAL PRIMARY KEY, client_id INT NOT NULL REFERENCES api_clients(id) ON DELETE CASCADE, url TEXT NOT NULL, secret TEXT NOT NULL, sym TEXT NOT NULL, dir TEXT NOT NULL CHECK (dir IN ('above','below')), target DOUBLE PRECISION NOT NULL CHECK (target > 0), repeat BOOLEAN NOT NULL DEFAULT false, active BOOLEAN NOT NULL DEFAULT true, last_fired_at TIMESTAMPTZ, fail_count INT NOT NULL DEFAULT 0, created_at TIMESTAMPTZ NOT NULL DEFAULT now())`;
  await sql`CREATE INDEX IF NOT EXISTS webhook_alerts_active ON webhook_alerts (active, sym)`;
  await sql`CREATE INDEX IF NOT EXISTS webhook_alerts_client ON webhook_alerts (client_id)`;
  await sql`CREATE TABLE IF NOT EXISTS webhook_deliveries (id BIGSERIAL PRIMARY KEY, alert_id BIGINT NOT NULL REFERENCES webhook_alerts(id) ON DELETE CASCADE, delivery_id TEXT NOT NULL UNIQUE, ok BOOLEAN NOT NULL, status INT, attempts INT NOT NULL DEFAULT 1, error TEXT, created_at TIMESTAMPTZ NOT NULL DEFAULT now())`;
  await sql`CREATE INDEX IF NOT EXISTS webhook_deliveries_alert ON webhook_deliveries (alert_id, created_at DESC)`;
  await sql`CREATE INDEX IF NOT EXISTS webhook_deliveries_created ON webhook_deliveries (created_at)`;
  await sql`CREATE TABLE IF NOT EXISTS email_subscriptions (id SERIAL PRIMARY KEY, email TEXT NOT NULL, kind TEXT NOT NULL DEFAULT 'newsletter', lang TEXT NOT NULL DEFAULT 'en', token TEXT NOT NULL UNIQUE, confirmed_at TIMESTAMPTZ, unsubscribed_at TIMESTAMPTZ, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), UNIQUE (email, kind))`;
  await sql`CREATE INDEX IF NOT EXISTS email_subs_lower_email ON email_subscriptions (lower(email))`;
  // Double opt-in for email price alerts: new alerts carry confirmed_at
  // NULL and never fire until the owner clicks the confirmation link.
  // Legacy rows (created before this column) are grandfathered confirmed.
  await sql`ALTER TABLE alerts ADD COLUMN IF NOT EXISTS confirmed_at TIMESTAMPTZ`;
  // One-time grandfathering, marker-guarded: running the UPDATE on
  // every boot would auto-confirm new unconfirmed alerts after a
  // restart, silently defeating double opt-in.
  await sql`CREATE TABLE IF NOT EXISTS schema_markers (name TEXT PRIMARY KEY, done_at TIMESTAMPTZ NOT NULL DEFAULT now())`;
  const grandfathered = await sql`INSERT INTO schema_markers (name) VALUES ('alerts-optin-grandfather') ON CONFLICT (name) DO NOTHING RETURNING name`;
  if (grandfathered.length) await sql`UPDATE alerts SET confirmed_at = created_at WHERE confirmed_at IS NULL`;
  await sql`CREATE TABLE IF NOT EXISTS payment_events (
    id SERIAL PRIMARY KEY, provider TEXT NOT NULL, event_ref TEXT NOT NULL,
    client_id INT, kind TEXT NOT NULL, amount NUMERIC, currency TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(), UNIQUE (provider, event_ref))`;
  // Refund denominator (latest capture per client) + privacy unlink both
  // filter by client_id — sequential scan without this (post-962 audit).
  await sql`CREATE INDEX IF NOT EXISTS payment_events_client ON payment_events (client_id, kind, id DESC)`;
  // History-backfill automation: one row per scheduler/manual pass, so the
  // admin status surface can show what the healer did and when.
  // Invoices (Phase 10, invoices.js): one per provider event, credit
  // notes for refunds; seller/VAT snapshot at issue time.
  await sql`CREATE TABLE IF NOT EXISTS invoices (
    id SERIAL PRIMARY KEY, number TEXT UNIQUE, client_id INT, kind TEXT NOT NULL DEFAULT 'invoice',
    provider TEXT NOT NULL, event_ref TEXT NOT NULL, plan TEXT, period TEXT,
    email TEXT, amount NUMERIC NOT NULL, currency TEXT NOT NULL DEFAULT 'USD',
    net NUMERIC NOT NULL, vat NUMERIC NOT NULL DEFAULT 0, vat_rate_pct NUMERIC NOT NULL DEFAULT 0,
    vat_mode TEXT NOT NULL DEFAULT 'none', seller_name TEXT, tax_id TEXT,
    issued_at TIMESTAMPTZ NOT NULL DEFAULT now(), UNIQUE (provider, event_ref, kind))`;
  await sql`CREATE INDEX IF NOT EXISTS invoices_client ON invoices (client_id)`;
  await sql`CREATE TABLE IF NOT EXISTS backfill_runs (
    id SERIAL PRIMARY KEY, ts TIMESTAMPTZ NOT NULL DEFAULT now(), trigger TEXT NOT NULL, summary JSONB NOT NULL DEFAULT '{}')`;
  // Admin passkeys (WebAuthn): only PUBLIC keys are stored (as JWK) plus
  // the authenticator's signature counter — a database leak yields no
  // usable credential. See webauthn.js.
  await sql`CREATE TABLE IF NOT EXISTS admin_webauthn (
    id TEXT PRIMARY KEY, pubkey_jwk JSONB NOT NULL, counter BIGINT NOT NULL DEFAULT 0,
    label TEXT, created_at TIMESTAMPTZ NOT NULL DEFAULT now())`;
  // Admin audit log (admin-audit.js): hash-chained, body values never stored.
  await sql`CREATE TABLE IF NOT EXISTS admin_audit (
    id BIGSERIAL PRIMARY KEY, ts TIMESTAMPTZ NOT NULL, actor TEXT NOT NULL,
    method TEXT NOT NULL, path TEXT NOT NULL, status INT NOT NULL, ip TEXT,
    body_keys JSONB NOT NULL DEFAULT '[]', symbol TEXT,
    prev_hash TEXT NOT NULL, hash TEXT NOT NULL UNIQUE)`;
  return true;
}

// Record a price. Daily OHLC is kept forever (tiny); raw ticks are pruned
// after 30 days. Writes are queued in memory and flushed as two multi-row
// statements (one atomic statement, see flushTicks) in the next cadence
// window; reads merge the queue back in, so ticks/history/chart stay exact
// inside the window. `force` (manual admin entry) flushes immediately.
// A hard crash can lose up to one window of ticks; the shutdown handler in
// server.js flushes on SIGTERM/SIGINT, and live prices themselves persist
// in cache.json, so only intra-window tick/OHLC detail is at risk.
export async function recordPrice(symbol, price, src = "", force = false) {
  if (!sql) return;
  const nowMs = Date.now();
  const gap = nowMs - (lastTick.get(symbol) || 0);
  if (!force && gap < TICK_MIN_GAP_MS) return;
  lastTick.set(symbol, nowMs);
  tickQueue.push({ symbol, price, src, ts: nowMs });
  if (tickQueue.length > MAX_QUEUED_TICKS) {
    droppedTicks += tickQueue.length - MAX_QUEUED_TICKS;
    tickQueue.splice(0, tickQueue.length - MAX_QUEUED_TICKS);
  }
  flusher.poke();
  if (force) await flushDbBatches("force");
}

export const PAGE_HITS_RETENTION_DAYS = 180;
export async function pruneTicks() {
  if (!sql || !EGRESS_SAVER.prune) return; // paused by egress saver
  await sql`DELETE FROM price_ticks WHERE ts < now() - interval '30 days'`;
  // page_hits retention: daily rows older than the retention window are
  // folded into the monthly rollup and deleted in one atomic statement,
  // so the table stays bounded while long-run totals survive. hitsStats
  // reads at most the last 30 days, well inside retention.
  await sql`CREATE TABLE IF NOT EXISTS page_hits_monthly (month DATE NOT NULL, path TEXT NOT NULL, ref TEXT NOT NULL DEFAULT '', country TEXT NOT NULL DEFAULT '', device TEXT NOT NULL DEFAULT '', lang TEXT NOT NULL DEFAULT '', hits INT NOT NULL DEFAULT 0, PRIMARY KEY (month, path, ref, country, device, lang))`;
  await sql`WITH old AS (
      DELETE FROM page_hits WHERE day < CURRENT_DATE - ${PAGE_HITS_RETENTION_DAYS}::int
      RETURNING day, path, ref, country, device, lang, hits),
    agg AS (
      SELECT date_trunc('month', day)::date AS month, path, ref, country, device, lang, sum(hits)::int AS hits
      FROM old GROUP BY 1, 2, 3, 4, 5, 6)
    INSERT INTO page_hits_monthly (month, path, ref, country, device, lang, hits)
    SELECT month, path, ref, country, device, lang, hits FROM agg
    ON CONFLICT (month, path, ref, country, device, lang)
    DO UPDATE SET hits = page_hits_monthly.hits + EXCLUDED.hits`;
  await pruneGatewayFlushClaims(sql);
  // Phase 6 retention schedule (privacy-rights.js RETENTION): personal-data
  // categories expire on the published schedule, counts logged, never silent.
  await ensurePrivacyTable(sql);
  const retained = await runRetention(sql);
  if (retained && Object.values(retained).some((n) => n > 0)) console.log("retention prune", retained);
}

// History/ticks/symbols snapshots: refreshed at most once per cadence
// window per key; queued (unflushed) ticks are merged into every read so
// chart/history/ticks are exact, not window-stale.
const historyCache = new KeyedCadenceCache({ windowMs: EGRESS_SAVER.historyWindowMs });
const ticksCache = new KeyedCadenceCache({ windowMs: EGRESS_SAVER.ticksWindowMs });
const symbolsCache = new CadenceCache({
  windowMs: EGRESS_SAVER.symbolsWindowMs,
  load: async () => (await sql`SELECT DISTINCT symbol FROM price_daily ORDER BY symbol`).map((r) => r.symbol),
});

export async function dailyHistory(symbol, days = 365) {
  if (!sql) return null;
  days = clampIntRange(days, 365, EGRESS_SAVER.maxHistoryDays);
  if (EGRESS_SAVER.enabled) days = [30, 90, 365, 1825, 3650].find((b) => days <= b) || 3650;
  const rows = await historyCache.get(`${symbol}|${days}`, async () => sql`SELECT to_char(day,'YYYY-MM-DD') AS date, close AS value, open, high, low, src
    FROM price_daily WHERE symbol = ${symbol} AND day >= (now() AT TIME ZONE 'UTC')::date - ${days}::int
    ORDER BY day`);
  const merged = applyQueuedDaily(rows, tickQueue, symbol);
  // Owner rule: stored src tags name the upstream provider and stay in
  // the DB for operations; every dailyHistory consumer is a public or
  // keyed read surface (/api/history, /api/chart, /v1/chart, MCP
  // get_history, brief, share card), so rows leave here neutralised.
  return merged.map((r) => ({ ...r, src: publicSrc(r.src) }));
}

export async function recentTicks(symbol, hours = 24) {
  if (!sql) return null;
  hours = clampIntRange(hours, 24, 720);
  const rows = await ticksCache.get(`${symbol}|${hours}`, async () => sql`SELECT ts, price AS value FROM price_ticks
    WHERE symbol = ${symbol} AND ts >= now() - (${hours}::int * interval '1 hour') ORDER BY ts`);
  return mergeQueuedTicks(rows, tickQueue, symbol, Date.now() - hours * 3600 * 1000);
}

export async function listSymbols() {
  if (!sql) return null;
  return symbolsCache.get();
}

// Bulk-insert daily rows (used for history backfill). Never overwrites days
// already recorded live. Rows may carry real open/high/low; any leg a source
// does not provide falls back to that day's close.
export async function bulkDaily(symbol, rows, src = "backfill") {
  if (!sql || !rows.length) return 0;
  const days = rows.map((r) => r.day), closes = rows.map((r) => r.close);
  const opens = rows.map((r) => r.open ?? r.close), highs = rows.map((r) => r.high ?? r.close), lows = rows.map((r) => r.low ?? r.close);
  const res = await sql`INSERT INTO price_daily (symbol, day, open, high, low, close, src)
    SELECT ${symbol}, d::date, o, h, l, c, ${src} FROM unnest(${days}::text[], ${opens}::float8[], ${highs}::float8[], ${lows}::float8[], ${closes}::float8[]) AS t(d, o, h, l, c)
    ON CONFLICT (symbol, day) DO NOTHING RETURNING 1`;
  if (res.length) { historyCache.invalidateAll(); overviewCache.invalidate(); symbolsCache.invalidate(); }
  return res.length;
}

// Heal rows an older close-only backfill stored as flat candles
// (open = high = low = close): overwrite their OHLC with real values.
// The flatness + backfill-src guards mean live-recorded rows are never touched.
export async function repairDailyOhlc(symbol, rows) {
  if (!sql || !rows.length) return 0;
  const real = rows.filter((r) => r.open != null && r.high != null && r.low != null && r.high > r.low);
  if (!real.length) return 0;
  const days = real.map((r) => r.day), opens = real.map((r) => r.open), highs = real.map((r) => r.high), lows = real.map((r) => r.low), closes = real.map((r) => r.close);
  const res = await sql`UPDATE price_daily p SET open = t.o, high = t.h, low = t.l, close = t.c
    FROM unnest(${days}::text[], ${opens}::float8[], ${highs}::float8[], ${lows}::float8[], ${closes}::float8[]) AS t(d, o, h, l, c)
    WHERE p.symbol = ${symbol} AND p.day = t.d::date AND p.open = p.high AND p.high = p.low AND p.low = p.close AND p.src LIKE 'backfill%' RETURNING 1`;
  if (res.length) { historyCache.invalidateAll(); overviewCache.invalidate(); }
  return res.length;
}

// One round of queries for the whole catalog: last 12 closes, 52-week range, all-time range and reference closes for performance figures.
// This was the dominant database touch: the 60 s cache warmer rebuilt the
// overview body, re-running these 8 queries every minute. The inputs are
// daily closes, so the snapshot now refreshes once per cadence window
// (15 min); live prices in the overview body still come from memory on
// every rebuild, so displayed prices and poll cadence are unchanged. Only
// the sparkline's final (today) point and performance references can lag
// by up to one window.
const overviewCache = new CadenceCache({ windowMs: EGRESS_SAVER.overviewWindowMs, load: loadOverviewStats });
export async function overviewStats() {
  if (!sql) return null;
  return overviewCache.get();
}
async function loadOverviewStats() {
  if (!sql) return null;
  const [hist, agg, ...refs] = await Promise.all([
    // Recent closes for changePct/spark, plus — for series with NO row in
    // the 12-day window (the 17 monthly series stamped on the 1st, manual
    // COBALT/LITHIUM) — their last 8 closes within 400 days. The flat
    // 12-day window left those 18-19 overview items with spark:[] (and
    // COBALT with price:null despite recorded closes) while perf/hi52
    // from the refs/agg legs below were populated (live 2026-12-24).
    // changePct stays honest via the prev-row age guard in server.js.
    sql`SELECT symbol, date, value, src FROM (
          SELECT symbol, to_char(day,'YYYY-MM-DD') AS date, close AS value, src FROM price_daily
           WHERE day >= (now() AT TIME ZONE 'UTC')::date - 12
          UNION ALL
          SELECT symbol, date, value, src FROM (
            SELECT symbol, to_char(day,'YYYY-MM-DD') AS date, close AS value, src,
                   row_number() OVER (PARTITION BY symbol ORDER BY day DESC) AS rn
              FROM price_daily
             WHERE day < (now() AT TIME ZONE 'UTC')::date - 12
               AND day >= (now() AT TIME ZONE 'UTC')::date - 400
               AND symbol NOT IN (SELECT symbol FROM price_daily WHERE day >= (now() AT TIME ZONE 'UTC')::date - 12)
          ) last_rows WHERE rn <= 8
        ) hist ORDER BY symbol, date`,
    sql`SELECT symbol,
        max(close) FILTER (WHERE day >= (now() AT TIME ZONE 'UTC')::date - 365) AS hi52, min(close) FILTER (WHERE day >= (now() AT TIME ZONE 'UTC')::date - 365) AS lo52,
        max(close) AS ath, min(close) AS atl, to_char(min(day),'YYYY-MM-DD') AS since,
        (array_agg(to_char(day,'YYYY-MM-DD') ORDER BY close DESC))[1] AS ath_day, (array_agg(to_char(day,'YYYY-MM-DD') ORDER BY close ASC))[1] AS atl_day
      FROM price_daily GROUP BY symbol`,
    ...[7, 30, 90, 365, 1825].map((n) => sql`SELECT DISTINCT ON (symbol) symbol, close FROM price_daily WHERE day <= (now() AT TIME ZONE 'UTC')::date - ${n}::int ORDER BY symbol, day DESC`),
    sql`SELECT DISTINCT ON (symbol) symbol, close FROM price_daily WHERE day < date_trunc('year', now() AT TIME ZONE 'UTC')::date ORDER BY symbol, day DESC`,
  ]);
  const by = (rows) => Object.fromEntries(rows.map((r) => [r.symbol, r]));
  const names = ["d7", "d30", "d90", "y1", "y5", "ytd"];
  return { hist, agg: by(agg), refs: Object.fromEntries(names.map((n, i) => [n, by(refs[i])])) };
}

// ---- contact, API keys, alerts ----
export async function saveContact(name, email, message, ip) { if (!sql) return false; await sql`INSERT INTO contact_messages (name, email, message, ip) VALUES (${name}, ${email}, ${message}, ${ip})`; return true; }
export async function createKey(key, email, purpose) { if (!sql) return false; await sql`INSERT INTO api_keys (key_hash, email, purpose) VALUES (${hashApiKey(key)}, ${email}, ${purpose})`; return true; }
export async function keyActive(key) { if (!sql) return false; const r = await sql`SELECT 1 FROM api_keys WHERE (key_hash = ${hashApiKey(key)} OR key = ${key}) AND NOT disabled`; return r.length > 0; }
// Alert lists are snapshots refreshed once per cadence window; evaluation
// still runs every 5 minutes against live in-memory prices, and every
// mutation below updates/invalidates its snapshot immediately, so a new
// alert can fire on the next evaluation and a fired/cancelled one cannot
// fire twice. Only the 90-day expiry boundary can lag by one window.
const emailAlertsCache = new CadenceCache({ windowMs: EGRESS_SAVER.alertsWindowMs, load: async () => sql`SELECT id, email, sym, dir, target, label, lang, token, crossed_at FROM alerts WHERE fired_at IS NULL AND confirmed_at IS NOT NULL AND created_at > now() - interval '90 days'` });
// Per-email cap, the twin of push/native/telegram's 10: email alerts had
// none, so one address could accumulate unbounded pending rows and each
// create mailed it a confirmation (mail-bomb + table growth, IP limit
// only). Counted inside the INSERT so parallel creates cannot race past
// it; returns "cap" so the route answers a client error, not 503.
export const MAX_EMAIL_ALERTS_PER_EMAIL = 10;
export async function addAlert(a) {
  if (!sql) return false;
  const r = await sql`INSERT INTO alerts (email, sym, dir, target, label, lang, token)
    SELECT ${a.email}, ${a.sym}, ${a.dir}, ${a.target}, ${a.label}, ${a.lang}, ${a.token}
    WHERE (SELECT count(*) FROM alerts WHERE lower(email) = lower(${a.email}) AND fired_at IS NULL
      AND created_at > now() - interval '90 days') < ${MAX_EMAIL_ALERTS_PER_EMAIL}
    RETURNING id`;
  if (!r.length) return "cap";
  emailAlertsCache.invalidate(); return true;
}
export async function activeAlerts() { if (!sql) return []; return emailAlertsCache.get(); } // alerts expire after 90 days
export async function markAlertFired(id) { if (!sql) return; await sql`UPDATE alerts SET fired_at = now() WHERE id = ${id}`; emailAlertsCache.removeWhere((a) => a.id === id); }
export async function markAlertCrossed(id) { if (!sql) return; await sql`UPDATE alerts SET crossed_at = COALESCE(crossed_at, now()) WHERE id = ${id} AND fired_at IS NULL`; emailAlertsCache.invalidate(); }
export async function confirmAlert(token) { if (!sql) return 0; const n = (await sql`UPDATE alerts SET confirmed_at = COALESCE(confirmed_at, now()) WHERE token = ${token} AND fired_at IS NULL RETURNING 1`).length; if (n) emailAlertsCache.invalidate(); return n; }
export async function cancelAlert(token) { if (!sql) return 0; const n = (await sql`DELETE FROM alerts WHERE token = ${token} AND fired_at IS NULL RETURNING 1`).length; if (n) emailAlertsCache.invalidate(); return n; }

// ---- web push alerts: browser PushManager subscriptions + one-shot threshold alerts.
// Targets are stored in the canonical (USD) price, exactly like email alerts; label
// keeps the visitor-facing "amount CUR" text for the notification body. sub_hash is
// sha256(endpoint) — the only handle the client needs for list/delete, so the raw
// endpoint never travels in a URL.
const pushAlertsCache = new CadenceCache({ windowMs: EGRESS_SAVER.alertsWindowMs, load: async () => sql`SELECT a.id, a.sym, a.dir, a.target, a.label, a.currency, a.lang, a.crossed_at, s.endpoint, s.p256dh, s.auth, s.cc, s.prefs FROM push_alerts a JOIN push_subscriptions s ON s.endpoint = a.endpoint WHERE a.active AND a.created_at > now() - interval '90 days'` });
const digestCache = new CadenceCache({ windowMs: EGRESS_SAVER.alertsWindowMs, load: async () => sql`SELECT endpoint, p256dh, auth, lang, cc, prefs FROM push_subscriptions WHERE digest AND (last_digest_date IS NULL OR last_digest_date < (now() AT TIME ZONE 'UTC')::date)` });
const pushSymsCache = new KeyedCadenceCache({ windowMs: EGRESS_SAVER.alertsWindowMs });
export async function savePushSubscription(s) { if (!sql) return false; const subHash = crypto.createHash("sha256").update(String(s.endpoint)).digest("hex"); await sql`INSERT INTO push_subscriptions (endpoint, p256dh, auth, lang, cc, sub_hash) VALUES (${s.endpoint}, ${s.p256dh}, ${s.auth}, ${s.lang}, ${s.cc}, ${subHash}) ON CONFLICT (endpoint) DO UPDATE SET p256dh = EXCLUDED.p256dh, auth = EXCLUDED.auth, lang = EXCLUDED.lang, cc = EXCLUDED.cc, sub_hash = EXCLUDED.sub_hash, updated_at = now()`; pushAlertsCache.invalidate(); digestCache.invalidate(); return true; }
export async function setPushDigest(subHash, on) { if (!sql) return 0; const n = (await sql`UPDATE push_subscriptions SET digest = ${!!on}, prefs = CASE WHEN prefs IS NULL THEN prefs ELSE jsonb_set(prefs, '{types,daily}', ${JSON.stringify(!!on)}::jsonb, true) END WHERE sub_hash = ${subHash} RETURNING 1`).length; if (n) digestCache.invalidate(); return n; }
// Notification settings write (settings screen): stores the normalized
// prefs contract and keeps the legacy digest flag in sync (daily type),
// so the digest sender's SQL gate and the prefs gate can never disagree.
export async function setPushPrefs(subHash, prefs) { if (!sql) return 0; const daily = !!(prefs?.enabled && prefs?.types?.daily); const n = (await sql`UPDATE push_subscriptions SET prefs = ${JSON.stringify(prefs)}::jsonb, digest = ${daily}, updated_at = now() WHERE sub_hash = ${subHash} RETURNING 1`).length; if (n) { digestCache.invalidate(); pushAlertsCache.invalidate(); } return n; }
export async function pushPrefsState(subHash) { if (!sql) return null; const r = await sql`SELECT prefs, digest FROM push_subscriptions WHERE sub_hash = ${subHash}`; return r.length ? r[0] : null; }
export async function pushDigestState(subHash) { if (!sql) return null; const r = await sql`SELECT digest FROM push_subscriptions WHERE sub_hash = ${subHash}`; return r.length ? !!r[0].digest : null; }
export async function digestSubscribers() { if (!sql) return []; return digestCache.get(); }
export async function pushAlertSyms(endpoint) { if (!sql) return []; return pushSymsCache.get(endpoint, async () => sql`SELECT DISTINCT sym FROM push_alerts WHERE endpoint = ${endpoint} AND created_at > now() - interval '90 days' ORDER BY sym LIMIT 8`); } // active or fired — the symbols this device follows
export async function markDigestSent(endpoint) { if (!sql) return; await sql`UPDATE push_subscriptions SET last_digest_date = (now() AT TIME ZONE 'UTC')::date WHERE endpoint = ${endpoint}`; digestCache.removeWhere((s) => s.endpoint === endpoint); }
export async function addPushAlert(a) { if (!sql) return false; await sql`INSERT INTO push_alerts (endpoint, sub_hash, sym, dir, target, label, currency, lang) VALUES (${a.endpoint}, ${a.subHash}, ${a.sym}, ${a.dir}, ${a.target}, ${a.label}, ${a.currency}, ${a.lang})`; pushAlertsCache.invalidate(); pushSymsCache.invalidateAll(); return true; }
export async function countPushAlerts(endpoint) { if (!sql) return 0; const r = await sql`SELECT count(*)::int AS n FROM push_alerts WHERE endpoint = ${endpoint} AND active`; return r[0]?.n || 0; }
export async function activePushAlerts() { if (!sql) return []; return pushAlertsCache.get(); } // same 90-day expiry as email alerts
export async function markPushAlertFired(id) { if (!sql) return; await sql`UPDATE push_alerts SET active = false, last_fired_at = now() WHERE id = ${id}`; pushAlertsCache.removeWhere((a) => a.id === id); }
export async function markPushAlertCrossed(id) { if (!sql) return; await sql`UPDATE push_alerts SET crossed_at = COALESCE(crossed_at, now()) WHERE id = ${id} AND active`; pushAlertsCache.invalidate(); }
export async function listPushAlerts(subHash) { if (!sql) return []; return sql`SELECT id, sym, dir, target, label, currency, created_at FROM push_alerts WHERE sub_hash = ${subHash} AND active ORDER BY id DESC LIMIT 20`; }
export async function deletePushAlert(id, subHash) { if (!sql) return 0; const n = (await sql`DELETE FROM push_alerts WHERE id = ${id} AND sub_hash = ${subHash} RETURNING 1`).length; if (n) { pushAlertsCache.removeWhere((a) => a.id === id); pushSymsCache.invalidateAll(); } return n; }
export async function deletePushSubscription(endpoint) { if (!sql) return; await sql`DELETE FROM push_alerts WHERE endpoint = ${endpoint}`; await sql`DELETE FROM push_subscriptions WHERE endpoint = ${endpoint}`; pushAlertsCache.removeWhere((a) => a.endpoint === endpoint); digestCache.removeWhere((s) => s.endpoint === endpoint); pushSymsCache.invalidateAll(); }

// ---- telegram alerts: bot-chat subscriptions + one-shot threshold alerts, the
// Telegram twin of the email/push alerts above (same one-shot semantics, same
// 90-day expiry). Targets are stored in the canonical (USD) price, exactly like
// the other twins; label keeps the user-facing amount text the subscriber
// typed (e.g. "4,300 EGP/gram" or "$3,000 / ounce").
const tgAlertsCache = new CadenceCache({ windowMs: EGRESS_SAVER.alertsWindowMs, load: async () => sql`SELECT id, chat_id, sym, dir, target, label, lang, cc, crossed_at FROM tg_alerts WHERE active AND created_at > now() - interval '90 days'` });
export async function addTgAlert(a) { if (!sql) return false; await sql`INSERT INTO tg_alerts (chat_id, sym, dir, target, label, lang, cc) VALUES (${a.chatId}, ${a.sym}, ${a.dir}, ${a.target}, ${a.label}, ${a.lang}, ${a.cc})`; tgAlertsCache.invalidate(); return true; }
export async function countTgAlerts(chatId) { if (!sql) return 0; const r = await sql`SELECT count(*)::int AS n FROM tg_alerts WHERE chat_id = ${chatId} AND active`; return r[0]?.n || 0; }
export async function activeTgAlerts() { if (!sql) return []; return tgAlertsCache.get(); } // same 90-day expiry as the other alert twins
export async function markTgAlertFired(id) { if (!sql) return; await sql`UPDATE tg_alerts SET active = false, last_fired_at = now() WHERE id = ${id}`; tgAlertsCache.removeWhere((a) => a.id === id); }
export async function markTgAlertCrossed(id) { if (!sql) return; await sql`UPDATE tg_alerts SET crossed_at = COALESCE(crossed_at, now()) WHERE id = ${id} AND active`; tgAlertsCache.invalidate(); }
export async function listTgAlerts(chatId) { if (!sql) return []; return sql`SELECT id, sym, dir, target, label, created_at FROM tg_alerts WHERE chat_id = ${chatId} AND active ORDER BY id DESC LIMIT 20`; }
export async function deleteTgAlert(id, chatId) { if (!sql) return 0; const n = (await sql`DELETE FROM tg_alerts WHERE id = ${id} AND chat_id = ${chatId} RETURNING 1`).length; if (n) tgAlertsCache.removeWhere((a) => a.id === id); return n; }

// ---- telegram local-price alerts: country-local series (fuel, gold board,
// bar-factor estimate). Targets/last_value are in the series' own currency
// and unit, exactly as published — no canonical conversion. Change
// subscriptions live 365 days (fuel rows can sit unchanged for a year);
// threshold rows keep the twins' 90-day expiry.
const tgLocalAlertsCache = new CadenceCache({ windowMs: EGRESS_SAVER.alertsWindowMs, load: async () => sql`SELECT id, chat_id, cc, series, grams, mode, dir, target, lang, last_value, last_cur FROM tg_local_alerts WHERE active AND created_at > now() - (CASE WHEN mode = 'change' THEN interval '365 days' ELSE interval '90 days' END)` });
export async function addTgLocalAlert(a) { if (!sql) return false; await sql`INSERT INTO tg_local_alerts (chat_id, cc, series, grams, mode, dir, target, lang, last_value, last_cur) VALUES (${a.chatId}, ${a.cc}, ${a.series}, ${a.grams}, ${a.mode}, ${a.dir}, ${a.target}, ${a.lang}, ${a.lastValue}, ${a.lastCur})`; tgLocalAlertsCache.invalidate(); return true; }
export async function countTgLocalAlerts(chatId) { if (!sql) return 0; const r = await sql`SELECT count(*)::int AS n FROM tg_local_alerts WHERE chat_id = ${chatId} AND active`; return r[0]?.n || 0; }
export async function activeTgLocalAlerts() { if (!sql) return []; return tgLocalAlertsCache.get(); }
export async function markTgLocalAlertSent(id, value, cur, deactivate) {
  if (!sql) return;
  await sql`UPDATE tg_local_alerts SET last_value = ${value}, last_cur = ${cur}, last_fired_at = now(), active = ${!deactivate} WHERE id = ${id}`;
  // Advance the cached dedupe baseline too, or a change subscription would
  // re-send on every 5-minute evaluation until the next window refresh.
  if (deactivate) tgLocalAlertsCache.removeWhere((a) => a.id === id);
  else tgLocalAlertsCache.mutate((list) => list.map((a) => (a.id === id ? { ...a, last_value: value, last_cur: cur } : a)));
}
export async function retireTgLocalAlert(id) { if (!sql) return; await sql`UPDATE tg_local_alerts SET active = false, last_fired_at = now() WHERE id = ${id}`; tgLocalAlertsCache.removeWhere((a) => a.id === id); }
export async function listTgLocalAlerts(chatId) { if (!sql) return []; return sql`SELECT id, cc, series, grams, mode, dir, target, last_value, last_cur, created_at FROM tg_local_alerts WHERE chat_id = ${chatId} AND active ORDER BY id DESC LIMIT 20`; }
export async function deleteTgLocalAlert(id, chatId) { if (!sql) return 0; const n = (await sql`DELETE FROM tg_local_alerts WHERE id = ${id} AND chat_id = ${chatId} RETURNING 1`).length; if (n) tgLocalAlertsCache.removeWhere((a) => a.id === id); return n; }

// First-party page-view counter (privacy-light: path + referrer HOST + country only, no IPs, no cookies).
// Hits aggregate in memory and flush in the cadence window: a page view or
// an API request no longer wakes the database by itself. The day bucket is
// the UTC day (the database session timezone is UTC), matching the
// previous CURRENT_DATE bucketing.
export async function recordHit(p, ref, country, device, lang) {
  if (!sql || !EGRESS_SAVER.pageHits) return; // paused by egress saver
  // Key fields are caller-controlled: bound each one's length (the server
  // already slices path/ref/country to these sizes) so the key cap also
  // bounds queued bytes, not just entry count.
  const r = { day: new Date().toISOString().slice(0, 10), path: String(p || "").slice(0, 200), ref: String(ref || "").slice(0, 100), country: String(country || "").slice(0, 2), device: String(device || "").slice(0, 16), lang: String(lang || "").slice(0, 16), hits: 1, queuedAt: Date.now() };
  const key = [r.day, r.path, r.ref, r.country, r.device, r.lang].join("\u0000");
  const cur = hitQueue.get(key);
  if (cur) cur.hits++;
  else if (hitQueue.size + hitFlushInflight >= MAX_QUEUED_HIT_KEYS) { droppedHits++; return; }
  else hitQueue.set(key, r);
  flusher.poke();
}
export async function recordApiHit(clientId, credits = 1) {
  const id = Number(clientId);
  if (!sql || !Number.isSafeInteger(id) || id <= 0) return;
  const c = Math.max(1, Math.round(Number(credits) || 1));
  await queueApiUsageOrDrop(id, { hits: 1, credits: c });
}
// Response bytes are known only after the body is built; they join the same
// batched queue (no extra database touch per request) and land in the same
// window flush as the hit/credits they belong to.
export async function recordApiBytes(clientId, bytes) {
  const id = Number(clientId);
  if (!sql || !Number.isSafeInteger(id) || id <= 0 || !(bytes > 0)) return;
  await queueApiUsageOrDrop(id, { bytes: Math.round(bytes) });
}
export async function apiStats(days = 30) {
  if (!sql) return { total: 0, byDay: [], topClients: [] };
  await flushDbBatches("stats").catch(() => {}); // admin read: exact totals, queued hits included
  const byDay = await sql`SELECT day::text AS day, sum(hits)::int AS hits FROM api_hits WHERE day > CURRENT_DATE - ${days}::int GROUP BY day ORDER BY day`;
  const topClients = await sql`SELECT c.email, c.plan, sum(h.hits)::int AS hits FROM api_hits h JOIN api_clients c ON c.id = h.client_id WHERE h.day > CURRENT_DATE - ${days}::int GROUP BY c.email, c.plan ORDER BY hits DESC LIMIT 10`;
  return { total: byDay.reduce((s, r) => s + r.hits, 0), byDay, topClients };
}
export async function hitsStats(days = 30) {
  if (!sql) return { total: 0, byDay: [], topPaths: [], topRefs: [], topCountries: [] };
  await flushDbBatches("stats").catch(() => {}); // admin read: exact totals, queued hits included
  const byDay = await sql`SELECT day::text AS day, sum(hits)::int AS hits FROM page_hits WHERE day > CURRENT_DATE - ${days}::int GROUP BY day ORDER BY day`;
  const topPaths = await sql`SELECT path, sum(hits)::int AS hits FROM page_hits WHERE day > CURRENT_DATE - ${days}::int GROUP BY path ORDER BY hits DESC LIMIT 20`;
  const topRefs = await sql`SELECT ref, sum(hits)::int AS hits FROM page_hits WHERE day > CURRENT_DATE - ${days}::int AND ref <> '' GROUP BY ref ORDER BY hits DESC LIMIT 10`;
  const topCountries = await sql`SELECT country, sum(hits)::int AS hits FROM page_hits WHERE day > CURRENT_DATE - ${days}::int AND country <> '' GROUP BY country ORDER BY hits DESC LIMIT 10`;
  const topLangs = await sql`SELECT lang, sum(hits)::int AS hits FROM page_hits WHERE day > CURRENT_DATE - ${days}::int AND lang <> '' GROUP BY lang ORDER BY hits DESC LIMIT 10`;
  const devices = await sql`SELECT device, sum(hits)::int AS hits FROM page_hits WHERE day > CURRENT_DATE - ${days}::int AND device <> '' GROUP BY device ORDER BY hits DESC`;
  return { total: byDay.reduce((s, r) => s + r.hits, 0), byDay, topPaths, topRefs, topCountries, topLangs, devices };
}

// ---- history-backfill run log (backfill automation, server.js) ----
export async function recordBackfillRun(trigger, summary) {
  if (!sql || EGRESS_SAVER.enabled) return; // paused by egress saver
  await sql`INSERT INTO backfill_runs (trigger, summary) VALUES (${trigger}, ${JSON.stringify(summary)}::jsonb)`;
}
export async function latestBackfillRun() {
  if (!sql) return null;
  const r = await sql`SELECT ts, trigger, summary FROM backfill_runs ORDER BY id DESC LIMIT 1`;
  return r[0] || null;
}

// ---- admin WebAuthn credentials (passkeys, webauthn.js) ----
export async function saveWebauthnCredential({ id, jwk, counter, label }) {
  if (!sql) return false;
  await sql`INSERT INTO admin_webauthn (id, pubkey_jwk, counter, label) VALUES (${id}, ${JSON.stringify(jwk)}::jsonb, ${counter}, ${label})
    ON CONFLICT (id) DO UPDATE SET pubkey_jwk = EXCLUDED.pubkey_jwk, counter = EXCLUDED.counter, label = EXCLUDED.label`;
  return true;
}
export async function listWebauthnCredentials() {
  if (!sql) return [];
  return sql`SELECT id, counter, label, created_at FROM admin_webauthn ORDER BY created_at`;
}
export async function getWebauthnCredential(id) {
  if (!sql) return null;
  const r = await sql`SELECT id, pubkey_jwk, counter FROM admin_webauthn WHERE id = ${id}`;
  return r[0] || null;
}
export async function updateWebauthnCounter(id, counter) {
  if (!sql) return;
  await sql`UPDATE admin_webauthn SET counter = ${counter} WHERE id = ${id}`;
}
export async function deleteWebauthnCredential(id) {
  if (!sql) return false;
  const r = await sql`DELETE FROM admin_webauthn WHERE id = ${id} RETURNING id`;
  return r.length > 0;
}

// ---- cadence health (no database touch: memory only) ----
export function dbHealth() {
  return {
    enabled: dbEnabled,
    egressSaver: EGRESS_SAVER.enabled,
    windowMin: DB_WINDOW_MS / 60000,
    ...touchTracker.stats(),
    batch: flusher.stats(),
    queueCaps: { pageHitKeys: MAX_QUEUED_HIT_KEYS, apiHitKeys: MAX_QUEUED_API_HIT_KEYS },
    droppedTicks,
    droppedHits,
    droppedApiUsage: { ...droppedApiUsage },
    caches: {
      overview: overviewCache.stats(),
      emailAlerts: emailAlertsCache.stats(),
      pushAlerts: pushAlertsCache.stats(),
      digest: digestCache.stats(),
      tgAlerts: tgAlertsCache.stats(),
      tgLocalAlerts: tgLocalAlertsCache.stats(),
      history: historyCache.stats(),
      ticks: ticksCache.stats(),
      symbols: symbolsCache.stats(),
    },
    model: cuModel({ windowMin: DB_WINDOW_MS / 60000 }),
  };
}

export async function insertAdminAudit(e) {
  if (!sql) return false;
  await sql`INSERT INTO admin_audit (ts, actor, method, path, status, ip, body_keys, symbol, prev_hash, hash)
    VALUES (${e.ts}, ${e.actor}, ${e.method}, ${e.path}, ${e.status}, ${e.ip}, ${JSON.stringify(e.bodyKeys)}::jsonb, ${e.symbol}, ${e.prevHash}, ${e.hash})
    ON CONFLICT (hash) DO NOTHING`;
  return true;
}
export async function listAdminAudit(limit = 100) {
  if (!sql) return [];
  return sql`SELECT ts, actor, method, path, status, ip, body_keys, symbol, prev_hash, hash
    FROM admin_audit ORDER BY id DESC LIMIT ${Math.min(Math.max(limit, 1), 1000)}`;
}
