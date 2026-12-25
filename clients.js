// API clients: request + manual approval (free), payment-activated paid plans, scopes, rate limits, /v1 endpoints, admin endpoints.
// Nothing is activated without either an admin approval (free) or a verified payment webhook (paid).
import crypto from "node:crypto";
import { sql, dailyHistory, recordApiHit, recordApiBytes, pendingApiUsage } from "./db.js";
import { PLANS, planOf, KINDS, validateScopes, inScope, CREDIT_COSTS, creditCostFor, effectiveLimits, PLAN_CREDIT_EFFECTIVE_AT } from "./plans.js";
import { checkCaps, pruneWindow, windowSum, gzipJson, boundedSet, touchEntry, readResponseBodyCapped } from "./api-limits.js";
import { TOOL_DEFS, validateArgs, searchCatalog, convertCurrencyAmount, convertQuantity, convertCatalogQuantity, priceInUnit, compareRows, sourceDescriptor, freshnessDescriptor, registryDescriptor } from "./mcp-tools.js";
import { assetSource } from "./data-sources.js";
import { LOCAL_COUNTRIES, loadLocalCountry, localCoverage } from "./local-data.js";
import { localHistory } from "./local-history.js";
import { SnapshotCache, serveSnapshot } from "./snapshot-cache.js";

const sha = (algo, secret, data) => crypto.createHmac(algo, secret).update(data).digest("hex");
const safeEq = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && crypto.timingSafeEqual(x, y); };
// Depth-capped: this runs on the unauthenticated NOWPayments IPN body
// BEFORE its signature is checked, and the handler is async under
// Express 4, so a stack-overflow rejection is unhandled and exits the
// process. A ~30 KB body nested 5k deep (far under the 256 KB JSON
// limit, and JSON.parse accepts it) crashed the backend in one POST.
// Real IPNs are flat; 32 levels is generous headroom, and anything
// deeper is simply not a signable IPN (caller maps it to 401).
const MAX_SORT_DEPTH = 32;
const sortKeys = (o, depth = 0) => {
  if (depth > MAX_SORT_DEPTH) throw new Error("body nested too deep");
  return Array.isArray(o) ? o.map((v) => sortKeys(v, depth + 1)) : o && typeof o === "object" ? Object.fromEntries(Object.keys(o).sort().map((k) => [k, sortKeys(o[k], depth + 1)])) : o;
};
// Expected IPN signature, or null when the body cannot be canonicalised
// (over-deep) — null never matches, so the gate answers 401 either way.
const ipnSignature = (secret, body) => { try { return sha("sha512", secret, JSON.stringify(sortKeys(body || {}))); } catch { return null; } };
const newKey = () => "gp_" + crypto.randomBytes(18).toString("hex");
// Payment-provider calls (PayPal token/order/verify, NOWPayments invoice)
// had no timeout: a hung-not-refused provider held the checkout/webhook
// request open indefinitely, and webhook retry storms piled up behind it.
// 10s is far above a healthy provider round-trip; an abort lands in the
// existing catch (502 checkout / 500 webhook, provider retries later).
const paySignal = () => AbortSignal.timeout(10000);
// 108: the timeout above bounds TIME, but every provider reply was then
// read with response.json() — no byte bound at all. A compromised or
// malfunctioning provider (or a MITM on a misconfigured base URL)
// answering chunked gigabytes would be buffered whole before parsing,
// on the checkout path and on the PayPal webhook path alike. Legitimate
// token/order/invoice/verify replies are a few KB; 1 MiB is generous
// headroom (same cap telegram.js puts on Bot API replies). The capped
// reader cancels the body the moment the cap passes and throws, which
// lands in the existing catches (502 checkout / 500 webhook, provider
// retries later) — an oversize reply can never activate anything.
export const MAX_PAYMENT_RESPONSE_BYTES = 1024 * 1024;
export async function readPaymentJson(response) {
  const buf = await readResponseBodyCapped(response, MAX_PAYMENT_RESPONSE_BYTES);
  return JSON.parse(buf.toString("utf8"));
}
const payFetchJson = async (url, opts) => readPaymentJson(await fetch(url, opts));

// Body-parser client errors are not server errors. server.js installs
// express.json()/urlencoded() before mountClients and its final error
// handler after it, and that handler flattens every error to 500 — so a
// malformed JSON body (entity.parse.failed, 400), a body over the 256kb
// limit (entity.too.large, 413) and an unsupported charset/encoding (415)
// all answered 500 "internal error" live (gap scan 2026-12-24: POST /mcp
// with `not-json{`, `null`, `"str"` or a 300kb body, and POST
// /api/freshness with malformed JSON). Registering this scoped handler
// here — after the parsers, before the final handler — maps only the
// known body-parser types to their real status and passes everything
// else through untouched. /mcp gets the JSON-RPC error envelope its
// protocol expects instead of the generic API error shape — for every
// status, not just the 400: the 413 answered {"error":"payload too
// large"} live, which no JSON-RPC client can parse as an error. And
// every /mcp error here carries Access-Control-Allow-Origin: * — the
// same open CORS its preflight and its 401 already answer with —
// because a browser client that passed preflight still could not read
// the 400/413 body without it (the parsers used to run before
// pickCors in server.js, so these errors skipped CORS entirely;
// server.js now registers CORS first, and this header keeps the
// guarantee even if that order ever regresses).
export function bodyParseErrorHandler(err, req, res, next) {
  const type = err && err.type;
  const status = type === "entity.parse.failed" ? 400
    : type === "entity.too.large" ? 413
    : type === "charset.unsupported" || type === "encoding.unsupported" ? 415
    : null;
  if (!status) return next(err);
  if (res.headersSent) return;
  if (typeof res.set === "function") res.set("Cache-Control", "no-store");
  const message = status === 400 ? "invalid json" : status === 413 ? "payload too large" : "unsupported media type";
  if (req && req.path === "/mcp") {
    if (typeof res.set === "function") res.set("Access-Control-Allow-Origin", "*");
    // -32700 is the JSON-RPC parse error (malformed JSON); a body
    // rejected for size or charset never reached the parser, so it is
    // -32600 invalid request, with the same message text as elsewhere.
    const code = status === 400 ? -32700 : -32600;
    return res.status(status).json({ jsonrpc: "2.0", id: null, error: { code, message: status === 400 ? "parse error" : message } });
  }
  return res.status(status).json({ error: message });
}

// /v1 (+ /mcp, same requireKey gate) 401 shape (audit 2026-12-25): the
// bare { error } body carried no machine-readable code, no docs pointer
// and no WWW-Authenticate challenge, and nothing pinned Cache-Control —
// a shared cache in front of api.radarprice.org could in principle hold
// an auth failure and replay it to a keyed caller. The human `error`
// strings are byte-identical to before (existing clients match on
// them); `code` is the stable machine field, `docs` the developers
// page the /mcp discovery answer already names. The challenge scheme
// is honestly ApiKey with the real header named — not Bearer, which
// this API has never accepted (x-api-key only, see requireKey).
export const API_DOCS_URL = "https://radarprice.org/en/developers/";
export function apiKeyUnauthorized(res, code, error) {
  res.set({
    "WWW-Authenticate": 'ApiKey realm="Radar Price API", header="x-api-key"',
    "Cache-Control": "no-store",
  });
  return res.status(401).json({ error, code, docs: API_DOCS_URL });
}

export function mountClients({ app, okAdmin, limited, clientIp, EMAIL_RE, clean, getOverview, getRates, BY_SYM, CATALOG, sendMail, sqlImpl = sql }) {
  app.use(bodyParseErrorHandler);
  const env = process.env;
  const SITE = env.SITE_URL || "https://radarprice.org", API_PUBLIC = env.API_PUBLIC_URL || "https://goldenprice-backend.onrender.com";
  const need = (res) => (sql ? true : (res.status(503).json({ ok: false, error: "storage unavailable" }), false));

  // ---- request a free key (manual approval) ----
  app.post("/api/keys", async (req, res) => {
    const b = req.body || {};
    if (b.website) return res.json({ ok: true });
    if (!need(res)) return;
    if (limited(clientIp(req), "keys", 5, 24 * 3600 * 1000)) return res.status(429).json({ ok: false, error: "too many requests" });
    const email = clean(b.email, 200);
    const scopes = (Array.isArray(b.scopes) ? b.scopes : []).map((s) => clean(s, 40));
    if (!EMAIL_RE.test(email)) return res.status(400).json({ ok: false, error: "invalid email" });
    const bad = validateScopes("free", scopes, BY_SYM, LOCAL_COUNTRIES);
    if (bad) return res.status(400).json({ ok: false, error: bad });
    const token = crypto.randomBytes(16).toString("hex");
    try {
      const r = await sql`INSERT INTO api_clients (email, purpose, requested_plan, requested_scopes, scopes, status, status_token) VALUES (${email}, ${clean(b.purpose, 400)}, 'free', ${scopes}, ${scopes}, 'pending', ${token}) RETURNING id`;
      if (env.RESEND_API_KEY && env.ALERT_EMAIL) sendMail(env.ALERT_EMAIL, "New API key request", `${email}\n${clean(b.purpose, 400)}\nscopes: ${scopes.join(", ")}`).catch(() => {});
      res.json({ ok: true, id: r[0].id, statusToken: token });
    } catch { res.status(500).json({ ok: false, error: "failed" }); }
  });
  app.get("/api/keys/status", async (req, res) => {
    if (!need(res)) return;
    const id = Number(req.query.id), token = clean(req.query.token, 64);
    const r = id ? await sql`SELECT status, plan, scopes, api_key, expires_at, note FROM api_clients WHERE id = ${id} AND status_token = ${token}`.catch(() => []) : [];
    if (!r.length) return res.status(404).json({ ok: false, error: "not found" });
    const c = r[0];
    res.set("Cache-Control", "no-store");
    res.json({ ok: true, status: c.status, plan: c.plan, scopes: c.scopes, expiresAt: c.expires_at, note: c.status === "rejected" ? c.note : undefined, key: c.status === "approved" ? c.api_key : undefined });
  });

  // ---- admin ----
  const adm = (fn) => async (req, res) => { if (!okAdmin(req)) return res.status(401).json({ error: "unauthorized" }); if (!need(res)) return; try { await fn(req, res); } catch (e) { console.error("admin clients error", e.message || e); res.status(500).json({ error: "failed" }); } };
  app.get("/api/admin/clients", adm(async (req, res) => {
    const st = clean(req.query.status, 20);
    const rows = st && st !== "all" ? await sql`SELECT id, email, purpose, requested_plan, requested_scopes, status, plan, scopes, created_at, approved_at, expires_at, provider, note, (api_key IS NOT NULL) AS has_key FROM api_clients WHERE status = ${st} ORDER BY id DESC LIMIT 200`
      : await sql`SELECT id, email, purpose, requested_plan, requested_scopes, status, plan, scopes, created_at, approved_at, expires_at, provider, note, (api_key IS NOT NULL) AS has_key FROM api_clients ORDER BY id DESC LIMIT 200`;
    // overview for the admin: what is active, what is about to expire, expected monthly income (list prices of active paid plans)
    const act = await sql`SELECT plan, expires_at FROM api_clients WHERE status = 'approved' AND (expires_at IS NULL OR expires_at > now())`;
    const soon = Date.now() + 7 * 864e5;
    const summary = { activeFree: act.filter((a) => a.plan === "free").length, activePaid: act.filter((a) => a.plan !== "free").length,
      expiringSoon: act.filter((a) => a.plan !== "free" && a.expires_at && new Date(a.expires_at).getTime() < soon).length,
      expired: (await sql`SELECT count(*)::int AS n FROM api_clients WHERE status = 'expired' OR (status = 'approved' AND expires_at <= now())`)[0].n,
      pending: (await sql`SELECT count(*)::int AS n FROM api_clients WHERE status = 'pending'`)[0].n,
      monthlyListPriceUsd: act.reduce((t, a) => t + (PLANS[a.plan]?.price || 0), 0) };
    res.json({ clients: rows, plans: PLANS, summary });
  }));
  app.post("/api/admin/clients/:id/approve", adm(async (req, res) => {
    const id = Number(req.params.id), plan = planOf(req.body?.plan) ? req.body.plan : "free";
    const scopes = (Array.isArray(req.body?.scopes) ? req.body.scopes : []).map((s) => clean(s, 40));
    const bad = validateScopes(plan, scopes, BY_SYM, LOCAL_COUNTRIES);
    if (bad) return res.status(400).json({ error: bad });
    const days = Number(req.body?.days) > 0 ? Number(req.body.days) : null;
    const r = await sql`UPDATE api_clients SET status = 'approved', plan = ${plan}, scopes = ${scopes}, approved_at = now(), expires_at = ${days ? sql`now() + (${days}::int * interval '1 day')` : null}, api_key = COALESCE(api_key, ${newKey()}) WHERE id = ${id} RETURNING email, api_key`;
    if (!r.length) return res.status(404).json({ error: "not found" });
    keyCache.clear(); negCache.clear();
    if (env.RESEND_API_KEY) sendMail(r[0].email, "Your API key is ready", `Your ${PLANS[plan].name} API key is ready. Open the developer page and check the status of your request, or use this key: ${r[0].api_key}\n`).catch(() => {});
    res.json({ ok: true, key: r[0].api_key });
  }));
  app.post("/api/admin/clients/:id/reject", adm(async (req, res) => { await sql`UPDATE api_clients SET status = 'rejected', note = ${clean(req.body?.note, 300)} WHERE id = ${Number(req.params.id)}`; keyCache.clear(); negCache.clear(); res.json({ ok: true }); }));
  app.post("/api/admin/clients/:id/disable", adm(async (req, res) => { await sql`UPDATE api_clients SET status = 'disabled', note = ${clean(req.body?.note, 300)} WHERE id = ${Number(req.params.id)}`; keyCache.clear(); negCache.clear(); res.json({ ok: true }); }));

  // ---- paid plans: checkout + verified webhooks ----
  async function activate(id, plan, until, provider, ref) {
    const r = await sql`UPDATE api_clients SET status = 'approved', plan = ${plan}, scopes = requested_scopes, approved_at = now(), expires_at = ${until}, provider = ${provider}, provider_ref = ${ref}, api_key = COALESCE(api_key, ${newKey()}) WHERE id = ${id} RETURNING email, api_key`;
    keyCache.clear(); negCache.clear();
    if (r.length && env.RESEND_API_KEY) sendMail(r[0].email, "Your API plan is active", `Thank you. Your ${PLANS[plan].name} plan is active. Open the developer page and check your request status to see your key.\n`).catch(() => {});
  }
  app.post("/api/billing/checkout", async (req, res) => {
    const b = req.body || {};
    if (b.website) return res.json({ ok: true });
    if (!need(res)) return;
    if (limited(clientIp(req), "checkout", 10, 24 * 3600 * 1000)) return res.status(429).json({ ok: false, error: "too many requests" });
    const email = clean(b.email, 200), plan = clean(b.plan, 20), provider = b.provider === "crypto" ? "crypto" : "card";
    const scopes = (Array.isArray(b.scopes) ? b.scopes : []).map((s) => clean(s, 40));
    if (!EMAIL_RE.test(email) || !planOf(plan) || plan === "free") return res.status(400).json({ ok: false, error: "invalid input" });
    const bad = validateScopes(plan, scopes, BY_SYM, LOCAL_COUNTRIES);
    if (bad) return res.status(400).json({ ok: false, error: bad });
    const ppReady = env.PAYPAL_CLIENT_ID && env.PAYPAL_CLIENT_SECRET && env.PAYPAL_WEBHOOK_ID, npReady = env.NOWPAYMENTS_API_KEY && env.NOWPAYMENTS_IPN_SECRET;
    if ((provider === "card" && !ppReady) || (provider === "crypto" && !npReady)) return res.status(503).json({ ok: false, error: "payments are not open yet" });
    const token = crypto.randomBytes(16).toString("hex");
    try {
      const r = await sql`INSERT INTO api_clients (email, requested_plan, requested_scopes, status, status_token, provider) VALUES (${email}, ${plan}, ${scopes}, 'awaiting_payment', ${token}, ${provider}) RETURNING id`;
      const id = r[0].id;
      let url;
      if (provider === "card") {
        const base = env.PAYPAL_ENV === "sandbox" ? "https://api-m.sandbox.paypal.com" : "https://api-m.paypal.com";
        const tok = await payFetchJson(`${base}/v1/oauth2/token`, { method: "POST", signal: paySignal(), headers: { Authorization: "Basic " + Buffer.from(`${env.PAYPAL_CLIENT_ID}:${env.PAYPAL_CLIENT_SECRET}`).toString("base64"), "Content-Type": "application/x-www-form-urlencoded" }, body: "grant_type=client_credentials" });
        if (!tok.access_token) throw new Error("paypal auth failed");
        const j = await payFetchJson(`${base}/v2/checkout/orders`, { method: "POST", signal: paySignal(), headers: { Authorization: `Bearer ${tok.access_token}`, "Content-Type": "application/json" }, body: JSON.stringify({ intent: "CAPTURE", purchase_units: [{ amount: { currency_code: "USD", value: String(PLANS[plan].price) }, custom_id: `${id}:${plan}`, description: `Radar Price API ${PLANS[plan].name} (30 days)` }], application_context: { return_url: `${SITE}/en/developers/?client=${id}&token=${token}`, cancel_url: `${SITE}/en/developers/`, user_action: "PAY_NOW" } }) });
        url = (j.links || []).find((l) => l.rel === "approve")?.href;
      } else {
        const j = await payFetchJson("https://api.nowpayments.io/v1/invoice", { method: "POST", signal: paySignal(), headers: { "x-api-key": env.NOWPAYMENTS_API_KEY, "Content-Type": "application/json" }, body: JSON.stringify({ price_amount: PLANS[plan].price, price_currency: "usd", order_id: `${id}:${plan}`, order_description: `API ${PLANS[plan].name} (30 days)`, ipn_callback_url: `${API_PUBLIC}/api/billing/nowpayments`, success_url: `${SITE}/en/developers/?client=${id}&token=${token}`, cancel_url: `${SITE}/en/developers/` }) });
        url = j?.invoice_url;
      }
      if (!url) throw new Error("no checkout url");
      res.json({ ok: true, url, id, statusToken: token });
    } catch (e) { console.error("checkout error", e.message || e); res.status(502).json({ ok: false, error: "could not start checkout" }); }
  });
  // PayPal: webhook signature verified through PayPal's verify-webhook-signature API
  app.post("/api/billing/paypal", async (req, res) => {
    if (!env.PAYPAL_CLIENT_ID || !env.PAYPAL_CLIENT_SECRET || !env.PAYPAL_WEBHOOK_ID) return res.status(503).end();
    if (!need(res)) return;
    try {
      const base = env.PAYPAL_ENV === "sandbox" ? "https://api-m.sandbox.paypal.com" : "https://api-m.paypal.com";
      const tok = await payFetchJson(`${base}/v1/oauth2/token`, { method: "POST", signal: paySignal(), headers: { Authorization: "Basic " + Buffer.from(`${env.PAYPAL_CLIENT_ID}:${env.PAYPAL_CLIENT_SECRET}`).toString("base64"), "Content-Type": "application/x-www-form-urlencoded" }, body: "grant_type=client_credentials" });
      if (!tok.access_token) return res.status(502).end();
      const v = await payFetchJson(`${base}/v1/notifications/verify-webhook-signature`, { method: "POST", signal: paySignal(), headers: { Authorization: `Bearer ${tok.access_token}`, "Content-Type": "application/json" }, body: JSON.stringify({ auth_algo: req.headers["paypal-auth-algo"], cert_url: req.headers["paypal-cert-url"], transmission_id: req.headers["paypal-transmission-id"], transmission_sig: req.headers["paypal-transmission-sig"], transmission_time: req.headers["paypal-transmission-time"], webhook_id: env.PAYPAL_WEBHOOK_ID, webhook_event: req.body }) });
      if (v.verification_status !== "SUCCESS") return res.status(401).end();
      const ev = req.body?.event_type, r = req.body?.resource || {};
      if (ev === "PAYMENT.CAPTURE.COMPLETED" && r.status === "COMPLETED") {
        const [id, plan] = String(r.custom_id || "").split(":"), ref = String(r.id || "");
        if (!planOf(plan) || !Number(id)) return res.json({ ok: true });
        const row = (await sql`SELECT provider_ref, expires_at, status FROM api_clients WHERE id = ${Number(id)}`)[0];
        if (!row || row.provider_ref === ref || row.status === "rejected") return res.json({ ok: true }); // unknown client, capture already counted, or admin-rejected
        const amt = r.amount || {};
        if (amt.currency_code !== "USD" || Number(amt.value) < PLANS[plan].price) { console.error("paypal webhook amount mismatch", id, amt.value, amt.currency_code); return res.json({ ok: true }); }
        const base0 = row.expires_at && new Date(row.expires_at) > new Date() ? new Date(row.expires_at) : new Date();
        await activate(Number(id), plan, new Date(base0.getTime() + 30 * 864e5), "paypal", ref);
      }
      res.json({ ok: true });
    } catch (e) { console.error("paypal webhook", e.message || e); res.status(500).end(); }
  });
  // NOWPayments IPN: HMAC-SHA512 of the key-sorted JSON in x-nowpayments-sig
  app.post("/api/billing/nowpayments", async (req, res) => {
    const secret = env.NOWPAYMENTS_IPN_SECRET;
    const expectedSig = secret ? ipnSignature(secret, req.body) : null;
    if (!expectedSig || !safeEq(expectedSig, req.headers["x-nowpayments-sig"] || "")) return res.status(401).end();
    if (!need(res)) return;
    try {
      const [id, plan] = String(req.body.order_id || "").split(":"), ref = String(req.body.payment_id || "");
      if (req.body.payment_status !== "finished" || !planOf(plan) || !Number(id)) return res.json({ ok: true });
      const row = (await sql`SELECT provider_ref, expires_at, status FROM api_clients WHERE id = ${Number(id)}`)[0];
      if (!row || row.provider_ref === ref || row.status === "rejected") return res.json({ ok: true }); // unknown client, payment already counted, or admin-rejected
      if (Number(req.body.price_amount) !== PLANS[plan].price) { console.error("nowpayments ipn amount mismatch", id, req.body.price_amount); return res.json({ ok: true }); }
      const base = row.expires_at && new Date(row.expires_at) > new Date() ? new Date(row.expires_at) : new Date();
      await activate(Number(id), plan, new Date(base.getTime() + 30 * 864e5), "crypto", ref);
      res.json({ ok: true });
    } catch (e) { console.error("nowpayments ipn", e.message || e); res.status(500).end(); }
  });

  // ---- /v1: key required, scopes and credit limits enforced ----
  // Limits are credits (plans.js): per-minute + daily-burst + monthly caps
  // per key, an aggregate per-IP minute cap, and a monthly fair-use
  // bandwidth cap on bytes actually sent. Responses are gzipped at origin.
  app.use(["/v1", "/mcp"], gzipJson);
  const keyCache = new Map(), negCache = new Map(), keyFlights = new Map(), minute = new Map(), ipMinute = new Map(), dayMem = new Map(), monthMem = new Map(), bytesMem = new Map();
  // Hard caps (scale hardening): these maps are keyed by caller-controlled
  // values, so without a bound, spraying unique well-formed keys / source
  // IPs grows process memory until OOM. Negative (unknown-key) entries get
  // their own smaller cache so a spray cannot evict real clients; evicting
  // a real key is safe because its counters re-base from the persistent
  // totals + queued usage on the next refresh (pendingApiUsage below).
  const MAX_CACHED_KEYS = 20000, MAX_NEGATIVE_KEYS = 2000, MAX_IP_WINDOWS = 50000;
  const dropKeyState = (k) => { dayMem.delete(k); monthMem.delete(k); bytesMem.delete(k); minute.delete(k); };
  const creditEffectiveAt = env.PLAN_CREDIT_EFFECTIVE_AT || PLAN_CREDIT_EFFECTIVE_AT;
  setInterval(() => { for (const k of dayMem.keys()) if (!keyCache.has(k)) { dayMem.delete(k); monthMem.delete(k); bytesMem.delete(k); } for (const [k, v] of minute) if (!v.length || Date.now() - v[v.length - 1][0] > 120000) minute.delete(k); for (const [k, v] of ipMinute) if (!v.length || Date.now() - v[v.length - 1][0] > 120000) ipMinute.delete(k); }, 3600 * 1000).unref?.(); // housekeeping must not keep the process alive
  async function requireKey(req, res, next) {
    const key = String(req.headers["x-api-key"] || "");
    if (!/^gp_[0-9a-f]{36}$/.test(key)) return apiKeyUnauthorized(res, "missing_or_invalid_api_key", "missing or invalid x-api-key");
    let c = keyCache.get(key) || negCache.get(key);
    if (c) { touchEntry(keyCache, key); touchEntry(negCache, key); }
    // 15-minute key snapshot (database cadence): admin approve/reject/
    // disable/payment clear this cache in-process, and expiry is checked
    // against the cached row on every request, so the longer TTL only
    // delays seeing out-of-band database edits. Per-request API usage
    // (hits + weighted credits + response bytes) is batched in db.js;
    // pendingApiUsage keeps the re-based counters exact. approved_at is
    // part of the snapshot: effectiveLimits needs it for grandfathering.
    if (!c || Date.now() - c.t > 15 * 60 * 1000) {
      // Pre-auth spray guard: an uncached well-formed key costs a DB
      // SELECT, and the negative cache is bounded (2k), so cycling
      // >2k distinct keys made every request a miss = 1 SELECT each,
      // unauthenticated, against a 5-connection pool. Count uncached
      // misses per IP before touching the DB; cached/stale-known keys
      // never hit this branch, so legit traffic is unaffected.
      if (!c && limited(clientIp(req), "v1-key-miss", 600, 60000)) return res.status(429).json({ error: "too many requests" });
      // Singleflight: concurrent misses for the same key share one
      // refresh instead of each running the SELECT (+ api_hits sum).
      let flight = keyFlights.get(key);
      if (!flight) { flight = refreshKey(key).finally(() => keyFlights.delete(key)); keyFlights.set(key, flight); }
      c = await flight;
    }
    async function refreshKey(key) {
      const r = sqlImpl ? await sqlImpl`SELECT id, plan, scopes, status, expires_at, approved_at FROM api_clients WHERE api_key = ${key}`.catch(() => []) : [];
      const row = r[0] || null;
      // Day/month credit + byte totals are enforced in memory but re-based
      // on the persistent api_hits totals at every refresh, so a restart
      // can no longer reset them.
      let dayBase = 0, monthBase = 0, bytesBase = 0;
      if (row && sqlImpl) {
        const h = await sqlImpl`SELECT COALESCE(sum(credits) FILTER (WHERE day = CURRENT_DATE), 0)::bigint AS d, COALESCE(sum(credits), 0)::bigint AS m, COALESCE(sum(bytes), 0)::bigint AS b FROM api_hits WHERE client_id = ${row.id} AND day >= date_trunc('month', CURRENT_DATE)::date`.catch(() => []);
        if (h.length) { dayBase = Number(h[0].d); monthBase = Number(h[0].m); bytesBase = Number(h[0].b); }
      }
      if (row) {
        // Queued-but-unflushed usage is not in api_hits yet: add it back
        // (credits for the day/month caps, bytes for the bandwidth cap)
        // or batching would undercount until the next window flush.
        const today = new Date().toISOString().slice(0, 10);
        dayBase += pendingApiUsage(row.id, today).credits;
        const monthPending = pendingApiUsage(row.id, today.slice(0, 8) + "01");
        monthBase += monthPending.credits;
        bytesBase += monthPending.bytes;
      }
      const c = { t: Date.now(), row, dayBase, monthBase, bytesBase };
      if (row) {
        negCache.delete(key);
        boundedSet(keyCache, key, c, MAX_CACHED_KEYS, dropKeyState);
        dayMem.set(key, 0); monthMem.set(key, 0); bytesMem.set(key, 0);
      } else {
        // Unknown key: cache the negative answer briefly (same 15-min TTL)
        // in its own bounded cache, with no companion counter state.
        if (keyCache.delete(key)) dropKeyState(key);
        boundedSet(negCache, key, c, MAX_NEGATIVE_KEYS);
      }
      return c;
    }
    const row = c.row;
    if (!row || row.status !== "approved" || (row.expires_at && new Date(row.expires_at) < new Date())) return apiKeyUnauthorized(res, "api_key_not_active", "key not active (pending, expired or disabled)");
    const p = effectiveLimits(row.plan, row.approved_at, creditEffectiveAt);
    // Grandfathered paid keys keep legacy 1-per-request counting until
    // renewal (plans.js) — weighted credits must not downgrade them.
    const cost = p.grandfathered ? 1 : creditCostFor(req.path, req.body);
    const now0 = Date.now(), ip = clientIp(req) || "unknown";
    const m = pruneWindow(minute.get(key), now0), im = pruneWindow(ipMinute.get(ip), now0);
    const used = { day: (c.dayBase || 0) + (dayMem.get(key) || 0), month: (c.monthBase || 0) + (monthMem.get(key) || 0), monthBytes: (c.bytesBase || 0) + (bytesMem.get(key) || 0) };
    const verdict = checkCaps({ limits: p, cost, minuteUsed: windowSum(m, now0), ipMinuteUsed: windowSum(im, now0), used });
    if (!verdict.ok) { boundedSet(minute, key, m, MAX_CACHED_KEYS); boundedSet(ipMinute, ip, im, MAX_IP_WINDOWS); return res.status(429).json({ error: verdict.error, limitScope: verdict.scope }); }
    m.push([now0, cost]); boundedSet(minute, key, m, MAX_CACHED_KEYS);
    im.push([now0, cost]); boundedSet(ipMinute, ip, im, MAX_IP_WINDOWS);
    dayMem.set(key, (dayMem.get(key) || 0) + cost);
    monthMem.set(key, (monthMem.get(key) || 0) + cost);
    req.onApiBytes = (n) => { bytesMem.set(key, (bytesMem.get(key) || 0) + n); recordApiBytes(row.id, n).catch(() => {}); };
    const bwCap = p.bandwidthMB ? p.bandwidthMB * 1024 * 1024 : null;
    res.set({ "X-Plan": p.name, "X-Credits-Cost": String(cost),
      "X-RateLimit-Limit-Day": String(p.daily), "X-RateLimit-Remaining-Day": String(Math.max(0, p.daily - used.day - cost)),
      "X-RateLimit-Limit-Month": String(p.monthly), "X-RateLimit-Remaining-Month": String(Math.max(0, p.monthly - used.month - cost)),
      ...(bwCap ? { "X-Bandwidth-Limit-Month": String(bwCap), "X-Bandwidth-Remaining-Month": String(Math.max(0, bwCap - used.monthBytes)) } : {}),
      "Cache-Control": `private, max-age=${p.freshnessSec}` });
    req.apiClient = { ...row, p, cost, used: used.day + cost, usedMonth: used.month + cost, usedBytesMonth: used.monthBytes };
    recordApiHit(row.id, cost).catch(() => {});
    next();
  }
  // Shared-snapshot cache: identical queries inside the TTL ride the one
  // in-memory snapshot the website polls (getOverviewBody/getRates) — see
  // snapshot-cache.js. requireKey has already run (auth/plan/limits are
  // never cached); keys carry plan+scopes+query, never the API key.
  const snap = new SnapshotCache();
  const scopeKey = (req) => [...req.apiClient.scopes].sort().join(",");
  const priceTtl = (req) => Math.min(10000, (req.apiClient.p.freshnessSec || 60) * 1000);
  app.get("/v1/overview", requireKey, async (req, res) => {
    return serveSnapshot(snap, req, res, `ov|${req.apiClient.plan}|${scopeKey(req)}`, priceTtl(req), async () => {
      const body = await getOverview(), items = {};
      for (const [sym, v] of Object.entries(body.items)) if (BY_SYM[sym] && inScope(req.apiClient.scopes, BY_SYM[sym])) items[sym] = v;
      return { updated: body.updated, plan: req.apiClient.plan, items };
    });
  });
  app.get("/v1/chart/:sym", requireKey, async (req, res) => {
    const sym = String(req.params.sym).toUpperCase(), c = BY_SYM[sym];
    if (!c) return res.status(404).json({ error: "unknown symbol" });
    if (!inScope(req.apiClient.scopes, c)) return res.status(403).json({ error: "symbol not included in your key scope" });
    const days = Math.min(3650, Math.max(1, Number(req.query.days) || 365)), maxPts = Math.min(1500, Number(req.query.points) || 400);
    // Daily history moves once a day: identical chart queries share one
    // DB read + serialisation for 5 minutes.
    return serveSnapshot(snap, req, res, `chart|${sym}|${days}|${maxPts}`, 300000, async () => {
      let rows = (await dailyHistory(sym, days)) || [];
      if (rows.length > maxPts) { const step = rows.length / maxPts; rows = rows.filter((_, i) => Math.floor(i % step) === 0 || i === rows.length - 1); }
      return { symbol: sym, kind: c.kind, data: rows.map(({ date, value, open, high, low }) => ({ date, value, open, high, low })) };
    });
  });
  // Neutral source (owner rule) is baked into the snapshot body itself,
  // so the cached payload can never carry the upstream host name. Both
  // routes share the one "rates" snapshot entry; each builder states the
  // neutral source explicitly (check-source-names counts the surfaces).
  app.get("/v1/rates", requireKey, (req, res) => serveSnapshot(snap, req, res, "rates", 60000, async () => {
    const r = getRates();
    if (!r.updated) throw { status: 503, error: "rates not ready" };
    return { ...r, source: "Radar Price" };
  }));
  // Same payload under the name developers look for first: the full
  // 166-currency USD basket, same key gate and plan limits as /v1/rates.
  app.get("/v1/currencies", requireKey, (req, res) => serveSnapshot(snap, req, res, "rates", 60000, async () => {
    const r = getRates();
    if (!r.updated) throw { status: 503, error: "rates not ready" };
    return { ...r, source: "Radar Price" };
  }));
  app.get("/v1/symbols", requireKey, (req, res) => serveSnapshot(snap, req, res, `symbols|${scopeKey(req)}`, 3600000, async () => ({ symbols: CATALOG.map((c) => ({ symbol: c.sym, name: c.name, kind: c.kind, inScope: inScope(req.apiClient.scopes, c) })) })));
  app.get("/v1/usage", requireKey, (req, res) => res.json({ plan: req.apiClient.plan, scopes: req.apiClient.scopes, unit: "credits", creditCosts: CREDIT_COSTS, grandfathered: !!req.apiClient.p.grandfathered, usedToday: req.apiClient.used, dailyBurstLimit: req.apiClient.p.daily, usedThisMonth: req.apiClient.usedMonth, monthlyLimit: req.apiClient.p.monthly || null, perMinute: req.apiClient.p.perMin, bandwidthUsedBytesThisMonth: req.apiClient.usedBytesMonth, bandwidthLimitMB: req.apiClient.p.bandwidthMB, expiresAt: req.apiClient.expires_at }));
  app.get("/v1/price/:sym", requireKey, async (req, res) => {
    const sym = String(req.params.sym).toUpperCase(), c = BY_SYM[sym];
    if (!c) return res.status(404).json({ error: "unknown symbol" });
    if (!inScope(req.apiClient.scopes, c)) return res.status(403).json({ error: "symbol not included in your key scope" });
    const unit = String(req.query.unit || ""), cur = String(req.query.currency || "").toUpperCase();
    return serveSnapshot(snap, req, res, `price|${sym}|${unit}|${cur}`, priceTtl(req), async () => {
      const body = await getOverview(), v = body.items[sym];
      if (!v || v.price == null) throw { status: 503, error: `no price available for ${sym}` };
      const out = { symbol: sym, kind: c.kind, updated: body.updated, ...v };
      if (unit) { const p = priceInUnit(v.price, c, unit); if (p == null) throw { status: 400, error: `${sym} has no unit ${unit}` }; out.pricePerUnit = { unit, price: p, currency: "USD" }; }
      if (cur && cur !== "USD") {
        const r = getRates();
        if (!r.updated) throw { status: 503, error: "rates not ready" };
        try { const cv = convertCurrencyAmount(v.price, "USD", cur, r.rates); out.priceInCurrency = { currency: cur, price: cv.converted, rate: cv.rate }; if (out.pricePerUnit) out.pricePerUnit = { unit, price: convertCurrencyAmount(out.pricePerUnit.price, "USD", cur, r.rates).converted, currency: cur }; }
        catch (e) { throw { status: 400, error: e.message }; }
      }
      return out;
    });
  });
  // ---- MCP (Model Context Protocol): same key gate, scopes and limits as /v1.
  // Stateless JSON-RPC over POST /mcp: initialize / ping / tools/list / tools/call.
  // Phase 9 (§9.3): the tool catalogue lives in mcp-tools.js (TOOL_DEFS) and
  // carries the plan's full read-only set — search, current + historical
  // prices, FX rates, currency + unit conversion, comparison, data-source and
  // freshness tools. Every tools/call is validated against the advertised
  // inputSchema (validateArgs) and audit-logged (client id + tool + duration
  // + outcome; never the key, never argument values). There is no write path:
  // no tool mutates state, touches the database directly or reaches an admin
  // function — handlers only read the same in-memory surfaces /v1 serves.
  const mcpText = (v) => ({ content: [{ type: "text", text: JSON.stringify(v) }] });
  const mcpErr = (code, message) => Object.assign(new Error(message), { rpc: code });
  const scopeGate = (req, sym) => {
    const c = BY_SYM[sym];
    if (!c) return `unknown symbol ${sym}`;
    if (!inScope(req.apiClient.scopes, c)) return `${sym} is not included in this key's scopes`;
    return null;
  };
  async function mcpCall(req, name, args) {
    const def = TOOL_DEFS.find((t) => t.name === name);
    if (!def) throw mcpErr(-32602, `unknown tool ${name || ""}`);
    const bad = validateArgs(def.inputSchema, args);
    if (bad) throw mcpErr(-32602, bad);
    const sym0 = args.symbol ? String(args.symbol).toUpperCase() : null;
    const gate = (s) => { const g = scopeGate(req, s); if (g) throw mcpErr(-32602, g); };
    switch (name) {
      case "list_symbols":
        return { symbols: CATALOG.map((c) => ({ symbol: c.sym, name: c.name, kind: c.kind, inScope: inScope(req.apiClient.scopes, c) })) };
      case "search_assets":
        return { query: args.query, matches: searchCatalog(CATALOG, args.query).map((c) => ({ symbol: c.sym, name: c.name, kind: c.kind, slug: c.slug, inScope: inScope(req.apiClient.scopes, c) })) };
      case "get_rates": {
        const r = getRates();
        if (!r.updated) throw mcpErr(-32000, "rates not ready");
        return { ...r, source: "Radar Price" }; // upstream host never exposed (owner rule)
      }
      case "get_prices": {
        const body = await getOverview(), items = {};
        for (const [sym, v] of Object.entries(body.items)) if (BY_SYM[sym] && inScope(req.apiClient.scopes, BY_SYM[sym])) items[sym] = v;
        return { updated: body.updated, items };
      }
      case "get_price": {
        gate(sym0);
        const body = await getOverview(), v = body.items[sym0];
        if (!v || v.price == null) throw mcpErr(-32000, `no price available for ${sym0}`);
        const out = { symbol: sym0, ...v };
        if (args.unit) {
          const p = priceInUnit(v.price, BY_SYM[sym0], args.unit);
          if (p == null) throw mcpErr(-32602, `${sym0} has no unit ${args.unit}; its units are ${(BY_SYM[sym0].units || []).map((u) => u.key).join(", ")}`);
          out.pricePerUnit = { unit: args.unit, price: p, currency: "USD" };
        }
        const cur = args.currency ? args.currency.toUpperCase() : null;
        if (cur && cur !== "USD") {
          const r = getRates();
          if (!r.updated) throw mcpErr(-32000, "rates not ready");
          try {
            const cv = convertCurrencyAmount(v.price, "USD", cur, r.rates);
            out.priceInCurrency = { currency: cur, price: cv.converted, rate: cv.rate };
            if (out.pricePerUnit) out.pricePerUnit = { unit: args.unit, price: convertCurrencyAmount(out.pricePerUnit.price, "USD", cur, r.rates).converted, currency: cur };
          } catch (e) { throw mcpErr(-32602, e.message); }
        }
        return out;
      }
      case "get_history": {
        gate(sym0);
        const days = Math.min(3650, Math.max(1, Number(args.days) || 365));
        const rows = (await dailyHistory(sym0, days)) || [];
        return { symbol: sym0, kind: BY_SYM[sym0].kind, data: rows.map(({ date, value, open, high, low }) => ({ date, value, open, high, low })) };
      }
      case "convert_currency": {
        const r = getRates();
        if (!r.updated) throw mcpErr(-32000, "rates not ready");
        try {
          const from = args.from.toUpperCase(), to = args.to.toUpperCase();
          const cv = convertCurrencyAmount(Number(args.amount), from, to, r.rates);
          return { amount: Number(args.amount), from, to, converted: cv.converted, rate: cv.rate, ratesUpdated: r.updated };
        } catch (e) { throw mcpErr(-32602, e.message); }
      }
      case "convert_units": {
        let result = null, via = "generic";
        if (sym0) {
          gate(sym0);
          result = convertCatalogQuantity(BY_SYM[sym0], Number(args.amount), args.from_unit, args.to_unit);
          if (result != null) via = "catalog";
        }
        if (result == null) {
          try { result = convertQuantity(Number(args.amount), args.from_unit, args.to_unit); }
          catch (e) { throw mcpErr(-32602, e.message); }
        }
        return { amount: Number(args.amount), from_unit: args.from_unit, to_unit: args.to_unit, converted: result, via };
      }
      case "compare_assets": {
        const syms = [...new Set(args.symbols.map((s) => String(s).toUpperCase()))];
        for (const s of syms) gate(s);
        const body = await getOverview();
        return { updated: body.updated, assets: compareRows(syms, body.items) };
      }
      case "get_source": {
        gate(sym0);
        const body = await getOverview();
        // §16 deepening: the Phase 5 registry record (the same assetSource()
        // data GET /api/sources serves) rides along as `registry`.
        return { ...sourceDescriptor(BY_SYM[sym0], body.items[sym0]), registry: registryDescriptor(assetSource(BY_SYM[sym0])) };
      }
      case "get_freshness": {
        const body = await getOverview();
        if (sym0) {
          gate(sym0);
          return { symbol: sym0, ...freshnessDescriptor(body.items[sym0], body.updated) };
        }
        const items = Object.entries(body.items).filter(([s]) => BY_SYM[s] && inScope(req.apiClient.scopes, BY_SYM[s]));
        return { updated: body.updated, total: items.length, staleCount: items.filter(([, v]) => v.stale).length, ratesUpdated: getRates().updated || null };
      }
    }
    throw mcpErr(-32602, `unknown tool ${name || ""}`);
  }
  // Phase 1 audit: GET /mcp fell through to the Express HTML 404, so AI
  // clients probing the endpoint (and the docs' own discovery flow) got
  // no protocol-shaped answer. GET now returns the same 401 JSON as a
  // keyless POST, and with a valid key a discovery document naming the
  // transport, auth header and tools — matching the developers page.
  // requireKey applies unchanged (1 credit, like initialize/tools/list).
  app.get("/mcp", requireKey, (req, res) => res.json({
    name: "radar-price", version: "1.1.0", transport: "streamable-http",
    endpoint: "https://api.radarprice.org/mcp", method: "POST",
    auth: { header: "x-api-key", docs: "https://radarprice.org/en/developers/" },
    protocol: "JSON-RPC 2.0 (initialize, ping, tools/list, tools/call)",
    tools: TOOL_DEFS.map((t) => t.name),
  }));
  app.post("/mcp", requireKey, async (req, res) => {
    const b = req.body || {}, id = b.id ?? null;
    const reply = (result) => res.json({ jsonrpc: "2.0", id, result });
    const fail = (code, message) => res.json({ jsonrpc: "2.0", id, error: { code, message } });
    try {
      if (b.method === "initialize") return reply({ protocolVersion: b.params?.protocolVersion || "2025-03-26", capabilities: { tools: {} }, serverInfo: { name: "radar-price", version: "1.1.0" }, instructions: "Read-only Radar Price market data. Tools: search and list assets, current and historical prices, FX rates, currency and unit conversion, asset comparison, data-source and freshness metadata. Prices are USD per each asset's canonical unit unless a tool converts them. Your API key's plan scopes and rate limits apply to every call." });
      if (b.method === "ping") return reply({});
      if (typeof b.method === "string" && b.method.startsWith("notifications/")) return res.status(202).end();
      if (b.method === "tools/list") return reply({ tools: TOOL_DEFS });
      if (b.method === "tools/call") {
        const t0 = Date.now(), name = b.params?.name;
        try {
          const out = await mcpCall(req, name, b.params?.arguments || {});
          console.log(JSON.stringify({ mcp_audit: 1, client: req.apiClient.id, tool: name, ms: Date.now() - t0, ok: true }));
          return reply(mcpText(out));
        } catch (e) {
          console.log(JSON.stringify({ mcp_audit: 1, client: req.apiClient.id, tool: name, ms: Date.now() - t0, ok: false }));
          return fail(e.rpc || -32000, e.message || "internal error");
        }
      }
      return fail(-32601, `method not found: ${b.method || ""}`);
    } catch (e) { console.error("mcp", e.message || e); return fail(-32000, "internal error"); }
  });
  // ---- Local retail data (Local plan): the per-country tax/duty/making/premium dataset the website renders from ----
  app.get("/v1/local", requireKey, (req, res) => {
    if (req.apiClient.plan !== "local") return res.status(403).json({ error: "local data needs the Local plan" });
    const scopes = req.apiClient.scopes, all = scopes.includes("all");
    return serveSnapshot(snap, req, res, `local|${scopeKey(req)}`, 300000, async () => ({ countries: localCoverage().filter((c) => all || scopes.includes(`cc:${c.country}`)) }));
  });
  app.get("/v1/local/:cc", requireKey, (req, res) => {
    if (req.apiClient.plan !== "local") return res.status(403).json({ error: "local data needs the Local plan" });
    const cc = String(req.params.cc).toUpperCase(), scopes = req.apiClient.scopes;
    if (!scopes.includes("all") && !scopes.includes(`cc:${cc}`)) return res.status(403).json({ error: `${cc} is not included in your key scope` });
    return serveSnapshot(snap, req, res, `local|${cc}`, 300000, async () => {
      const d = loadLocalCountry(cc);
      if (!d) throw { status: 404, error: `no local dataset for ${cc}` };
      return d;
    });
  });
  // Local-price history (Local plan): append-only observations of the
  // per-country fuel and gold-board prices, captured from the same static
  // rows the site renders (local-history.js). Same key gate, country scope
  // and plan limits as /v1/local; history is part of the Local product, so
  // it is not a free/public surface.
  app.get("/v1/local/:cc/history", requireKey, async (req, res) => {
    if (req.apiClient.plan !== "local") return res.status(403).json({ error: "local data needs the Local plan" });
    const cc = String(req.params.cc).toUpperCase(), scopes = req.apiClient.scopes;
    if (!/^[A-Z]{2}$/.test(cc)) return res.status(400).json({ error: "country must be a 2-letter code" });
    if (!scopes.includes("all") && !scopes.includes(`cc:${cc}`)) return res.status(403).json({ error: `${cc} is not included in your key scope` });
    const series = ["fuel", "gold_board", "gold_making_range"].includes(req.query.series) ? req.query.series : null;
    const field = /^[a-z0-9_:-]{1,40}$/i.test(String(req.query.field || "")) ? String(req.query.field) : null;
    const since = /^\d{4}-\d{2}-\d{2}$/.test(String(req.query.since || "")) ? String(req.query.since) : null;
    const limit = Math.min(1000, Math.max(1, Number(req.query.limit) || 200));
    try {
      return await serveSnapshot(snap, req, res, `lh|${cc}|${series}|${field}|${since}|${limit}`, 300000, async () => {
        const rows = await localHistory(sql, { country: cc, series, field, since, limit });
        if (!rows) throw { status: 503, error: "storage unavailable" };
        return { country: cc, count: rows.length, observations: rows };
      });
    } catch (e) { console.error("local history error", e.message || e); res.status(503).json({ error: "storage unavailable" }); }
  });
  // Public, keyless, and changes only on deploy: cacheable for an hour
  // (stale-while-revalidate a day) instead of hitting the origin per view.
  app.get("/v1/plans", (req, res) => { res.set("Cache-Control", "public, max-age=3600, stale-while-revalidate=86400"); res.json({ plans: PLANS, unit: "credits", creditCosts: CREDIT_COSTS, dailyIsBurst: true, creditEffectiveAt, grandfathering: "Paid keys approved before creditEffectiveAt keep legacy 1-per-request counting and the higher of the old/new caps, with no bandwidth cap, until their first renewal after that date.", categories: KINDS, providers: { card: !!(env.PAYPAL_CLIENT_ID && env.PAYPAL_CLIENT_SECRET), crypto: !!(env.NOWPAYMENTS_API_KEY && env.NOWPAYMENTS_IPN_SECRET) } }); });
}
