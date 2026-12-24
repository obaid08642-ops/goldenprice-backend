// Backend side of the edge gateway (see ../README.md). Three internal,
// HMAC-signed endpoints the Worker calls; nothing here is public:
//   GET  /internal/gateway/keys     approved-key directory (hashed ids only)
//   GET  /internal/gateway/snapshot shared overview+rates+catalog snapshot
//   POST /internal/gateway/usage    usage deltas -> api_hits
//                                   (flushId-deduped; see below)
// Mount (server.js, next to mountClients — 3 lines, deliberately NOT done
// in the gateway PR to avoid conflicts with in-flight clients.js PRs):
//   import { mountGateway } from "./gateway/backend/gateway-sync.js";
//   mountGateway({ app, sql, PLANS, getOverview: getOverviewBody,
//                  getRates: () => RATES, CATALOG }).catch((e) => console.error("gateway mount", e));
// Requires env GATEWAY_SECRET (same value as the Worker secret). Without
// it the endpoints are not mounted at all (fail closed).
import crypto from "node:crypto";
// Backend-side module (mounted by server.js on the origin), so the root
// plans.js is two levels up; planOf is the own-property lookup — a stored
// plan named "constructor"/"toString" must fall back to free limits, not
// resolve through Object.prototype into a function with undefined caps.
import { planOf } from "../../plans.js";

const hmac = (secret, msg) => crypto.createHmac("sha256", secret).update(msg).digest("hex");
const sha256 = (s) => crypto.createHash("sha256").update(s).digest("hex");
const safeEq = (a, b) => {
  const x = Buffer.from(String(a)), y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
};
/** Must match src/auth.js keyIdFor: HMAC(HMAC(secret, pepper-label), apiKey). */
export const keyIdFor = (secret, apiKey) =>
  hmac(hmac(secret, "radar-gateway:key-pepper:v1"), apiKey);

/** Verify a worker internal call. rawBody is the exact request body text. */
export function verifyInternal(secret, { ts, sig, method, path, rawBody = "" }, nowSec = Math.floor(Date.now() / 1000)) {
  if (!secret || !ts || !sig) return false;
  if (Math.abs(nowSec - Number(ts)) > 300) return false; // replay window
  return safeEq(hmac(secret, `${ts}.${method}.${path}.${sha256(rawBody)}`), sig);
}

/** True when a proxied /v1 request already passed edge auth+debit, so
 *  requireKey can skip double-counting. Patch in clients.js requireKey,
 *  right after the row is loaded:
 *    if (isGatewayProxied(req, env.GATEWAY_SECRET)) { req.apiClient = {...row, p, used: 0}; return next(); }
 *  Until that patch lands, proxied routes (chart cache misses, local,
 *  unit/currency price) count at both edge and origin — stricter, never
 *  a bypass. Snapshot routes never reach the origin at all. */
export function isGatewayProxied(req, secret) {
  return verifyInternal(secret, {
    ts: req.headers["x-gateway-ts"], sig: req.headers["x-gateway-proxy-sig"],
    method: "PROXY", path: req.path,
  });
}

// ---------- usage-flush idempotency ----------
// The gateway persists a drained batch {flushId, clientId, deltas}
// before posting and retries the exact same batch under the exact
// same flushId until acknowledged. This side claims the flushId in
// gateway_usage_flushes and applies the deltas in the SAME SQL
// statement (data-modifying CTE), so claim+apply are atomic even
// though the sql tag (pg-sql-tag.js) offers no multi-statement
// transaction: each sql`` call is one pool.query, possibly on a
// different pooled connection. A retry whose flushId is already
// claimed applies nothing and is answered duplicate:true. There is
// therefore no crash window between claiming and applying: either
// the whole statement commits (claimed + applied) or none of it
// does, and the gateway's retry is safe in both cases.
// Flush rows are never pruned here: pruning one whose gateway is
// still retrying it (response lost, backend unreachable since)
// would let that retry re-apply. Any retention job must use a
// horizon safely beyond the gateway's retry lifetime.
export const FLUSH_ID_RE = /^[A-Za-z0-9][A-Za-z0-9._:-]{7,127}$/;
export const validFlushId = (v) => typeof v === "string" && FLUSH_ID_RE.test(v);

/** Normalize a usage payload. Returns {clientId, deltas, flushId}
 *  or {error}. flushId absent/null = legacy gateway: flushId null,
 *  applied without dedupe exactly as before. A present but
 *  malformed flushId is an error, never silently treated as legacy
 *  (that would re-open the double-count the id exists to close).
 *  Invalid delta entries are skipped as before; duplicate days are
 *  summed (the gateway sends one entry per day, and a single
 *  INSERT ... ON CONFLICT cannot touch the same row twice). */
export function parseUsagePayload(parsed) {
  if (!parsed || typeof parsed !== "object") return { error: "bad deltas" };
  const clientId = Number(parsed.clientId);
  const raw = Array.isArray(parsed.deltas) ? parsed.deltas.slice(0, 31) : [];
  if (!clientId || !raw.length) return { error: "bad deltas" };
  let flushId = null;
  if (parsed.flushId !== undefined && parsed.flushId !== null) {
    if (!validFlushId(parsed.flushId)) return { error: "bad flushId" };
    flushId = parsed.flushId;
  }
  const byDay = new Map();
  for (const d of raw) {
    const hits = Math.floor(Number(d?.hits));
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d?.day || "") || !(hits > 0) || hits > 10000000) continue;
    byDay.set(d.day, (byDay.get(d.day) || 0) + hits);
  }
  const deltas = [...byDay.entries()].map(([day, hits]) => ({ day, hits }));
  return { clientId, deltas, flushId };
}

// Lazy one-time table creation, keyed by the sql function so a
// remount/test with a different sql creates it there too. A failed
// creation is forgotten so the next flush retries it.
const flushTableReady = new WeakMap();
export function ensureFlushTable(sql) {
  let p = flushTableReady.get(sql);
  if (!p) {
    p = (async () => {
      await sql`CREATE TABLE IF NOT EXISTS gateway_usage_flushes (
        flush_id TEXT PRIMARY KEY, client_id INT,
        applied_at TIMESTAMPTZ DEFAULT now())`;
    })();
    flushTableReady.set(sql, p);
    p.catch(() => { if (flushTableReady.get(sql) === p) flushTableReady.delete(sql); });
  }
  return p;
}

/**
 * applyUsageFlush(sql, {clientId, deltas, flushId})
 *   -> {ok:true, duplicate:boolean, applied:number}
 * deltas must already be normalized (parseUsagePayload). With a
 * flushId, claim+apply run as one statement: the deltas insert
 * only WHERE the claim insert returned a row, so an already-claimed
 * flushId changes nothing. Without one (legacy gateway) the deltas
 * apply directly, one insert per day, as before. Throws on storage
 * failure so the caller can answer 500 and the gateway retries the
 * same flushId.
 */
export async function applyUsageFlush(sql, { clientId, deltas, flushId }) {
  if (!deltas.length) return { ok: true, duplicate: false, applied: 0 };
  if (!flushId) {
    for (const d of deltas) {
      await sql`INSERT INTO api_hits (day, client_id, hits) VALUES (${d.day}, ${clientId}, ${d.hits})
        ON CONFLICT (day, client_id) DO UPDATE SET hits = api_hits.hits + ${d.hits}`;
    }
    return { ok: true, duplicate: false, applied: deltas.length };
  }
  await ensureFlushTable(sql);
  let values = null;
  for (const d of deltas) {
    const row = sql`(${d.day}::date, ${d.hits}::int)`;
    values = values ? sql`${values}, ${row}` : row;
  }
  const rows = await sql`WITH claimed AS (
      INSERT INTO gateway_usage_flushes (flush_id, client_id)
      VALUES (${flushId}, ${clientId})
      ON CONFLICT (flush_id) DO NOTHING
      RETURNING flush_id
    ), applied AS (
      INSERT INTO api_hits (day, client_id, hits)
      SELECT v.day, ${clientId}, v.hits
      FROM (VALUES ${values}) AS v(day, hits)
      WHERE EXISTS (SELECT 1 FROM claimed)
      ON CONFLICT (day, client_id)
      DO UPDATE SET hits = api_hits.hits + EXCLUDED.hits
      RETURNING 1 AS one
    )
    SELECT EXISTS (SELECT 1 FROM claimed) AS inserted,
           (SELECT count(*)::int FROM applied) AS applied_count`;
  const inserted = !!rows?.[0]?.inserted;
  return inserted
    ? { ok: true, duplicate: false, applied: deltas.length }
    : { ok: true, duplicate: true, applied: 0 };
}

export async function mountGateway({ app, sql, PLANS, getOverview, getRates, CATALOG, secret = process.env.GATEWAY_SECRET }) {
  const express = (await import("express")).default; // lazy: pure helpers stay testable without deps
  if (!secret) { console.log("gateway: GATEWAY_SECRET unset, internal endpoints not mounted"); return false; }
  const guard = (method, path) => (req, res, next) => {
    const rawBody = typeof req.body === "string" ? req.body : "";
    if (!verifyInternal(secret, { ts: req.headers["x-gateway-ts"], sig: req.headers["x-gateway-sig"], method, path, rawBody }))
      return res.status(401).json({ error: "unauthorized" });
    next();
  };

  app.get("/internal/gateway/keys", guard("GET", "/internal/gateway/keys"), async (req, res) => {
    if (!sql) return res.status(503).json({ error: "storage unavailable" });
    const rows = await sql`SELECT id, plan, scopes, expires_at, api_key FROM api_clients
      WHERE status = 'approved' AND api_key IS NOT NULL
        AND (expires_at IS NULL OR expires_at > now())`;
    const hits = await sql`SELECT client_id,
        COALESCE(sum(hits) FILTER (WHERE day = CURRENT_DATE), 0)::int AS d,
        COALESCE(sum(hits), 0)::int AS m
      FROM api_hits WHERE day >= date_trunc('month', CURRENT_DATE)::date GROUP BY client_id`;
    const byId = Object.fromEntries(hits.map((h) => [h.client_id, h]));
    const today = new Date().toISOString().slice(0, 10);
    res.json({
      keys: rows.map((r) => {
        const p = planOf(r.plan) || PLANS.free;
        return {
          id: keyIdFor(secret, r.api_key),
          clientId: r.id, plan: r.plan, planName: p.name, scopes: r.scopes,
          status: "approved", expiresAt: r.expires_at,
          freshnessSec: p.freshnessSec || 60,
          // Limits come from PLANS at sync time: when the credit ladder
          // merges, add p.costs there and the edge debits credits with
          // no gateway change.
          limits: { perMin: p.perMin, daily: p.daily, monthly: p.monthly || null },
          costs: p.costs || null,
          baseDay: byId[r.id]?.d || 0, baseDayDate: today,
          baseMonth: byId[r.id]?.m || 0, baseMonthYm: today.slice(0, 7),
        };
      }),
    });
  });

  app.get("/internal/gateway/snapshot", guard("GET", "/internal/gateway/snapshot"), async (req, res) => {
    const body = await getOverview();
    res.json({
      updated: body.updated, items: body.items, rates: getRates(),
      catalog: CATALOG.map((c) => ({ sym: c.sym, name: c.name, kind: c.kind })),
    });
  });

  app.post("/internal/gateway/usage", express.text({ type: "application/json", limit: "64kb" }),
    guard("POST", "/internal/gateway/usage"), async (req, res) => {
      if (!sql) return res.status(503).json({ error: "storage unavailable" });
      let parsed;
      try { parsed = JSON.parse(req.body); } catch { return res.status(400).json({ error: "bad json" }); }
      const payload = parseUsagePayload(parsed);
      if (payload.error) return res.status(400).json({ error: payload.error });
      try {
        const out = await applyUsageFlush(sql, payload);
        res.json(out.duplicate ? { ok: true, duplicate: true } : { ok: true });
      } catch (e) {
        // 500 (not a dropped/hung response) so the gateway retries
        // the same persisted flushId; dedupe makes that safe whether
        // or not this attempt committed.
        console.error("gateway usage flush failed", e.message);
        res.status(500).json({ error: "usage flush failed" });
      }
    });

  console.log("gateway: internal endpoints mounted");
  return true;
}
