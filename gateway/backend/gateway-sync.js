// Backend side of the edge gateway (see ../README.md). Three internal,
// HMAC-signed endpoints the Worker calls; nothing here is public:
//   GET  /internal/gateway/keys     approved-key directory (hashed ids only)
//   GET  /internal/gateway/snapshot shared overview+rates+catalog snapshot
//   POST /internal/gateway/usage    usage deltas -> api_hits
// Mount (server.js, next to mountClients — 3 lines, deliberately NOT done
// in the gateway PR to avoid conflicts with in-flight clients.js PRs):
//   import { mountGateway } from "./gateway/backend/gateway-sync.js";
//   mountGateway({ app, sql, PLANS, getOverview: getOverviewBody,
//                  getRates: () => RATES, CATALOG }).catch((e) => console.error("gateway mount", e));
// Requires env GATEWAY_SECRET (same value as the Worker secret). Without
// it the endpoints are not mounted at all (fail closed).
import crypto from "node:crypto";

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
        const p = PLANS[r.plan] || PLANS.free;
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
      const clientId = Number(parsed.clientId);
      const deltas = Array.isArray(parsed.deltas) ? parsed.deltas.slice(0, 31) : [];
      if (!clientId || !deltas.length) return res.status(400).json({ error: "bad deltas" });
      for (const d of deltas) {
        const hits = Math.floor(Number(d.hits));
        if (!/^\d{4}-\d{2}-\d{2}$/.test(d.day || "") || !(hits > 0) || hits > 10000000) continue;
        await sql`INSERT INTO api_hits (day, client_id, hits) VALUES (${d.day}, ${clientId}, ${hits})
          ON CONFLICT (day, client_id) DO UPDATE SET hits = api_hits.hits + ${hits}`;
      }
      res.json({ ok: true });
    });

  console.log("gateway: internal endpoints mounted");
  return true;
}
