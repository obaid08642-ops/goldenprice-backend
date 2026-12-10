// db.js - Neon Postgres storage for price history (optional: no-op without DATABASE_URL)
import { neon } from "@neondatabase/serverless";
import crypto from "node:crypto";

const URL = process.env.DATABASE_URL || "";
const sql = URL ? neon(URL) : null;
export const dbEnabled = !!sql;
export { sql };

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
  await sql`CREATE INDEX IF NOT EXISTS alerts_active ON alerts (sym) WHERE fired_at IS NULL`;
  await sql`CREATE TABLE IF NOT EXISTS api_clients (
    id SERIAL PRIMARY KEY, email TEXT NOT NULL, purpose TEXT, requested_plan TEXT NOT NULL DEFAULT 'free', requested_scopes TEXT[] NOT NULL DEFAULT '{}',
    status TEXT NOT NULL DEFAULT 'pending', plan TEXT NOT NULL DEFAULT 'free', scopes TEXT[] NOT NULL DEFAULT '{}', api_key TEXT UNIQUE, status_token TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(), approved_at TIMESTAMPTZ, expires_at TIMESTAMPTZ, provider TEXT, provider_ref TEXT, note TEXT)`;
  await sql`CREATE INDEX IF NOT EXISTS api_clients_status ON api_clients (status)`;
  // History-backfill automation: one row per scheduler/manual pass, so the
  // admin status surface can show what the healer did and when.
  await sql`CREATE TABLE IF NOT EXISTS backfill_runs (
    id SERIAL PRIMARY KEY, ts TIMESTAMPTZ NOT NULL DEFAULT now(), trigger TEXT NOT NULL, summary JSONB NOT NULL DEFAULT '{}')`;
  // Admin passkeys (WebAuthn): only PUBLIC keys are stored (as JWK) plus
  // the authenticator's signature counter — a database leak yields no
  // usable credential. See webauthn.js.
  await sql`CREATE TABLE IF NOT EXISTS admin_webauthn (
    id TEXT PRIMARY KEY, pubkey_jwk JSONB NOT NULL, counter BIGINT NOT NULL DEFAULT 0,
    label TEXT, created_at TIMESTAMPTZ NOT NULL DEFAULT now())`;
  return true;
}

// Record a price. Daily OHLC is kept forever (tiny); raw ticks are pruned after 30 days.
export async function recordPrice(symbol, price, src = "", force = false) {
  if (!sql) return;
  const nowMs = Date.now();
  const gap = nowMs - (lastTick.get(symbol) || 0);
  if (!force && gap < TICK_MIN_GAP_MS) return;
  lastTick.set(symbol, nowMs);
  await sql`INSERT INTO price_ticks (symbol, price, src) VALUES (${symbol}, ${price}, ${src})`;
  await sql`INSERT INTO price_daily (symbol, day, open, high, low, close, src)
    VALUES (${symbol}, (now() AT TIME ZONE 'UTC')::date, ${price}, ${price}, ${price}, ${price}, ${src})
    ON CONFLICT (symbol, day) DO UPDATE SET
      high = GREATEST(price_daily.high, EXCLUDED.high),
      low = LEAST(price_daily.low, EXCLUDED.low),
      close = EXCLUDED.close, n = price_daily.n + 1, src = EXCLUDED.src`;
}

export async function pruneTicks() {
  if (!sql) return;
  await sql`DELETE FROM price_ticks WHERE ts < now() - interval '30 days'`;
}

export async function dailyHistory(symbol, days = 365) {
  if (!sql) return null;
  const rows = await sql`SELECT to_char(day,'YYYY-MM-DD') AS date, close AS value, open, high, low, src
    FROM price_daily WHERE symbol = ${symbol} AND day >= (now() AT TIME ZONE 'UTC')::date - ${days}::int
    ORDER BY day`;
  return rows;
}

export async function recentTicks(symbol, hours = 24) {
  if (!sql) return null;
  return sql`SELECT ts, price AS value FROM price_ticks
    WHERE symbol = ${symbol} AND ts >= now() - (${hours}::int * interval '1 hour') ORDER BY ts`;
}

export async function listSymbols() {
  if (!sql) return null;
  return (await sql`SELECT DISTINCT symbol FROM price_daily ORDER BY symbol`).map((r) => r.symbol);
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
  return res.length;
}

// One round of queries for the whole catalog: last 12 closes, 52-week range, all-time range and reference closes for performance figures.
export async function overviewStats() {
  if (!sql) return null;
  const [hist, agg, ...refs] = await Promise.all([
    sql`SELECT symbol, to_char(day,'YYYY-MM-DD') AS date, close AS value, src FROM price_daily WHERE day >= (now() AT TIME ZONE 'UTC')::date - 12 ORDER BY symbol, day`,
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
export async function createKey(key, email, purpose) { if (!sql) return false; await sql`INSERT INTO api_keys (key, email, purpose) VALUES (${key}, ${email}, ${purpose})`; return true; }
export async function keyActive(key) { if (!sql) return false; const r = await sql`SELECT 1 FROM api_keys WHERE key = ${key} AND NOT disabled`; return r.length > 0; }
export async function addAlert(a) { if (!sql) return false; await sql`INSERT INTO alerts (email, sym, dir, target, label, lang, token) VALUES (${a.email}, ${a.sym}, ${a.dir}, ${a.target}, ${a.label}, ${a.lang}, ${a.token})`; return true; }
export async function activeAlerts() { if (!sql) return []; return sql`SELECT id, email, sym, dir, target, label, lang, token FROM alerts WHERE fired_at IS NULL AND created_at > now() - interval '90 days'`; } // alerts expire after 90 days
export async function markAlertFired(id) { if (!sql) return; await sql`UPDATE alerts SET fired_at = now() WHERE id = ${id}`; }
export async function cancelAlert(token) { if (!sql) return 0; return (await sql`DELETE FROM alerts WHERE token = ${token} AND fired_at IS NULL RETURNING 1`).length; }

// ---- web push alerts: browser PushManager subscriptions + one-shot threshold alerts.
// Targets are stored in the canonical (USD) price, exactly like email alerts; label
// keeps the visitor-facing "amount CUR" text for the notification body. sub_hash is
// sha256(endpoint) — the only handle the client needs for list/delete, so the raw
// endpoint never travels in a URL.
export async function savePushSubscription(s) { if (!sql) return false; const subHash = crypto.createHash("sha256").update(String(s.endpoint)).digest("hex"); await sql`INSERT INTO push_subscriptions (endpoint, p256dh, auth, lang, cc, sub_hash) VALUES (${s.endpoint}, ${s.p256dh}, ${s.auth}, ${s.lang}, ${s.cc}, ${subHash}) ON CONFLICT (endpoint) DO UPDATE SET p256dh = EXCLUDED.p256dh, auth = EXCLUDED.auth, lang = EXCLUDED.lang, cc = EXCLUDED.cc, sub_hash = EXCLUDED.sub_hash, updated_at = now()`; return true; }
export async function setPushDigest(subHash, on) { if (!sql) return 0; return (await sql`UPDATE push_subscriptions SET digest = ${!!on} WHERE sub_hash = ${subHash} RETURNING 1`).length; }
export async function pushDigestState(subHash) { if (!sql) return null; const r = await sql`SELECT digest FROM push_subscriptions WHERE sub_hash = ${subHash}`; return r.length ? !!r[0].digest : null; }
export async function digestSubscribers() { if (!sql) return []; return sql`SELECT endpoint, p256dh, auth, lang, cc FROM push_subscriptions WHERE digest AND (last_digest_date IS NULL OR last_digest_date < (now() AT TIME ZONE 'UTC')::date)`; }
export async function pushAlertSyms(endpoint) { if (!sql) return []; return sql`SELECT DISTINCT sym FROM push_alerts WHERE endpoint = ${endpoint} AND created_at > now() - interval '90 days' ORDER BY sym LIMIT 8`; } // active or fired — the symbols this device follows
export async function markDigestSent(endpoint) { if (!sql) return; await sql`UPDATE push_subscriptions SET last_digest_date = (now() AT TIME ZONE 'UTC')::date WHERE endpoint = ${endpoint}`; }
export async function addPushAlert(a) { if (!sql) return false; await sql`INSERT INTO push_alerts (endpoint, sub_hash, sym, dir, target, label, currency, lang) VALUES (${a.endpoint}, ${a.subHash}, ${a.sym}, ${a.dir}, ${a.target}, ${a.label}, ${a.currency}, ${a.lang})`; return true; }
export async function countPushAlerts(endpoint) { if (!sql) return 0; const r = await sql`SELECT count(*)::int AS n FROM push_alerts WHERE endpoint = ${endpoint} AND active`; return r[0]?.n || 0; }
export async function activePushAlerts() { if (!sql) return []; return sql`SELECT a.id, a.sym, a.dir, a.target, a.label, a.currency, a.lang, s.endpoint, s.p256dh, s.auth, s.cc FROM push_alerts a JOIN push_subscriptions s ON s.endpoint = a.endpoint WHERE a.active AND a.created_at > now() - interval '90 days'`; } // same 90-day expiry as email alerts
export async function markPushAlertFired(id) { if (!sql) return; await sql`UPDATE push_alerts SET active = false, last_fired_at = now() WHERE id = ${id}`; }
export async function listPushAlerts(subHash) { if (!sql) return []; return sql`SELECT id, sym, dir, target, label, currency, created_at FROM push_alerts WHERE sub_hash = ${subHash} AND active ORDER BY id DESC LIMIT 20`; }
export async function deletePushAlert(id, subHash) { if (!sql) return 0; return (await sql`DELETE FROM push_alerts WHERE id = ${id} AND sub_hash = ${subHash} RETURNING 1`).length; }
export async function deletePushSubscription(endpoint) { if (!sql) return; await sql`DELETE FROM push_alerts WHERE endpoint = ${endpoint}`; await sql`DELETE FROM push_subscriptions WHERE endpoint = ${endpoint}`; }

// ---- telegram alerts: bot-chat subscriptions + one-shot threshold alerts, the
// Telegram twin of the email/push alerts above (same one-shot semantics, same
// 90-day expiry). Targets are stored in the canonical (USD) price, exactly like
// the other twins; label keeps the user-facing amount text the subscriber
// typed (e.g. "4,300 EGP/gram" or "$3,000 / ounce").
export async function addTgAlert(a) { if (!sql) return false; await sql`INSERT INTO tg_alerts (chat_id, sym, dir, target, label, lang, cc) VALUES (${a.chatId}, ${a.sym}, ${a.dir}, ${a.target}, ${a.label}, ${a.lang}, ${a.cc})`; return true; }
export async function countTgAlerts(chatId) { if (!sql) return 0; const r = await sql`SELECT count(*)::int AS n FROM tg_alerts WHERE chat_id = ${chatId} AND active`; return r[0]?.n || 0; }
export async function activeTgAlerts() { if (!sql) return []; return sql`SELECT id, chat_id, sym, dir, target, label, lang, cc FROM tg_alerts WHERE active AND created_at > now() - interval '90 days'`; } // same 90-day expiry as the other alert twins
export async function markTgAlertFired(id) { if (!sql) return; await sql`UPDATE tg_alerts SET active = false, last_fired_at = now() WHERE id = ${id}`; }
export async function listTgAlerts(chatId) { if (!sql) return []; return sql`SELECT id, sym, dir, target, label, created_at FROM tg_alerts WHERE chat_id = ${chatId} AND active ORDER BY id DESC LIMIT 20`; }
export async function deleteTgAlert(id, chatId) { if (!sql) return 0; return (await sql`DELETE FROM tg_alerts WHERE id = ${id} AND chat_id = ${chatId} RETURNING 1`).length; }

// ---- telegram local-price alerts: country-local series (fuel, gold board,
// bar-factor estimate). Targets/last_value are in the series' own currency
// and unit, exactly as published — no canonical conversion. Change
// subscriptions live 365 days (fuel rows can sit unchanged for a year);
// threshold rows keep the twins' 90-day expiry.
export async function addTgLocalAlert(a) { if (!sql) return false; await sql`INSERT INTO tg_local_alerts (chat_id, cc, series, grams, mode, dir, target, lang, last_value, last_cur) VALUES (${a.chatId}, ${a.cc}, ${a.series}, ${a.grams}, ${a.mode}, ${a.dir}, ${a.target}, ${a.lang}, ${a.lastValue}, ${a.lastCur})`; return true; }
export async function countTgLocalAlerts(chatId) { if (!sql) return 0; const r = await sql`SELECT count(*)::int AS n FROM tg_local_alerts WHERE chat_id = ${chatId} AND active`; return r[0]?.n || 0; }
export async function activeTgLocalAlerts() { if (!sql) return []; return sql`SELECT id, chat_id, cc, series, grams, mode, dir, target, lang, last_value, last_cur FROM tg_local_alerts WHERE active AND created_at > now() - (CASE WHEN mode = 'change' THEN interval '365 days' ELSE interval '90 days' END)`; }
export async function markTgLocalAlertSent(id, value, cur, deactivate) { if (!sql) return; await sql`UPDATE tg_local_alerts SET last_value = ${value}, last_cur = ${cur}, last_fired_at = now(), active = ${!deactivate} WHERE id = ${id}`; }
export async function retireTgLocalAlert(id) { if (!sql) return; await sql`UPDATE tg_local_alerts SET active = false, last_fired_at = now() WHERE id = ${id}`; }
export async function listTgLocalAlerts(chatId) { if (!sql) return []; return sql`SELECT id, cc, series, grams, mode, dir, target, last_value, last_cur, created_at FROM tg_local_alerts WHERE chat_id = ${chatId} AND active ORDER BY id DESC LIMIT 20`; }
export async function deleteTgLocalAlert(id, chatId) { if (!sql) return 0; return (await sql`DELETE FROM tg_local_alerts WHERE id = ${id} AND chat_id = ${chatId} RETURNING 1`).length; }

// First-party page-view counter (privacy-light: path + referrer HOST + country only, no IPs, no cookies).
export async function recordHit(p, ref, country, device, lang) {
  if (!sql) return;
  await sql`INSERT INTO page_hits (day, path, ref, country, device, lang, hits) VALUES (CURRENT_DATE, ${p}, ${ref || ""}, ${country || ""}, ${device || ""}, ${lang || ""}, 1)
    ON CONFLICT (day, path, ref, country, device, lang) DO UPDATE SET hits = page_hits.hits + 1`;
}
export async function recordApiHit(clientId, credits = 1) {
  if (!sql || !clientId) return;
  const c = Math.max(1, Math.round(Number(credits) || 1));
  await sql`INSERT INTO api_hits (day, client_id, hits, credits) VALUES (CURRENT_DATE, ${clientId}, 1, ${c})
    ON CONFLICT (day, client_id) DO UPDATE SET hits = api_hits.hits + 1, credits = api_hits.credits + ${c}`;
}
// Response bytes are known only after the body is built, so they land in a
// second upsert; a lost byte update only loosens the fair-use cap slightly.
export async function recordApiBytes(clientId, bytes) {
  if (!sql || !clientId || !(bytes > 0)) return;
  const b = Math.round(bytes);
  await sql`INSERT INTO api_hits (day, client_id, hits, credits, bytes) VALUES (CURRENT_DATE, ${clientId}, 0, 0, ${b})
    ON CONFLICT (day, client_id) DO UPDATE SET bytes = api_hits.bytes + ${b}`;
}
export async function apiStats(days = 30) {
  if (!sql) return { total: 0, byDay: [], topClients: [] };
  const byDay = await sql`SELECT day::text AS day, sum(hits)::int AS hits FROM api_hits WHERE day > CURRENT_DATE - ${days}::int GROUP BY day ORDER BY day`;
  const topClients = await sql`SELECT c.email, c.plan, sum(h.hits)::int AS hits FROM api_hits h JOIN api_clients c ON c.id = h.client_id WHERE h.day > CURRENT_DATE - ${days}::int GROUP BY c.email, c.plan ORDER BY hits DESC LIMIT 10`;
  return { total: byDay.reduce((s, r) => s + r.hits, 0), byDay, topClients };
}
export async function hitsStats(days = 30) {
  if (!sql) return { total: 0, byDay: [], topPaths: [], topRefs: [], topCountries: [] };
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
  if (!sql) return;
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
