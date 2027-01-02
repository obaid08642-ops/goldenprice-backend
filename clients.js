// API clients: instant email-verified free keys (Phase 7) + manual admin issuance, payment-activated paid plans, scopes, rate limits, /v1, admin.
// Free activates only after email-code verification + abuse/budget guards; paid only after verified payment.
import crypto from "node:crypto";
import { sql, dailyHistory, recordApiHit, recordApiBytes, pendingApiUsage } from "./db.js";
import { PLANS, planOf, KINDS, validateScopes, normalizeScopes, inScope, CREDIT_COSTS, creditCostFor, effectiveLimits, PLAN_CREDIT_EFFECTIVE_AT } from "./plans.js";
import { checkCaps, pruneWindow, windowSum, gzipJson, boundedSet, touchEntry, readResponseBodyCapped } from "./api-limits.js";
import { TOOL_DEFS, validateArgs, searchCatalog, convertCurrencyAmount, convertQuantity, convertCatalogQuantity, priceInUnit, compareRows, sourceDescriptor, freshnessDescriptor, registryDescriptor } from "./mcp-tools.js";
import { assetSource } from "./data-sources.js";
import { LOCAL_COUNTRIES, loadLocalCountry, localCoverage } from "./local-data.js";
import { localHistory } from "./local-history.js";
import { SnapshotCache, serveSnapshot } from "./snapshot-cache.js";
import { isDisposableEmail, canonicalEmail, emailDomain, newVerifyCode, hashCode, codeMatches, ipHash, gatewayBudget, issuanceDecision } from "./instant-key.js";
import { periodOf, periodPrice, periodDays, paypalPlanEnvName, lifecycleAction, lifecycleEmail, churnSaveEffect } from "./retention.js";
import { validateWebhookUrl, newWebhookSecret, deliverWebhook, crossed } from "./webhook-alerts.js";
import { isGatewayProxied } from "./gateway/backend/gateway-sync.js";
import { hashApiKey, hashStatusToken, keyPrefix, statusTokenMatches } from "./api-key-hash.js";
import { issueInvoice, renderInvoice, invoiceConfig } from "./invoices.js";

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
// fetchImpl is injected by mountClients (tests stub the provider); the
// module-level default keeps the real global fetch in production.
const payFetchJson = async (url, opts, fetchImpl = fetch) => readPaymentJson(await fetchImpl(url, opts));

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

// Native quote currency of a catalog entry (audit D1): stocks quote in
// their listing currency (ARAMCO in SAR, CIB in EGP, TOYOTA in JPY...),
// indices quote in points and forex pairs quote a rate — neither is a
// currency amount. Everything else is USD per canonical unit. The paid
// API/MCP used to convert EVERY price from USD, so a 25 SAR stock asked
// in EGP returned 25 x USD/EGP = 1,200 EGP instead of 25/3.75 x 48 = 320,
// and an index "converted to EGP" multiplied points by the FX rate.
export function nativeCurrencyOf(entry) {
  if (!entry || entry.index || entry.kind === "index" || entry.kind === "forex") return null;
  return entry.nativeCur || "USD";
}
/** Convert one asset price into `cur` from its NATIVE currency.
 *  Returns { currency, price, rate } (rate = native->cur multiplier), or
 *  null when no currency was asked for. Throws Error with .status 400 for
 *  points/rate assets and unknown currencies, 503 when rates are absent
 *  but needed. Asking for the native currency itself needs no rates. */
export function convertPriceCurrency(entry, price, cur, rates) {
  const target = String(cur || "").toUpperCase();
  if (!target) return null;
  const native = nativeCurrencyOf(entry);
  if (!native) {
    const what = entry?.kind === "forex" ? "an exchange rate" : "points";
    throw Object.assign(new Error(`${entry?.sym || "asset"} is quoted in ${what}, not a currency, and cannot be currency-converted`), { status: 400 });
  }
  if (target === native) return { currency: target, price, rate: 1 };
  if (!rates) throw Object.assign(new Error("rates not ready"), { status: 503 });
  try {
    const cv = convertCurrencyAmount(price, native, target, rates);
    return { currency: target, price: cv.converted, rate: cv.rate };
  } catch (e) { throw Object.assign(e, { status: 400 }); }
}

/** Admin plan duration: whole days, 1..3650, else null (= no expiry).
 *  Unbounded input overflowed the ::int cast on approve (500) and made
 *  an Invalid Date on issue; fractional 0.5 truncated to 0 days in the
 *  cast, expiring the key the moment it was approved. */
export function planDays(raw) {
  const d = Math.floor(Number(raw));
  return Number.isFinite(d) && d >= 1 ? Math.min(d, 3650) : null;
}
export function mountClients({ app, okAdmin, okAdminPost, limited, clientIp, EMAIL_RE, clean, getOverview, getRates, BY_SYM, CATALOG, sendMail, sqlImpl = sql, fetchImpl = fetch }) {
  app.use(bodyParseErrorHandler);
  // Every query in this module goes through `db` (the injected sqlImpl):
  // production passes nothing and gets db.js's sql, tests pass a fake and
  // can finally exercise checkout/webhooks/status without a database.
  const db = sqlImpl;
  const payJson = (url, opts) => payFetchJson(url, opts, fetchImpl);
  const env = process.env;
  const SITE = env.SITE_URL || "https://radarprice.org", API_PUBLIC = env.API_PUBLIC_URL || "https://goldenprice-backend.onrender.com";
  const need = (res) => (db ? true : (res.status(503).json({ ok: false, error: "storage unavailable" }), false));

  // ---- instant free key: automatic after email verification ----
  // Flow: POST /api/keys {email,scopes,purpose,website(honeypot)}
  //   -> 6-digit code emailed (hash only stored, 30 min, 5 attempts)
  //   -> POST /api/keys/verify {id,token,code} -> key shown ONCE + emailed,
  //      owner notified (ALERT_EMAIL) + visible in admin dashboard.
  // Guards: honeypot, IP rate limit, disposable domains, canonical-email
  // dedupe (1 active free key per inbox), per-domain/day + per-IP/day caps,
  // global active-free cap from Cloudflare budget (instant-key.js).
  // If mail is unconfigured, falls back to manual owner approval (pending).
  const mailReady = () => !!(env.RESEND_API_KEY && env.MAIL_FROM && !/@resend\.dev/i.test(env.MAIL_FROM));
  async function freeCounts() {
    const a = await db`SELECT count(*)::int AS n FROM api_clients WHERE status = 'approved' AND plan = 'free' AND (expires_at IS NULL OR expires_at > now())`;
    const d = await db`SELECT count(*)::int AS n FROM api_clients WHERE issued_via = 'instant' AND approved_at > now() - interval '1 day'`;
    return { activeFree: a[0]?.n || 0, issuedToday: d[0]?.n || 0 };
  }
  app.post("/api/keys", async (req, res) => {
    const b = req.body || {};
    if (b.website) return res.json({ ok: true });
    if (!need(res)) return;
    if (limited(clientIp(req), "keys", 5, 24 * 3600 * 1000)) return res.status(429).json({ ok: false, error: "too many requests" });
    const email = clean(b.email, 200).toLowerCase();
    const scopes = normalizeScopes((Array.isArray(b.scopes) ? b.scopes : []).map((x) => clean(x, 40)));
    if (!EMAIL_RE.test(email)) return res.status(400).json({ ok: false, error: "invalid email" });
    if (isDisposableEmail(email)) return res.status(400).json({ ok: false, error: "disposable email addresses are not accepted — use a permanent email" });
    const bad = validateScopes("free", scopes, BY_SYM, LOCAL_COUNTRIES);
    if (bad) return res.status(400).json({ ok: false, error: bad });
    const canon = canonicalEmail(email), domain = emailDomain(email), iph = ipHash(clientIp(req));
    try {
      const dup = await db`SELECT id, status FROM api_clients WHERE canonical_email = ${canon} AND status IN ('approved','pending','pending_verification') ORDER BY id DESC LIMIT 1`;
      if (dup.length && dup[0].status === "approved") return res.status(409).json({ ok: false, error: "this email already has an active key — check your inbox or contact us to recover it" });
      // Exact suffix match, not LIKE: a caller domain carrying % or _
      // (a@%.com, a@g_ail.com) turned the pattern into a wildcard that
      // counted other domains' signups against this cap (and vice versa).
      const dom = await db`SELECT count(*)::int AS n FROM api_clients WHERE right(lower(email), ${domain.length + 1}) = ${"@" + domain} AND created_at > now() - interval '1 day'`;
      if ((dom[0]?.n || 0) >= 20) return res.status(429).json({ ok: false, error: "too many requests from this domain today" });
      const ipc = await db`SELECT count(*)::int AS n FROM api_clients WHERE signup_ip_hash = ${iph} AND created_at > now() - interval '1 day'`;
      if ((ipc[0]?.n || 0) >= 3) return res.status(429).json({ ok: false, error: "too many key requests from this connection today" });
      const budget = gatewayBudget(env);
      const decision = issuanceDecision({ ...(await freeCounts()), budget });
      if (!decision.ok) return res.status(503).json({ ok: false, error: decision.message, reason: decision.reason });
      const token = crypto.randomBytes(16).toString("hex");
      const instant = mailReady();
      const code = instant ? newVerifyCode() : null;
      const r = await db`INSERT INTO api_clients (email, canonical_email, purpose, requested_plan, requested_scopes, scopes, status, status_token_hash, verify_expires_at, signup_ip_hash, issued_via) VALUES (${email}, ${canon}, ${clean(b.purpose, 400)}, 'free', ${scopes}, ${scopes}, ${instant ? "pending_verification" : "pending"}, ${hashStatusToken(token)}, ${instant ? new Date(Date.now() + 30 * 60000) : null}, ${iph}, ${instant ? "instant" : "manual-pending"}) RETURNING id`;
      const id = r[0].id;
      if (instant) {
        await db`UPDATE api_clients SET verify_code_hash = ${hashCode(code, id)} WHERE id = ${id}`;
        const sent = await sendMail(email, "Your Radar Price API verification code", `Your verification code is: ${code}\nIt expires in 30 minutes. Enter it on the developers page to receive your free API key instantly.\nIf you did not request this, ignore this email.\n`).catch(() => false);
        if (!sent) { await db`UPDATE api_clients SET status = 'pending', issued_via = 'manual-pending' WHERE id = ${id}`; }
        else return res.json({ ok: true, id, statusToken: token, status: "pending_verification", message: "Verification code sent — enter it to get your key instantly." });
      }
      if (env.ALERT_EMAIL) sendMail(env.ALERT_EMAIL, "API key request (manual approval)", `${email}\n${clean(b.purpose, 400)}\nscopes: ${scopes.join(", ")}\nApprove in admin dashboard.`).catch(() => {});
      res.json({ ok: true, id, statusToken: token, status: "pending", message: "Request received — approval is manual right now; you will get an email." });
    } catch (e) { console.error("keys", e.message || e); res.status(500).json({ ok: false, error: "failed" }); }
  });
  app.post("/api/keys/verify", async (req, res) => {
    if (limited(clientIp(req), "keys-verify", 20, 3600 * 1000)) return res.status(429).json({ ok: false, error: "too many attempts" });
    if (!need(res)) return;
    const id = Number(req.body?.id), token = clean(req.body?.token, 64), code = clean(req.body?.code, 10);
    const rows = id ? await db`SELECT id, email, status, scopes, verify_code_hash, verify_expires_at, verify_attempts, status_token, status_token_hash FROM api_clients WHERE id = ${id} AND (status_token_hash = ${hashStatusToken(token)} OR status_token = ${token})`.catch(() => []) : [];
    if (!rows.length) return res.status(404).json({ ok: false, error: "not found" });
    const c = rows[0];
    if (c.status !== "pending_verification") return res.status(409).json({ ok: false, error: `status is ${c.status}` });
    if (!c.verify_expires_at || new Date(c.verify_expires_at) < new Date()) return res.status(410).json({ ok: false, error: "code expired — request a new key" });
    // Claim the attempt atomically BEFORE checking the code: the old
    // read-then-increment let N parallel guesses all read attempts<5
    // and each get a free try at the 6-digit code (the requester holds
    // id+token even for an inbox they do not own). Max 5 tries total.
    const claim = await db`UPDATE api_clients SET verify_attempts = verify_attempts + 1 WHERE id = ${id} AND status = 'pending_verification' AND verify_attempts < 5 RETURNING verify_attempts`.catch(() => []);
    if (!claim.length) return res.status(429).json({ ok: false, error: "too many wrong codes — request a new key" });
    if (!codeMatches(code, id, c.verify_code_hash)) {
      return res.status(400).json({ ok: false, error: "wrong code" });
    }
    const decision = issuanceDecision({ ...(await freeCounts()), budget: gatewayBudget(env) });
    if (!decision.ok) return res.status(503).json({ ok: false, error: decision.message, reason: decision.reason });
    const key = newKey();
    // One active free key per canonical inbox (post-962 audit): the
    // /api/keys dup check is read-then-insert, so parallel requests
    // created two pending rows for one inbox and both verified into
    // two free keys. NOT EXISTS stops the sequential second verify;
    // the partial unique index (db.js) is the concurrency backstop —
    // its violation lands here as the same honest 409, never a 500.
    let r;
    try {
      r = await db`UPDATE api_clients SET status = 'approved', plan = 'free', approved_at = now(), email_verified_at = now(), verify_code_hash = NULL, api_key = NULL, api_key_hash = ${hashApiKey(key)}, api_key_prefix = ${keyPrefix(key)}, key_shown_at = now() WHERE id = ${id} AND status = 'pending_verification' AND NOT EXISTS (SELECT 1 FROM api_clients o WHERE o.id <> api_clients.id AND o.status = 'approved' AND o.plan = 'free' AND o.canonical_email IS NOT NULL AND o.canonical_email = api_clients.canonical_email) RETURNING email`;
    } catch (e) {
      if (/unique|duplicate/i.test(e.message || "")) return res.status(409).json({ ok: false, error: "this email already has an active key" });
      console.error("keys verify", e.message || e);
      return res.status(500).json({ ok: false, error: "failed" });
    }
    if (!r.length) return res.status(409).json({ ok: false, error: "already issued or this email already has an active key" });
    keyCache.clear(); negCache.clear();
    sendMail(c.email, "Your Radar Price free API key", `Your free API key:\n${key}\n\nBase URL: https://api.radarprice.org\nHeader: x-api-key: ${key}\nDocs: ${SITE}/en/developers/\nKeep it secret. Limits: ${PLANS.free.monthly} credits/month.\n`).catch(() => {});
    if (env.ALERT_EMAIL) sendMail(env.ALERT_EMAIL, "New free API key issued (instant)", `${c.email} verified and received a free key automatically.\nScopes: ${(c.scopes || []).join(", ")}\nSee admin dashboard > API clients for counts/usage; disable there anytime.`).catch(() => {});
    res.set("Cache-Control", "no-store");
    res.json({ ok: true, status: "approved", key, message: "Save this key now — shown once here and emailed to you." });
  });
  // Status token travels in the POST body, never the URL query (query
  // strings land in access logs, proxies and browser history). The old
  // GET form answers 405 with the migration hint instead of accepting it.
  app.get("/api/keys/status", (req, res) => res.status(405).json({ ok: false, error: "use POST /api/keys/status with {id, token} in the body" }));
  app.post("/api/keys/status", async (req, res) => {
    if (limited(clientIp(req), "keys-status", 30, 15 * 60 * 1000)) return res.status(429).json({ ok: false, error: "too many requests" });
    if (!need(res)) return;
    const id = Number(req.body?.id), token = clean(req.body?.token, 64);
    const r = id ? await db`SELECT status, plan, scopes, api_key, api_key_hash, api_key_prefix, expires_at, note, key_shown_at, status_token, status_token_hash FROM api_clients WHERE id = ${id} AND (status_token_hash = ${hashStatusToken(token)} OR status_token = ${token})`.catch(() => []) : [];
    if (!r.length || !statusTokenMatches(token, r[0])) return res.status(404).json({ ok: false, error: "not found" });
    const c = r[0];
    // Keys are hashed at rest (Phase 10): status can never re-reveal one.
    // Legacy plaintext rows not yet migrated still reveal exactly once.
    let key;
    if (c.status === "approved" && c.api_key && !c.key_shown_at) {
      key = c.api_key;
      await db`UPDATE api_clients SET key_shown_at = now(), api_key_hash = COALESCE(api_key_hash, ${hashApiKey(c.api_key)}), api_key_prefix = COALESCE(api_key_prefix, ${keyPrefix(c.api_key)}), api_key = NULL WHERE id = ${id}`.catch(() => {});
    }
    res.set("Cache-Control", "no-store");
    res.json({ ok: true, status: c.status, plan: c.plan, scopes: c.scopes, expiresAt: c.expires_at, note: c.status === "rejected" ? c.note : undefined, key, keyPrefix: c.api_key_prefix || undefined, keyAlreadyShown: c.status === "approved" && !key });
  });
  // Self-service rotation (status-token authenticated): new key shown
  // once + emailed; previous key stays valid for a grace window
  // (KEY_ROTATION_GRACE_HOURS, default 24) so deployed clients can swap.
  app.post("/api/keys/rotate", async (req, res) => {
    if (limited(clientIp(req), "keys-rotate", 5, 3600 * 1000)) return res.status(429).json({ ok: false, error: "too many requests" });
    if (!need(res)) return;
    const id = Number(req.body?.id), token = clean(req.body?.token, 64);
    const r = id ? await db`SELECT id, email, status, api_key, api_key_hash, status_token, status_token_hash FROM api_clients WHERE id = ${id} AND (status_token_hash = ${hashStatusToken(token)} OR status_token = ${token})`.catch(() => []) : [];
    if (!r.length || !statusTokenMatches(token, r[0])) return res.status(404).json({ ok: false, error: "not found" });
    if (r[0].status !== "approved") return res.status(409).json({ ok: false, error: `status is ${r[0].status}` });
    const out = await rotateKey(r[0]);
    if (!out) return res.status(409).json({ ok: false, error: "key changed concurrently — retry" });
    res.set("Cache-Control", "no-store");
    res.json({ ok: true, key: out.key, keyPrefix: keyPrefix(out.key), prevValidUntil: out.prevValidUntil, message: "Save this key now — shown once here and emailed. The previous key works until prevValidUntil." });
  });

  // Conditional on the row still being approved AND still holding the
  // key we read (post-962 audit): admin rotate had no status check, so
  // rotating a revoked/disabled row minted + emailed a fresh key that
  // silently became valid on any later re-approve; and two parallel
  // rotations both read the same prev key, so the first new key was
  // overwritten with no grace window at all. Returns null on conflict.
  async function rotateKey(row) {
    const key = newKey();
    const graceH = Math.max(0, Number(env.KEY_ROTATION_GRACE_HOURS ?? 24) || 0);
    const prevHash = row.api_key_hash || (row.api_key ? hashApiKey(row.api_key) : null);
    const prevValidUntil = prevHash && graceH ? new Date(Date.now() + graceH * 3600 * 1000) : null;
    const done = await db`UPDATE api_clients SET api_key = NULL, api_key_hash = ${hashApiKey(key)}, api_key_prefix = ${keyPrefix(key)},
      prev_api_key_hash = ${prevValidUntil ? prevHash : null}, prev_expires_at = ${prevValidUntil},
      key_rotated_at = now(), key_shown_at = now() WHERE id = ${row.id} AND status = 'approved'
      AND api_key_hash IS NOT DISTINCT FROM ${row.api_key_hash || null}
      AND api_key IS NOT DISTINCT FROM ${row.api_key || null} RETURNING id`;
    if (!done.length) return null;
    keyCache.clear(); negCache.clear();
    if (row.email) sendMail(row.email, "Your Radar Price API key was rotated", `Your new API key:\n${key}\n\nThe previous key ${prevValidUntil ? `stays valid until ${prevValidUntil.toISOString()}` : "is now invalid"}.\nDocs: ${SITE}/en/developers/\n`).catch(() => {});
    return { key, prevValidUntil };
  }
  // ---- admin ----
  const adm = (fn) => async (req, res) => { if (!okAdmin(req)) return res.status(401).json({ error: "unauthorized" }); if (!need(res)) return; try { await fn(req, res); } catch (e) { console.error("admin clients error", e.message || e); res.status(500).json({ error: "failed" }); } };
  // Mutations go through okAdminPost: with ADMIN_MFA_REQUIRED=1 the raw
  // token alone must not approve/issue/revoke keys (this module only
  // received okAdmin, so every client mutation bypassed the MFA gate
  // server.js enforces on its own admin POSTs). Reads stay on okAdmin.
  const admPost = (fn) => async (req, res) => { if (!(okAdminPost || okAdmin)(req)) return res.status(401).json({ error: "unauthorized" }); if (!need(res)) return; try { await fn(req, res); } catch (e) { console.error("admin clients error", e.message || e); res.status(500).json({ error: "failed" }); } };
  app.get("/api/admin/clients", adm(async (req, res) => {
    const st = clean(req.query.status, 20);
    const rows = st && st !== "all" ? await db`SELECT id, email, purpose, requested_plan, requested_scopes, status, plan, scopes, created_at, approved_at, expires_at, provider, note, (api_key_hash IS NOT NULL OR api_key IS NOT NULL) AS has_key, api_key_prefix, key_rotated_at, issued_via, email_verified_at, COALESCE((SELECT sum(hits) FROM api_hits h WHERE h.client_id = api_clients.id AND h.day > CURRENT_DATE - 30),0)::int AS hits30, COALESCE((SELECT sum(credits) FROM api_hits h WHERE h.client_id = api_clients.id AND h.day > CURRENT_DATE - 30),0)::int AS credits30 FROM api_clients WHERE status = ${st} ORDER BY id DESC LIMIT 200`
      : await db`SELECT id, email, purpose, requested_plan, requested_scopes, status, plan, scopes, created_at, approved_at, expires_at, provider, note, (api_key_hash IS NOT NULL OR api_key IS NOT NULL) AS has_key, api_key_prefix, key_rotated_at, issued_via, email_verified_at, COALESCE((SELECT sum(hits) FROM api_hits h WHERE h.client_id = api_clients.id AND h.day > CURRENT_DATE - 30),0)::int AS hits30, COALESCE((SELECT sum(credits) FROM api_hits h WHERE h.client_id = api_clients.id AND h.day > CURRENT_DATE - 30),0)::int AS credits30 FROM api_clients ORDER BY id DESC LIMIT 200`;
    // overview for the admin: what is active, what is about to expire, expected monthly income (list prices of active paid plans)
    const act = await db`SELECT plan, expires_at FROM api_clients WHERE status = 'approved' AND (expires_at IS NULL OR expires_at > now())`;
    const soon = Date.now() + 7 * 864e5;
    const summary = { activeFree: act.filter((a) => a.plan === "free").length, activePaid: act.filter((a) => a.plan !== "free").length,
      expiringSoon: act.filter((a) => a.plan !== "free" && a.expires_at && new Date(a.expires_at).getTime() < soon).length,
      expired: (await db`SELECT count(*)::int AS n FROM api_clients WHERE status = 'expired' OR (status = 'approved' AND expires_at <= now())`)[0].n,
      pending: (await db`SELECT count(*)::int AS n FROM api_clients WHERE status = 'pending'`)[0].n,
      monthlyListPriceUsd: act.reduce((t, a) => t + (PLANS[a.plan]?.price || 0), 0) };
    summary.byPlan = Object.fromEntries(Object.keys(PLANS).map((k) => [k, act.filter((a) => a.plan === k).length]));
    summary.byStatus = Object.fromEntries((await db`SELECT status, count(*)::int AS n FROM api_clients GROUP BY status`).map((r) => [r.status, r.n]));
    summary.totalSubscribers = act.length;
    summary.budget = { ...gatewayBudget(env), ...(await freeCounts()) };
    res.json({ clients: rows, plans: PLANS, summary });
  }));
  app.post("/api/admin/clients/:id/approve", admPost(async (req, res) => {
    const id = Number(req.params.id), plan = planOf(req.body?.plan) ? req.body.plan : "free";
    const scopes = normalizeScopes((Array.isArray(req.body?.scopes) ? req.body.scopes : []).map((s) => clean(s, 40)));
    const bad = validateScopes(plan, scopes, BY_SYM, LOCAL_COUNTRIES);
    if (bad) return res.status(400).json({ error: bad });
    const days = planDays(req.body?.days);
    const cur = (await db`SELECT email, api_key, api_key_hash FROM api_clients WHERE id = ${id}`)[0];
    if (!cur) return res.status(404).json({ error: "not found" });
    const fresh = cur.api_key_hash || cur.api_key ? null : newKey();
    await db`UPDATE api_clients SET status = 'approved', plan = ${plan}, scopes = ${scopes}, approved_at = now(), expires_at = ${days ? db`now() + (${days}::int * interval '1 day')` : null}, api_key = NULL, api_key_hash = COALESCE(api_key_hash, ${fresh ? hashApiKey(fresh) : (cur.api_key ? hashApiKey(cur.api_key) : null)}), api_key_prefix = COALESCE(api_key_prefix, ${fresh ? keyPrefix(fresh) : (cur.api_key ? keyPrefix(cur.api_key) : null)}) WHERE id = ${id}`;
    keyCache.clear(); negCache.clear();
    if (env.RESEND_API_KEY) sendMail(cur.email, "Your API key is ready", fresh ? `Your ${PLANS[plan].name} API key:\n${fresh}\n\nBase URL: https://api.radarprice.org\nHeader: x-api-key: ${fresh}\n` : `Your ${PLANS[plan].name} API plan is approved. Your existing key stays valid; rotate it from the developers page if you lost it.\n`).catch(() => {});
    res.json({ ok: true, key: fresh, keyAlreadyIssued: !fresh });
  }));
  app.post("/api/admin/clients/:id/rotate", admPost(async (req, res) => {
    const row = (await db`SELECT id, email, status, api_key, api_key_hash FROM api_clients WHERE id = ${Number(req.params.id)}`)[0];
    if (!row) return res.status(404).json({ error: "not found" });
    if (row.status !== "approved") return res.status(409).json({ error: `status is ${row.status} — approve first, then rotate` });
    const out = await rotateKey(row);
    if (!out) return res.status(409).json({ error: "key changed concurrently — retry" });
    res.json({ ok: true, key: out.key, keyPrefix: keyPrefix(out.key), prevValidUntil: out.prevValidUntil });
  }));
  app.post("/api/admin/clients/:id/reject", admPost(async (req, res) => { await db`UPDATE api_clients SET status = 'rejected', note = ${clean(req.body?.note, 300)} WHERE id = ${Number(req.params.id)}`; keyCache.clear(); negCache.clear(); res.json({ ok: true }); }));
  app.post("/api/admin/clients/:id/disable", admPost(async (req, res) => { await db`UPDATE api_clients SET status = 'disabled', note = ${clean(req.body?.note, 300)} WHERE id = ${Number(req.params.id)}`; keyCache.clear(); negCache.clear(); res.json({ ok: true }); }));
  app.post("/api/admin/clients/:id/suspend", admPost(async (req, res) => { await db`UPDATE api_clients SET status = 'disabled', note = ${clean(req.body?.note || "suspended by owner", 300)} WHERE id = ${Number(req.params.id)}`; keyCache.clear(); negCache.clear(); res.json({ ok: true, status: "disabled" }); }));
  app.post("/api/admin/clients/:id/revoke", admPost(async (req, res) => { await db`UPDATE api_clients SET status = 'revoked', api_key = NULL, api_key_hash = NULL, prev_api_key_hash = NULL, prev_expires_at = NULL, note = ${clean(req.body?.note || "revoked by owner", 300)} WHERE id = ${Number(req.params.id)}`; keyCache.clear(); negCache.clear(); res.json({ ok: true, status: "revoked" }); }));
  // Manual issuance by owner: create key for any email/plan, optionally email it.
  app.post("/api/admin/clients/issue", admPost(async (req, res) => {
    const email = clean(req.body?.email, 200).toLowerCase(), plan = planOf(req.body?.plan) ? req.body.plan : "free";
    const scopes = normalizeScopes((Array.isArray(req.body?.scopes) ? req.body.scopes : []).map((x) => clean(x, 40)));
    if (!EMAIL_RE.test(email)) return res.status(400).json({ error: "invalid email" });
    const bad = validateScopes(plan, scopes, BY_SYM, LOCAL_COUNTRIES);
    if (bad) return res.status(400).json({ error: bad });
    const days = planDays(req.body?.days);
    const key = newKey(), token = crypto.randomBytes(16).toString("hex");
    const r = await db`INSERT INTO api_clients (email, canonical_email, purpose, requested_plan, requested_scopes, scopes, status, plan, status_token_hash, api_key_hash, api_key_prefix, approved_at, email_verified_at, issued_via, expires_at) VALUES (${email}, ${canonicalEmail(email)}, ${clean(req.body?.purpose, 400)}, ${plan}, ${scopes}, ${scopes}, 'approved', ${plan}, ${hashStatusToken(token)}, ${hashApiKey(key)}, ${keyPrefix(key)}, now(), now(), 'manual-admin', ${days ? new Date(Date.now() + days * 864e5) : null}) RETURNING id`;
    keyCache.clear(); negCache.clear();
    let emailed = false;
    if (req.body?.sendEmail !== false) emailed = await sendMail(email, "Your Radar Price API key", `Your ${PLANS[plan].name} API key:\n${key}\n\nBase URL: https://api.radarprice.org\nHeader: x-api-key: ${key}\nDocs: ${SITE}/en/developers/\n`).catch(() => false);
    res.json({ ok: true, id: r[0].id, key, emailed, message: emailed ? "Key created and emailed; also shown once here." : "Key created; email not sent — copy it now and send it yourself." });
  }));


  // ---- invoices (Phase 10): owner of the row (id + status token) or admin ----
  const invoiceAuth = async (req) => {
    const id = Number(req.query.id), token = clean(req.query.token, 64);
    if (!id || !token) return null;
    const r = await db`SELECT id, status_token, status_token_hash FROM api_clients WHERE id = ${id} AND (status_token_hash = ${hashStatusToken(token)} OR status_token = ${token})`.catch(() => []);
    if (r.length && !statusTokenMatches(token, r[0])) return null;
    return r.length ? id : null;
  };
  app.get("/api/billing/invoices", async (req, res) => {
    if (!need(res)) return;
    const clientId = await invoiceAuth(req);
    if (!clientId) return res.status(401).json({ ok: false, error: "invalid id or token" });
    const rows = await db`SELECT number, kind, plan, period, amount, currency, net, vat, vat_rate_pct, vat_mode, issued_at FROM invoices WHERE client_id = ${clientId} ORDER BY id DESC LIMIT 100`.catch(() => []);
    res.json({ ok: true, invoices: rows, vatConfigured: invoiceConfig(env).vatMode !== "none" });
  });
  app.get("/api/billing/invoices/:number", async (req, res) => {
    if (!need(res)) return;
    const clientId = await invoiceAuth(req);
    if (!clientId) return res.status(401).json({ ok: false, error: "invalid id or token" });
    const rows = await db`SELECT * FROM invoices WHERE number = ${clean(req.params.number, 40)} AND client_id = ${clientId}`.catch(() => []);
    if (!rows.length) return res.status(404).json({ ok: false, error: "invoice not found" });
    const { html, text } = renderInvoice(rows[0], invoiceConfig(env));
    if (req.query.format === "text") { res.set("Content-Type", "text/plain; charset=utf-8"); return res.send(text); }
    res.set("Content-Type", "text/html; charset=utf-8");
    res.set("Content-Disposition", `attachment; filename="${rows[0].number}.html"`);
    res.send(html);
  });
  app.get("/api/admin/invoices", adm(async (req, res) => {
    const rows = await db`SELECT number, kind, client_id, email, plan, period, provider, amount, currency, net, vat, issued_at FROM invoices ORDER BY id DESC LIMIT 200`.catch(() => []);
    res.json({ ok: true, invoices: rows, config: { ...invoiceConfig(env), sellerAddress: undefined } });
  }));

  // ---- paid plans: checkout + verified webhooks ----
  async function activate(id, plan, until, provider, ref) {
    const cur = (await db`SELECT email, api_key, api_key_hash FROM api_clients WHERE id = ${id}`)[0];
    if (!cur) return;
    const fresh = cur.api_key_hash || cur.api_key ? null : newKey();
    await db`UPDATE api_clients SET status = 'approved', plan = ${plan}, scopes = requested_scopes, approved_at = now(), expires_at = ${until}, provider = ${provider}, provider_ref = ${ref}, api_key = NULL, api_key_hash = COALESCE(api_key_hash, ${fresh ? hashApiKey(fresh) : (cur.api_key ? hashApiKey(cur.api_key) : null)}), api_key_prefix = COALESCE(api_key_prefix, ${fresh ? keyPrefix(fresh) : (cur.api_key ? keyPrefix(cur.api_key) : null)}) WHERE id = ${id}`;
    keyCache.clear(); negCache.clear();
    if (env.RESEND_API_KEY) sendMail(cur.email, "Your API plan is active", fresh ? `Thank you. Your ${PLANS[plan].name} plan is active.\nYour API key:\n${fresh}\n\nBase URL: https://api.radarprice.org\nHeader: x-api-key: ${fresh}\n` : `Thank you. Your ${PLANS[plan].name} plan is active. Your existing key stays valid; rotate it from the developers page if you lost it.\n`).catch(() => {});
  }
  // Payment-events ledger (audit H7): idempotency used to be the single
  // provider_ref column, which remembers only the LAST payment — replaying
  // an older validly-signed webhook after a renewal extended +30 days
  // again. Every provider event (capture / refund / chargeback / crypto
  // finished / refunded) is now claimed exactly once by
  // UNIQUE(provider, event_ref); a replay, a webhook retry, and the
  // capture-on-return + webhook pair for the same capture all collide on
  // the same row and only the first applies. db.js initDb owns the DDL;
  // the lazy CREATE IF NOT EXISTS below stays as a harmless guard for a
  // database initDb has not reached yet (or a test double).
  let ledgerReady = null;
  const ensureLedger = () => (ledgerReady ??= db`CREATE TABLE IF NOT EXISTS payment_events (
    id SERIAL PRIMARY KEY, provider TEXT NOT NULL, event_ref TEXT NOT NULL,
    client_id INT, kind TEXT NOT NULL, amount NUMERIC, currency TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(), UNIQUE (provider, event_ref))`
    .then(() => true, (e) => { ledgerReady = null; throw e; }));
  // Claim one provider event. Returns true only for the first claim.
  async function claimEvent(provider, eventRef, clientId, kind, amount, currency) {
    await ensureLedger();
    const r = await db`INSERT INTO payment_events (provider, event_ref, client_id, kind, amount, currency)
      VALUES (${provider}, ${eventRef}, ${clientId}, ${kind}, ${amount ?? null}, ${currency ?? null})
      ON CONFLICT (provider, event_ref) DO NOTHING RETURNING id`;
    return r.length > 0;
  }
  // Release a claim whose apply step failed (post-962 audit): claim-
  // then-apply was not atomic, so a DB error during activation left
  // the ledger row claimed, the webhook answered 500, the provider
  // retried — and the retry read "duplicate" and never activated a
  // paid plan (same shape lost refunds). Deleting the claim on apply
  // failure makes the provider retry the real second attempt; a
  // successful apply keeps the claim, so true replays stay duplicates.
  async function releaseClaim(provider, eventRef) {
    await db`DELETE FROM payment_events WHERE provider = ${provider} AND event_ref = ${eventRef}`.catch(() => {});
  }
  const clientRow = async (id) =>
    (await db`SELECT id, email, status, plan, requested_plan, provider, provider_ref, expires_at, billing_period, auto_renew, subscription_id, save_discount_pct, save_paused_at, dunning_since FROM api_clients WHERE id = ${id}`)[0] || null;
  // Shared activation path for every "money received" signal (PayPal
  // capture-on-return, PayPal webhook, NOWPayments finished IPN), so the
  // state-machine + amount + idempotency checks cannot drift between
  // entry points. Returns a short outcome string for logging/tests.
  async function processPayment({ provider, eventRef, id, plan, amount, currency, period, subscriptionId }) {
    if (!planOf(plan) || plan === "free" || !Number(id) || !eventRef) return "ignored";
    const row = await clientRow(Number(id));
    if (!row) return "unknown-client";
    // State machine: only a checkout awaiting payment (or an approved row
    // renewing) may be activated. A pending free request, a rejected or a
    // disabled row must never be resurrected by a payment signal, and the
    // paid plan must be the plan that was actually requested at checkout.
    if (row.status !== "awaiting_payment" && row.status !== "approved") return "bad-state";
    if (row.requested_plan && row.requested_plan !== plan) return "plan-mismatch";
    const per = periodOf(period || row.billing_period);
    const due = periodPrice(plan, per, row.save_discount_pct || 0);
    if (currency !== "USD" || !(Number(amount) >= due)) return "amount-mismatch";
    if (!(await claimEvent(provider, eventRef, Number(id), "capture", Number(amount), currency))) return "duplicate";
    const base0 = row.expires_at && new Date(row.expires_at) > new Date() ? new Date(row.expires_at) : new Date();
    try {
      await activate(Number(id), plan, new Date(base0.getTime() + periodDays(per) * 864e5), provider, eventRef.replace(/^(capture|sale):/, ""));
    } catch (e) { await releaseClaim(provider, eventRef); throw e; }
    // Billing state in a second statement (keeps activate()'s shape):
    // period/subscription recorded, dunning + one-shot save discount cleared.
    await db`UPDATE api_clients SET billing_period = ${per}, subscription_id = COALESCE(${subscriptionId || null}, subscription_id), auto_renew = ${!!(subscriptionId || row.auto_renew)}, dunning_since = NULL, save_discount_pct = 0 WHERE id = ${Number(id)}`.catch(() => {});
    // Consume the churn-save discount at its source too: checkout copies
    // it from the customer's older approved row into the new row, and
    // clearing only the paying row left the source at 30% forever, so
    // every later checkout inherited the one-time discount again.
    // Clear EVERY same-email row, not just approved (post-962 audit):
    // pre-created awaiting_payment checkouts each carried a copy, and
    // paying them one by one re-spent the one-time discount each time.
    if ((row.save_discount_pct || 0) > 0 && row.email)
      await db`UPDATE api_clients SET save_discount_pct = 0 WHERE lower(email) = lower(${row.email}) AND id <> ${Number(id)} AND save_discount_pct > 0`.catch(() => {});
    // Phase 10: idempotent invoice per provider event; failure never
    // un-activates a paid plan (owner can re-issue from the ledger).
    const inv = await issueInvoice(db, { provider, eventRef, clientId: Number(id), email: row.email, plan, period: per, amount: Number(amount), currency }, env).catch((e) => { console.error("invoice issue failed", e.message || e); return null; });
    if (inv?.number && row.email) sendMail(row.email, `Your Radar Price invoice ${inv.number}`,
      `Invoice ${inv.number} for the ${PLANS[plan].name} plan (${per}): ${Number(amount).toFixed(2)} ${currency}.\nDownload it from the developers page with your request id + status token, or reply to this email.\n`).catch(() => {});
    return "activated";
  }
  // Refund / chargeback: take back the time the refunded money bought.
  // A full refund (>= the plan price) disables the key immediately; a
  // partial refund shortens expiry proportionally (30 days x refund/price)
  // and disables if that lands in the past. Claimed through the same
  // ledger, so a replayed refund webhook cannot shorten twice.
  async function processRefund({ provider, eventRef, id, amount, currency }) {
    if (!Number(id) || !eventRef) return "ignored";
    const row = await clientRow(Number(id));
    if (!row) return "unknown-client";
    if (!(await claimEvent(provider, eventRef, Number(id), "refund", Number(amount) || null, currency || null))) return "duplicate";
    // Refund math is period-aware: the price bought periodDays() of
    // access. Comparing an annual refund against the MONTHLY list price
    // disabled the key on any refund >= one month (a half-annual refund
    // killed ~300 remaining paid days), and the 30-day subtraction
    // under-shortened annual partials by 12x.
    const refundPlan = planOf(row.plan) ? row.plan : row.requested_plan;
    // Denominator is what was actually captured (a churn-save discount
    // means a full refund is 70% of list — against list it read as a
    // partial and left free weeks). Ledger first, list price fallback.
    const captured = await db`SELECT amount FROM payment_events WHERE client_id = ${Number(id)} AND kind = 'capture' ORDER BY id DESC LIMIT 1`.catch(() => []);
    const price = Number(captured[0]?.amount) > 0 ? Number(captured[0].amount)
      : periodPrice(refundPlan, row.billing_period);
    // Captures are USD-only (processPayment refuses anything else), so
    // a refund amount in another currency is incomparable with the
    // captured denominator — running it through the partial-refund
    // math treated EUR 10 as USD 10 and left most paid time standing
    // after a full foreign-currency refund. Fail closed like an
    // unknown amount (post-962 audit).
    const refunded = currency && currency !== "USD" ? NaN : Number(amount);
    const now = Date.now();
    const curExp = row.expires_at ? new Date(row.expires_at).getTime() : now;
    let until = curExp;
    if (price > 0 && Number.isFinite(refunded) && refunded > 0) until = curExp - Math.round(periodDays(row.billing_period) * 864e5 * Math.min(1, refunded / price));
    else until = now; // unknown/incomparable amount: fail closed, access ends now
    try {
      if (until <= now || (price > 0 && refunded >= price)) {
        await db`UPDATE api_clients SET status = 'disabled', expires_at = ${new Date(now)}, note = 'payment refunded/chargeback' WHERE id = ${Number(id)}`;
      } else {
        await db`UPDATE api_clients SET expires_at = ${new Date(until)}, note = 'partial refund: expiry shortened' WHERE id = ${Number(id)}`;
      }
    } catch (e) { await releaseClaim(provider, eventRef); throw e; }
    if (Number.isFinite(Number(amount)) && Number(amount) > 0)
      await issueInvoice(db, { provider, eventRef, clientId: Number(id), email: row.email, plan: row.plan, period: row.billing_period, amount: Number(amount), currency: currency || "USD", kind: "credit_note" }, env).catch(() => null);
    keyCache.clear(); negCache.clear();
    return "downgraded";
  }
  const paypalBase = () => (env.PAYPAL_ENV === "sandbox" ? "https://api-m.sandbox.paypal.com" : "https://api-m.paypal.com");
  async function paypalToken() {
    const tok = await payJson(`${paypalBase()}/v1/oauth2/token`, { method: "POST", signal: paySignal(), headers: { Authorization: "Basic " + Buffer.from(`${env.PAYPAL_CLIENT_ID}:${env.PAYPAL_CLIENT_SECRET}`).toString("base64"), "Content-Type": "application/x-www-form-urlencoded" }, body: "grant_type=client_credentials" });
    return tok.access_token || null;
  }
  app.post("/api/billing/checkout", async (req, res) => {
    const b = req.body || {};
    if (b.website) return res.json({ ok: true });
    if (!need(res)) return;
    if (limited(clientIp(req), "checkout", 10, 24 * 3600 * 1000)) return res.status(429).json({ ok: false, error: "too many requests" });
    const email = clean(b.email, 200).toLowerCase(), plan = clean(b.plan, 20), provider = b.provider === "crypto" ? "crypto" : "card";
    const period = periodOf(clean(b.period, 10)), wantAutoRenew = b.autoRenew === true && provider === "card";
    const paypalPlanId = wantAutoRenew ? env[paypalPlanEnvName(plan, period)] : null;
    const scopes = normalizeScopes((Array.isArray(b.scopes) ? b.scopes : []).map((s) => clean(s, 40)));
    if (!EMAIL_RE.test(email) || !planOf(plan) || plan === "free") return res.status(400).json({ ok: false, error: "invalid input" });
    const bad = validateScopes(plan, scopes, BY_SYM, LOCAL_COUNTRIES);
    if (bad) return res.status(400).json({ ok: false, error: bad });
    const ppReady = env.PAYPAL_CLIENT_ID && env.PAYPAL_CLIENT_SECRET && env.PAYPAL_WEBHOOK_ID, npReady = env.NOWPAYMENTS_API_KEY && env.NOWPAYMENTS_IPN_SECRET;
    if ((provider === "card" && !ppReady) || (provider === "crypto" && !npReady)) return res.status(503).json({ ok: false, error: "payments are not open yet" });
    const token = crypto.randomBytes(16).toString("hex");
    try {
      // Churn-save discount rides on the customer's existing row; a fresh
      // checkout with the same email inherits it (promised in the email).
      // Post-962 audit: the source must be a live/expired paid row (a
      // disabled/refunded or rejected row funded discounts), the email
      // match is case-insensitive like every other lookup, and only ONE
      // awaiting checkout may carry the one-time discount — pre-creating
      // N checkouts stacked N discounted orders.
      const prior = (await db`SELECT save_discount_pct FROM api_clients WHERE lower(email) = lower(${email}) AND save_discount_pct > 0 AND status IN ('approved', 'expired') AND NOT EXISTS (SELECT 1 FROM api_clients w WHERE lower(w.email) = lower(${email}) AND w.status = 'awaiting_payment' AND w.save_discount_pct > 0) ORDER BY id DESC LIMIT 1`.catch(() => []))[0];
      const discountPct = prior?.save_discount_pct || 0;
      const amount = periodPrice(plan, period, discountPct);
      const r = await db`INSERT INTO api_clients (email, requested_plan, requested_scopes, status, status_token_hash, provider, billing_period, auto_renew, save_discount_pct) VALUES (${email}, ${plan}, ${scopes}, 'awaiting_payment', ${hashStatusToken(token)}, ${provider}, ${period}, ${!!paypalPlanId}, ${discountPct}) RETURNING id`;
      const id = r[0].id;
      let url;
      if (provider === "card") {
        const access = await paypalToken();
        if (!access) throw new Error("paypal auth failed");
        if (paypalPlanId) {
          // Auto-renew: PayPal Subscriptions against the owner's
          // pre-created billing plan. Renewal money arrives as
          // PAYMENT.SALE.COMPLETED webhooks; failures as
          // BILLING.SUBSCRIPTION.PAYMENT.FAILED -> dunning.
          const j = await payJson(`${paypalBase()}/v1/billing/subscriptions`, { method: "POST", signal: paySignal(), headers: { Authorization: `Bearer ${access}`, "Content-Type": "application/json" }, body: JSON.stringify({ plan_id: paypalPlanId, custom_id: `${id}:${plan}:${period}`, application_context: { return_url: `${SITE}/en/developers/?client=${id}&payment=done`, cancel_url: `${SITE}/en/developers/`, user_action: "SUBSCRIBE_NOW" } }) });
          url = (j.links || []).find((l) => l.rel === "approve")?.href;
          if (j.id) await db`UPDATE api_clients SET subscription_id = ${j.id} WHERE id = ${id}`.catch(() => {});
        } else {
        // return_url is OUR capture endpoint, not the developers page:
        // Orders v2 with intent CAPTURE only authorises on approval —
        // the merchant must POST .../capture after the buyer returns, or
        // no money moves and PAYMENT.CAPTURE.COMPLETED never fires (the
        // old flow redirected straight to the site and never captured,
        // audit H7). It also keeps the status token out of the return
        // URL entirely (browser history / proxy logs / referrers, H2):
        // the buyer already holds id+token from the checkout response.
        const j = await payJson(`${paypalBase()}/v2/checkout/orders`, { method: "POST", signal: paySignal(), headers: { Authorization: `Bearer ${access}`, "Content-Type": "application/json" }, body: JSON.stringify({ intent: "CAPTURE", purchase_units: [{ amount: { currency_code: "USD", value: String(amount) }, custom_id: `${id}:${plan}:${period}`, description: `Radar Price API ${PLANS[plan].name} (${period})` }], application_context: { return_url: `${API_PUBLIC}/api/billing/paypal/return`, cancel_url: `${SITE}/en/developers/`, user_action: "PAY_NOW" } }) });
        url = (j.links || []).find((l) => l.rel === "approve")?.href;
        }
      } else {
        const j = await payJson("https://api.nowpayments.io/v1/invoice", { method: "POST", signal: paySignal(), headers: { "x-api-key": env.NOWPAYMENTS_API_KEY, "Content-Type": "application/json" }, body: JSON.stringify({ price_amount: amount, price_currency: "usd", order_id: `${id}:${plan}:${period}`, order_description: `API ${PLANS[plan].name} (${period})`, ipn_callback_url: `${API_PUBLIC}/api/billing/nowpayments`, success_url: `${SITE}/en/developers/?client=${id}`, cancel_url: `${SITE}/en/developers/` }) });
        url = j?.invoice_url;
      }
      if (!url) throw new Error("no checkout url");
      res.json({ ok: true, url, id, statusToken: token, period, amount, autoRenew: !!paypalPlanId, autoRenewUnavailable: wantAutoRenew && !paypalPlanId });
    } catch (e) { console.error("checkout error", e.message || e); res.status(502).json({ ok: false, error: "could not start checkout" }); }
  });
  // PayPal return: the buyer approved the order; capture it now. PayPal
  // appends ?token=<orderId>&PayerID=... — that token is the ORDER id,
  // not our status token (which no longer travels in any URL). The
  // capture response carries custom_id + amount, verified again in
  // processPayment; PayPal-Request-Id makes a double-click / refresh of
  // this URL replay the same capture instead of capturing twice, and
  // the ledger makes capture-return vs webhook order irrelevant.
  app.get("/api/billing/paypal/return", async (req, res) => {
    const back = (q) => res.redirect(302, `${SITE}/en/developers/?${q}`);
    if (!env.PAYPAL_CLIENT_ID || !env.PAYPAL_CLIENT_SECRET) return back("payment=unavailable");
    if (!db) return back("payment=unavailable");
    const orderId = clean(req.query.token, 64);
    if (!/^[A-Za-z0-9_-]{8,64}$/.test(orderId)) return back("payment=invalid");
    try {
      const access = await paypalToken();
      if (!access) return back("payment=error");
      let order = await payJson(`${paypalBase()}/v2/checkout/orders/${orderId}/capture`, { method: "POST", signal: paySignal(), headers: { Authorization: `Bearer ${access}`, "Content-Type": "application/json", "PayPal-Request-Id": `capture-${orderId}` }, body: "{}" });
      let unit = order?.purchase_units?.[0] || {};
      let capture = unit.payments?.captures?.[0] || null;
      if (!capture) {
        // Already captured (refresh after success, or the webhook beat
        // us): read the order back and process its capture idempotently.
        order = await payJson(`${paypalBase()}/v2/checkout/orders/${orderId}`, { method: "GET", signal: paySignal(), headers: { Authorization: `Bearer ${access}` } });
        unit = order?.purchase_units?.[0] || {};
        capture = unit.payments?.captures?.[0] || null;
      }
      if (!capture || capture.status !== "COMPLETED") return back("payment=pending");
      const [id, plan, period] = String(capture.custom_id || unit.custom_id || "").split(":");
      const outcome = await processPayment({ provider: "paypal", eventRef: `capture:${capture.id}`, id, plan, period, amount: capture.amount?.value, currency: capture.amount?.currency_code });
      return back(outcome === "activated" || outcome === "duplicate" ? `client=${Number(id) || ""}&payment=done` : "payment=error");
    } catch (e) { console.error("paypal capture return", e.message || e); return back("payment=error"); }
  });
  // PayPal: webhook signature verified through PayPal's verify-webhook-signature API
  app.post("/api/billing/paypal", async (req, res) => {
    if (!env.PAYPAL_CLIENT_ID || !env.PAYPAL_CLIENT_SECRET || !env.PAYPAL_WEBHOOK_ID) return res.status(503).end();
    if (!need(res)) return;
    try {
      const access = await paypalToken();
      if (!access) return res.status(502).end();
      const v = await payJson(`${paypalBase()}/v1/notifications/verify-webhook-signature`, { method: "POST", signal: paySignal(), headers: { Authorization: `Bearer ${access}`, "Content-Type": "application/json" }, body: JSON.stringify({ auth_algo: req.headers["paypal-auth-algo"], cert_url: req.headers["paypal-cert-url"], transmission_id: req.headers["paypal-transmission-id"], transmission_sig: req.headers["paypal-transmission-sig"], transmission_time: req.headers["paypal-transmission-time"], webhook_id: env.PAYPAL_WEBHOOK_ID, webhook_event: req.body }) });
      if (v.verification_status !== "SUCCESS") return res.status(401).end();
      const ev = req.body?.event_type, r = req.body?.resource || {};
      if (ev === "PAYMENT.CAPTURE.COMPLETED" && r.status === "COMPLETED") {
        const [id, plan, period] = String(r.custom_id || "").split(":");
        const outcome = await processPayment({ provider: "paypal", eventRef: `capture:${r.id || ""}`, id, plan, period, amount: r.amount?.value, currency: r.amount?.currency_code });
        if (outcome === "amount-mismatch" || outcome === "plan-mismatch") console.error("paypal webhook rejected", outcome, id);
      } else if (ev === "PAYMENT.SALE.COMPLETED" && r.billing_agreement_id) {
        // Auto-renew charge landed. Resolve client by subscription id;
        // amount is the sale total. Ledger event = sale id, so PayPal
        // webhook retries cannot extend twice.
        const row = (await db`SELECT id, requested_plan, plan, billing_period FROM api_clients WHERE subscription_id = ${r.billing_agreement_id} ORDER BY id DESC LIMIT 1`)[0];
        if (row) await processPayment({ provider: "paypal", eventRef: `sale:${r.id || ""}`, id: row.id, plan: row.plan !== "free" ? row.plan : row.requested_plan, period: row.billing_period, subscriptionId: r.billing_agreement_id, amount: r.amount?.total, currency: r.amount?.currency });
      } else if (ev === "BILLING.SUBSCRIPTION.PAYMENT.FAILED" || ev === "BILLING.SUBSCRIPTION.SUSPENDED") {
        const row = (await db`SELECT id, email, plan, expires_at FROM api_clients WHERE subscription_id = ${r.id || ""} ORDER BY id DESC LIMIT 1`)[0];
        if (row) {
          await db`UPDATE api_clients SET dunning_since = COALESCE(dunning_since, now()) WHERE id = ${row.id}`;
          if (env.RESEND_API_KEY) { const m = lifecycleEmail({ ...row, dunning_since: new Date() }, { kind: "dunning-1" }, { site: SITE }); sendMail(row.email, m.subject, m.text).catch(() => {}); }
        }
      } else if (ev === "BILLING.SUBSCRIPTION.CANCELLED" || ev === "BILLING.SUBSCRIPTION.EXPIRED") {
        await db`UPDATE api_clients SET auto_renew = false WHERE subscription_id = ${r.id || ""}`;
      } else if (ev === "PAYMENT.CAPTURE.REFUNDED" || ev === "PAYMENT.CAPTURE.REVERSED") {
        // Refund resource: id is the REFUND id; the original capture id
        // rides in the "up" link (.../payments/captures/<id>), and
        // custom_id is present on most refunds. Resolve the client via
        // custom_id first, else via the ledger row of that capture.
        const up = (r.links || []).find((l) => l.rel === "up")?.href || "";
        const captureId = (up.match(/captures\/([A-Za-z0-9_-]+)/) || [])[1] || "";
        let [id] = String(r.custom_id || "").split(":");
        if (!Number(id) && captureId) {
          await ensureLedger();
          const evRow = (await db`SELECT client_id FROM payment_events WHERE provider = 'paypal' AND event_ref = ${`capture:${captureId}`}`)[0];
          id = evRow?.client_id;
        }
        await processRefund({ provider: "paypal", eventRef: `refund:${r.id || captureId}`, id, amount: r.amount?.value, currency: r.amount?.currency_code });
      } else if (ev === "CUSTOMER.DISPUTE.RESOLVED" && /BUYER/.test(String(r.dispute_outcome?.outcome_code || ""))) {
        // Chargeback decided for the buyer: same downgrade as a refund.
        const tx = (r.disputed_transactions || [])[0] || {};
        const captureId = String(tx.seller_transaction_id || "");
        let id = null;
        if (captureId) {
          await ensureLedger();
          const evRow = (await db`SELECT client_id FROM payment_events WHERE provider = 'paypal' AND event_ref = ${`capture:${captureId}`}`)[0];
          id = evRow?.client_id;
        }
        await processRefund({ provider: "paypal", eventRef: `chargeback:${r.dispute_id || captureId}`, id, amount: r.dispute_amount?.value, currency: r.dispute_amount?.currency_code });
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
      const [id, plan, period] = String(req.body.order_id || "").split(":"), ref = String(req.body.payment_id || "");
      if (!planOf(plan) || !Number(id) || !ref) return res.json({ ok: true });
      if (req.body.payment_status === "finished") {
        // price_currency must be the USD we invoiced in — a same-number
        // amount in another currency is not the plan price.
        if (String(req.body.price_currency || "").toLowerCase() !== "usd" || !(Number(req.body.price_amount) > 0)) {
          console.error("nowpayments ipn amount mismatch", id, req.body.price_amount, req.body.price_currency);
          return res.json({ ok: true });
        }
        await processPayment({ provider: "crypto", eventRef: `capture:${ref}`, id, plan, period, amount: req.body.price_amount, currency: "USD" });
      } else if (req.body.payment_status === "refunded") {
        // Crypto refund: downgrade exactly like a card refund. The
        // refunded fiat amount rides in price_amount on the IPN.
        await processRefund({ provider: "crypto", eventRef: `refund:${ref}`, id, amount: req.body.price_amount, currency: "USD" });
      }
      // failed/expired/partially_paid: nothing was activated for this
      // payment, so nothing to revoke — and an approved row from an
      // earlier payment must not be touched by a failed renewal attempt.
      res.json({ ok: true });
    } catch (e) { console.error("nowpayments ipn", e.message || e); res.status(500).end(); }
  });

  // ---- churn-save + retention sweep (Phase 6 slice C) ----
  // Customer-authenticated by the same id+status-token pair as key
  // status. Offers: pause 30d once/year, 30% off next period, switch
  // to annual, downgrade to free (same key), cancel auto-renew.
  app.post("/api/billing/churn-save", async (req, res) => {
    if (limited(clientIp(req), "churn-save", 10, 3600 * 1000)) return res.status(429).json({ ok: false, error: "too many requests" });
    if (!need(res)) return;
    const id = Number(req.body?.id), token = clean(req.body?.token, 64), action = clean(req.body?.action, 30);
    const row = id ? (await db`SELECT id, email, status, plan, expires_at, billing_period, auto_renew, subscription_id, save_discount_pct, save_discount_claimed_at, save_paused_at FROM api_clients WHERE id = ${id} AND (status_token_hash = ${hashStatusToken(token)} OR status_token = ${token})`.catch(() => []))[0] : null;
    if (!row) return res.status(404).json({ ok: false, error: "not found" });
    const fx = churnSaveEffect(row, action);
    if (!fx.ok) return res.status(400).json({ ok: false, error: fx.error });
    if (action === "pause") await db`UPDATE api_clients SET status = 'approved', expires_at = ${fx.expiresAt}, save_paused_at = now(), note = ${fx.note} WHERE id = ${id}`;
    else if (action === "discount") await db`UPDATE api_clients SET save_discount_pct = ${fx.saveDiscountPct}, save_discount_claimed_at = now(), note = ${fx.note} WHERE id = ${id}`;
    else if (action === "annual") await db`UPDATE api_clients SET billing_period = 'annual', note = ${fx.note} WHERE id = ${id}`;
    else if (action === "downgrade") { await db`UPDATE api_clients SET plan = 'free', auto_renew = false, note = ${fx.note} WHERE id = ${id}`; keyCache.clear(); negCache.clear(); }
    else if (action === "cancel-auto-renew") {
      // Cancel at PayPal too when a subscription exists; local flag is
      // set regardless so reminders/dunning stop even if PayPal lags.
      if (row.subscription_id && env.PAYPAL_CLIENT_ID && env.PAYPAL_CLIENT_SECRET) {
        try { const access = await paypalToken(); if (access) await payJson(`${paypalBase()}/v1/billing/subscriptions/${row.subscription_id}/cancel`, { method: "POST", signal: paySignal(), headers: { Authorization: `Bearer ${access}`, "Content-Type": "application/json" }, body: JSON.stringify({ reason: "customer request" }) }); } catch (e) { console.error("paypal cancel", e.message || e); }
      }
      await db`UPDATE api_clients SET auto_renew = false, note = ${fx.note} WHERE id = ${id}`;
    }
    res.json({ ok: true, action, expiresAt: fx.expiresAt || row.expires_at });
  });
  // Lifecycle sweep: renewal reminders, dunning escalation, churn-save
  // offer. Dedupe ledger retention_events UNIQUE(client_id, kind, cycle)
  // makes any sweep cadence safe. Exported via mount return for tests/ops.
  let retentionSweepRunning = false;
  async function runRetentionSweep(now = Date.now()) {
    if (!db || retentionSweepRunning) return { scanned: 0, sent: 0 };
    retentionSweepRunning = true;
    try { return await runRetentionSweepInner(now); }
    finally { retentionSweepRunning = false; }
  }
  async function runRetentionSweepInner(now = Date.now()) {
    await db`CREATE TABLE IF NOT EXISTS retention_events (id SERIAL PRIMARY KEY, client_id INT NOT NULL, kind TEXT NOT NULL, cycle TEXT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), UNIQUE (client_id, kind, cycle))`.catch(() => {});
    const rows = await db`SELECT id, email, status, plan, expires_at, billing_period, auto_renew, dunning_since FROM api_clients WHERE plan <> 'free' AND expires_at IS NOT NULL AND expires_at > now() - interval '21 days' AND expires_at < now() + interval '8 days' ORDER BY expires_at ASC LIMIT 500`;
    let sent = 0;
    for (const row of rows) {
      const action = lifecycleAction(row, now);
      if (!action) continue;
      const claim = await db`INSERT INTO retention_events (client_id, kind, cycle) VALUES (${row.id}, ${action.kind}, ${action.cycle}) ON CONFLICT (client_id, kind, cycle) DO NOTHING RETURNING id`.catch(() => []);
      if (!claim.length) continue; // already emailed this cycle
      const m = lifecycleEmail(row, action, { site: SITE });
      if (await sendMail(row.email, m.subject, m.text).catch(() => false)) sent++;
      // A failed send must not burn the dedupe claim: the reminder was
      // never delivered, so release it for the next sweep to retry.
      else await db`DELETE FROM retention_events WHERE client_id = ${row.id} AND kind = ${action.kind} AND cycle = ${action.cycle}`.catch(() => {});
    }
    return { scanned: rows.length, sent };
  }
  if (env.RETENTION_SWEEP !== "off") setInterval(() => runRetentionSweep().catch((e) => console.error("retention sweep", e.message || e)), 6 * 3600 * 1000).unref?.();

  // ---- /v1: key required, scopes and credit limits enforced ----
  // Limits are credits (plans.js): per-minute + daily-burst + monthly caps
  // per key, an aggregate per-IP minute cap, and a monthly fair-use
  // bandwidth cap on bytes actually sent. Responses are gzipped at origin.
  app.use(["/v1", "/mcp"], gzipJson);
  const keyCache = new Map(), negCache = new Map(), keyFlights = new Map(), minute = new Map(), ipMinute = new Map(), dayMem = new Map(), monthMem = new Map(), bytesMem = new Map();
  // In-flight credit reservations (charge-on-success below): a request
  // that passed the cap check holds its cost here until its response
  // settles, so deferring the charge cannot let a concurrent burst
  // overshoot the minute/day/month caps.
  const reservedKey = new Map(), reservedIp = new Map();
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
  // Key-snapshot TTLs. A known row is trusted 15 min (database cadence);
  // a TRUE negative (query succeeded, no row) only 60 s, so a key approved
  // out-of-band starts working within a minute instead of a quarter hour.
  // A FAILED query is neither: it is never negative-cached as "unknown
  // key" (that 401'd valid keys for 15 min during a DB outage, audit H6)
  // and never re-bases quota counters to zero (that handed every key a
  // fresh day/month/bandwidth allowance). On failure we serve the stale
  // cached row with its counters untouched, or 503 when nothing is
  // cached; retries are throttled so an outage is not a query storm.
  // Env overrides exist so tests/ops can shorten the windows.
  const KEY_TTL_MS = Math.max(0, Number(env.API_KEY_TTL_MS) || 15 * 60 * 1000);
  const NEG_TTL_MS = Math.max(0, Number(env.API_KEY_NEG_TTL_MS) || 60 * 1000);
  const DB_RETRY_MS = Math.max(0, Number(env.API_KEY_DB_RETRY_MS) || 30 * 1000);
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
    const nowMs = Date.now();
    const fresh = c && (c.error || c.retryAt > nowMs
      ? nowMs < (c.retryAt || 0) // outage throttle window: serve stale / 503 without re-querying
      : nowMs - c.t <= (c.row ? KEY_TTL_MS : NEG_TTL_MS));
    if (!fresh) {
      // Pre-auth spray guard: an uncached well-formed key costs a DB
      // SELECT, and the negative cache is bounded (2k), so cycling
      // >2k distinct keys made every request a miss = 1 SELECT each,
      // unauthenticated, against a 5-connection pool. Count uncached
      // misses per IP before touching the DB; cached/stale-known keys
      // never hit this branch, so legit traffic is unaffected. An
      // error entry is not a known key, so it counts as a miss too.
      if ((!c || c.error) && limited(clientIp(req), "v1-key-miss", 600, 60000)) return res.status(429).json({ error: "too many requests" });
      // Singleflight: concurrent misses for the same key share one
      // refresh instead of each running the SELECT (+ api_hits sum).
      let flight = keyFlights.get(key);
      if (!flight) { flight = refreshKey(key, c).finally(() => keyFlights.delete(key)); keyFlights.set(key, flight); }
      c = await flight;
    }
    if (c.error) {
      // Storage failed and no stale row exists to serve: honest 503,
      // never a 401 claiming the key is invalid.
      res.set({ "Cache-Control": "no-store", "Retry-After": String(Math.max(1, Math.ceil(DB_RETRY_MS / 1000))) });
      return res.status(503).json({ error: "storage unavailable", code: "storage_unavailable", docs: API_DOCS_URL });
    }
    async function refreshKey(key, stale) {
      const retryAt = Date.now() + DB_RETRY_MS;
      // Query-failed path, shared by both SELECTs below. With a stale
      // known row: keep serving it (row, quota bases AND the in-memory
      // day/month/byte counters all untouched) and retry after the
      // throttle window. Without one: an error entry that only throttles
      // retries — it is not a negative answer about the key.
      const onDbError = (row) => {
        if (stale?.row && (!row || row.id === stale.row.id)) {
          const c = { ...stale, row: row || stale.row, retryAt };
          negCache.delete(key);
          boundedSet(keyCache, key, c, MAX_CACHED_KEYS, dropKeyState);
          return c;
        }
        // A cached row for a DIFFERENT client (key reassigned) must not
        // shadow the error entry and keep serving the old client.
        if (keyCache.delete(key)) dropKeyState(key);
        const c = { t: Date.now(), row: null, error: true, retryAt, dayBase: 0, monthBase: 0, bytesBase: 0 };
        boundedSet(negCache, key, c, MAX_NEGATIVE_KEYS);
        return c;
      };
      if (!db) return onDbError(null);
      let row;
      try {
        const kh = hashApiKey(key);
        const r = await db`SELECT id, plan, scopes, status, expires_at, approved_at FROM api_clients WHERE api_key_hash = ${kh} OR api_key = ${key} OR (prev_api_key_hash = ${kh} AND prev_expires_at > now())`;
        row = r[0] || null; // query succeeded: absent row is a true negative
      } catch { return onDbError(null); }
      if (!row) {
        // Unknown key: cache the negative answer briefly (60 s) in its
        // own bounded cache, with no companion counter state.
        if (keyCache.delete(key)) dropKeyState(key);
        const c = { t: Date.now(), row: null, dayBase: 0, monthBase: 0, bytesBase: 0 };
        boundedSet(negCache, key, c, MAX_NEGATIVE_KEYS);
        return c;
      }
      // Day/month credit + byte totals are enforced in memory but re-based
      // on the persistent api_hits totals at every refresh, so a restart
      // can no longer reset them. If that sum fails we must NOT fall back
      // to zero bases: serve stale counters or 503 (onDbError).
      let dayBase, monthBase, bytesBase;
      try {
        const h = await db`SELECT COALESCE(sum(credits) FILTER (WHERE day = CURRENT_DATE), 0)::bigint AS d, COALESCE(sum(credits), 0)::bigint AS m, COALESCE(sum(bytes), 0)::bigint AS b FROM api_hits WHERE client_id = ${row.id} AND day >= date_trunc('month', CURRENT_DATE)::date`;
        dayBase = Number(h[0]?.d) || 0; monthBase = Number(h[0]?.m) || 0; bytesBase = Number(h[0]?.b) || 0;
      } catch { return onDbError(row); }
      // Queued-but-unflushed usage is not in api_hits yet: add it back
      // (credits for the day/month caps, bytes for the bandwidth cap)
      // or batching would undercount until the next window flush.
      const today = new Date().toISOString().slice(0, 10);
      dayBase += pendingApiUsage(row.id, today).credits;
      const monthPending = pendingApiUsage(row.id, today.slice(0, 8) + "01");
      monthBase += monthPending.credits;
      bytesBase += monthPending.bytes;
      const c = { t: Date.now(), row, dayBase, monthBase, bytesBase };
      negCache.delete(key);
      boundedSet(keyCache, key, c, MAX_CACHED_KEYS, dropKeyState);
      dayMem.set(key, 0); monthMem.set(key, 0); bytesMem.set(key, 0);
      return c;
    }
    const row = c.row;
    if (row && !Array.isArray(row.scopes)) row.scopes = []; // corrupt/legacy NULL scopes: deny, never crash handlers on .includes
    if (!row || row.status !== "approved" || (row.expires_at && new Date(row.expires_at) < new Date())) return apiKeyUnauthorized(res, "api_key_not_active", "key not active (pending, expired or disabled)");
    const p = effectiveLimits(row.plan, row.approved_at, creditEffectiveAt);
    // Edge gateway already authenticated + debited this proxied request
    // (signed X-Gateway-Proxy-Sig): serve without double-counting.
    if (isGatewayProxied(req, process.env.GATEWAY_SECRET)) {
      req.apiClient = { ...row, p, used: 0 };
      req.onApiBytes = () => {};
      res.set({ "X-Plan": p.name, "X-Gateway-Proxied": "1", "Cache-Control": `private, max-age=${p.freshnessSec}` });
      return next();
    }
    // Grandfathered paid keys keep legacy 1-per-request counting until
    // renewal (plans.js) — weighted credits must not downgrade them.
    const cost = p.grandfathered ? 1 : creditCostFor(req.path, req.body);
    const now0 = Date.now(), ip = clientIp(req) || "unknown";
    const m = pruneWindow(minute.get(key), now0), im = pruneWindow(ipMinute.get(ip), now0);
    const held = reservedKey.get(key) || 0, heldIp = reservedIp.get(ip) || 0;
    const used = { day: (c.dayBase || 0) + (dayMem.get(key) || 0) + held, month: (c.monthBase || 0) + (monthMem.get(key) || 0) + held, monthBytes: (c.bytesBase || 0) + (bytesMem.get(key) || 0) };
    const verdict = checkCaps({ limits: p, cost, minuteUsed: windowSum(m, now0) + held, ipMinuteUsed: windowSum(im, now0) + heldIp, used });
    if (!verdict.ok) { boundedSet(minute, key, m, MAX_CACHED_KEYS); boundedSet(ipMinute, ip, im, MAX_IP_WINDOWS); return res.status(429).json({ error: verdict.error, limitScope: verdict.scope }); }
    // Credits are charged only AFTER the handler succeeds and the scope
    // check inside it passes (audit M9): requireKey used to debit before
    // next(), so 403 out-of-scope, 404 unknown symbol, 503 no-price and
    // MCP tool errors (HTTP 200 JSON-RPC error) all billed the customer.
    // The cost is reserved now (cap integrity under concurrency) and
    // settled on response finish: 2xx/304 and no MCP error flag = debit
    // minute/day/month + recordApiHit; anything else releases the hold.
    // A client disconnect before finish is not charged (nothing was
    // delivered). X-Credits-Cost still names the price of a success.
    reservedKey.set(key, held + cost);
    reservedIp.set(ip, heldIp + cost);
    let settled = false;
    const settle = (delivered) => {
      if (settled) return;
      settled = true;
      const rk = (reservedKey.get(key) || 0) - cost;
      if (rk > 0) reservedKey.set(key, rk); else reservedKey.delete(key);
      const ri = (reservedIp.get(ip) || 0) - cost;
      if (ri > 0) reservedIp.set(ip, ri); else reservedIp.delete(ip);
      const ok = delivered && !req.apiNoCharge && ((res.statusCode >= 200 && res.statusCode < 300) || res.statusCode === 304);
      if (!ok) return;
      const t = Date.now();
      const mm = pruneWindow(minute.get(key), t); mm.push([t, cost]); boundedSet(minute, key, mm, MAX_CACHED_KEYS);
      const ii = pruneWindow(ipMinute.get(ip), t); ii.push([t, cost]); boundedSet(ipMinute, ip, ii, MAX_IP_WINDOWS);
      dayMem.set(key, (dayMem.get(key) || 0) + cost);
      monthMem.set(key, (monthMem.get(key) || 0) + cost);
      recordApiHit(row.id, cost).catch(() => {});
    };
    if (typeof res.once === "function") {
      res.once("finish", () => settle(true));
      res.once("close", () => settle(false));
    } else {
      // Non-HTTP response object (unit-test harnesses only; Express
      // always provides .once): keep the legacy immediate charge.
      res.statusCode = res.statusCode || 200;
      settle(true);
    }
    req.onApiBytes = (n) => { bytesMem.set(key, (bytesMem.get(key) || 0) + n); recordApiBytes(row.id, n).catch(() => {}); };
    const bwCap = p.bandwidthMB ? p.bandwidthMB * 1024 * 1024 : null;
    res.set({ "X-Plan": p.name, "X-Credits-Cost": String(cost),
      "X-RateLimit-Limit-Day": String(p.daily), "X-RateLimit-Remaining-Day": String(Math.max(0, p.daily - used.day - cost)),
      "X-RateLimit-Limit-Month": String(p.monthly), "X-RateLimit-Remaining-Month": String(Math.max(0, p.monthly - used.month - cost)),
      ...(bwCap ? { "X-Bandwidth-Limit-Month": String(bwCap), "X-Bandwidth-Remaining-Month": String(Math.max(0, bwCap - used.monthBytes)) } : {}),
      "Cache-Control": `private, max-age=${p.freshnessSec}` });
    req.apiClient = { ...row, p, cost, used: used.day + cost, usedMonth: used.month + cost, usedBytesMonth: used.monthBytes };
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
      const native = nativeCurrencyOf(c);
      const out = { symbol: sym, kind: c.kind, updated: body.updated, ...v, currency: native };
      if (unit) { const p = priceInUnit(v.price, c, unit); if (p == null) throw { status: 400, error: `${sym} has no unit ${unit}` }; out.pricePerUnit = { unit, price: p, currency: native }; }
      if (cur) {
        // Convert from the asset's native currency (D1), never blindly
        // from USD; points/rate assets refuse with 400.
        const r = getRates();
        try {
          const cv = convertPriceCurrency(c, v.price, cur, r.updated ? r.rates : null);
          out.priceInCurrency = cv;
          if (out.pricePerUnit) out.pricePerUnit = { unit, price: convertPriceCurrency(c, out.pricePerUnit.price, cur, r.updated ? r.rates : null).price, currency: cur };
        } catch (e) { throw { status: e.status || 400, error: e.message }; }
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
        const native = nativeCurrencyOf(BY_SYM[sym0]);
        const out = { symbol: sym0, ...v, currency: native };
        if (args.unit) {
          const p = priceInUnit(v.price, BY_SYM[sym0], args.unit);
          if (p == null) throw mcpErr(-32602, `${sym0} has no unit ${args.unit}; its units are ${(BY_SYM[sym0].units || []).map((u) => u.key).join(", ")}`);
          out.pricePerUnit = { unit: args.unit, price: p, currency: native };
        }
        const cur = args.currency ? args.currency.toUpperCase() : null;
        if (cur) {
          // Native-currency conversion (D1), same rule as /v1/price.
          const r = getRates();
          try {
            out.priceInCurrency = convertPriceCurrency(BY_SYM[sym0], v.price, cur, r.updated ? r.rates : null);
            if (out.pricePerUnit) out.pricePerUnit = { unit: args.unit, price: convertPriceCurrency(BY_SYM[sym0], out.pricePerUnit.price, cur, r.updated ? r.rates : null).price, currency: cur };
          } catch (e) { throw mcpErr(e.status === 503 ? -32000 : -32602, e.message); }
        }
        return out;
      }
      case "get_movers": {
        const body = await getOverview();
        const rows = Object.entries(body.items)
          .filter(([sym, v]) => BY_SYM[sym] && inScope(req.apiClient.scopes, BY_SYM[sym]) && Number.isFinite(v.changePct))
          .map(([sym, v]) => ({ symbol: sym, name: BY_SYM[sym].name, price: v.price, changePct: v.changePct }))
          .sort((a, b) => b.changePct - a.changePct);
        const n = Math.min(25, Math.max(1, Number(args.limit) || 10));
        return { updated: body.updated, gainers: rows.slice(0, n), losers: rows.slice(-n).reverse() };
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
    // JSON-RPC errors ride HTTP 200, so the charge-on-success hook in
    // requireKey cannot see them from the status alone: flag the request
    // non-chargeable (scope failures, unknown tools/symbols, no price).
    const fail = (code, message) => { req.apiNoCharge = true; return res.json({ jsonrpc: "2.0", id, error: { code, message } }); };
    try {
      if (b.method === "initialize") return reply({ protocolVersion: b.params?.protocolVersion || "2025-03-26", capabilities: { tools: {} }, serverInfo: { name: "radar-price", version: "1.1.0" }, instructions: "Read-only Radar Price market data. Tools: search and list assets, current and historical prices, FX rates, currency and unit conversion, asset comparison, data-source and freshness metadata. Prices are per each asset's canonical unit in its native quote currency (the currency field: USD for most assets, the listing currency for stocks, null for indices in points and forex rates) unless a tool converts them. Your API key's plan scopes and rate limits apply to every call." });
      if (b.method === "ping") return reply({});
      if (typeof b.method === "string" && b.method.startsWith("notifications/")) { req.apiNoCharge = true; return res.status(202).end(); }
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
    const sinceRaw = String(req.query.since || "");
    const since = /^\d{4}-\d{2}-\d{2}$/.test(sinceRaw) &&
      !Number.isNaN(Date.parse(sinceRaw)) &&
      new Date(sinceRaw + "T00:00:00Z").toISOString().slice(0, 10) === sinceRaw ? sinceRaw : null;
    const limit = Math.min(1000, Math.max(1, Math.floor(Number(req.query.limit)) || 200));
    try {
      return await serveSnapshot(snap, req, res, `lh|${cc}|${series}|${field}|${since}|${limit}`, 300000, async () => {
        const rows = await localHistory(db, { country: cc, series, field, since, limit });
        if (!rows) throw { status: 503, error: "storage unavailable" };
        return { country: cc, count: rows.length, observations: rows };
      });
    } catch (e) { console.error("local history error", e.message || e); res.status(503).json({ error: "storage unavailable" }); }
  });
  // Public, keyless, and changes only on deploy: cacheable for an hour
  // (stale-while-revalidate a day) instead of hitting the origin per view.
  app.get("/v1/plans", (req, res) => { res.set("Cache-Control", "public, max-age=3600, stale-while-revalidate=86400"); res.json({ plans: PLANS, unit: "credits", creditCosts: CREDIT_COSTS, dailyIsBurst: true, creditEffectiveAt, grandfathering: "Paid keys approved before creditEffectiveAt keep legacy 1-per-request counting and the higher of the old/new caps, with no bandwidth cap, until their first renewal after that date.", categories: KINDS, billingPeriods: { monthly: { days: 30 }, annual: { days: 365, monthsCharged: 10, note: "two months free" } }, autoRenew: { card: Object.keys(PLANS).some((p) => env[paypalPlanEnvName(p, "monthly")]) }, providers: { card: !!(env.PAYPAL_CLIENT_ID && env.PAYPAL_CLIENT_SECRET), crypto: !!(env.NOWPAYMENTS_API_KEY && env.NOWPAYMENTS_IPN_SECRET) } }); });
  // ---- Webhook price alerts (Phase 7): subscriber CRUD + firing sweep.
  // Secret returned ONCE at creation; list never echoes it. Caps by plan.
  const WEBHOOK_CAPS = { free: 3, starter: 10, pro: 25, business: 100, local: 25 };
  app.post("/v1/webhooks", requireKey, async (req, res) => {
    const b = req.body || {};
    const url = validateWebhookUrl(b.url);
    const sym = String(b.symbol || "").toUpperCase();
    const dir = b.dir === "below" ? "below" : b.dir === "above" ? "above" : null;
    const target = Number(b.target);
    if (!url) return res.status(400).json({ error: "url must be a public https URL (no IP literals, port 443 only)" });
    if (!BY_SYM[sym] || !inScope(req.apiClient.scopes, BY_SYM[sym])) return res.status(403).json({ error: "symbol not in your key scope" });
    if (!dir || !Number.isFinite(target) || target <= 0) return res.status(400).json({ error: "dir above|below and positive target required" });
    if (!db) return res.status(503).json({ error: "storage unavailable" });
    const cap = WEBHOOK_CAPS[req.apiClient.plan] ?? 3;
    const secret = newWebhookSecret();
    // Cap counted inside the INSERT: count-then-insert let parallel
    // creates all read n<cap and all land, exceeding the plan cap.
    const [row] = await db`INSERT INTO webhook_alerts (client_id, url, secret, sym, dir, target, repeat)
      SELECT ${req.apiClient.id}, ${url}, ${secret}, ${sym}, ${dir}, ${target}, ${!!b.repeat}
      WHERE (SELECT count(*) FROM webhook_alerts WHERE client_id = ${req.apiClient.id} AND active) < ${cap}
      RETURNING id, created_at`;
    if (!row) return res.status(429).json({ error: `webhook alert cap reached (${cap} on your plan)` });
    res.status(201).json({ id: Number(row.id), url, symbol: sym, dir, target, repeat: !!b.repeat, secret,
      signature: "x-radar-signature: t=<unix>,v1=HMAC_SHA256(secret, t + '.' + body)", createdAt: row.created_at });
  });
  app.get("/v1/webhooks", requireKey, async (req, res) => {
    if (!db) return res.status(503).json({ error: "storage unavailable" });
    const rows = await db`SELECT id, url, sym, dir, target, repeat, active, last_fired_at, fail_count, created_at
      FROM webhook_alerts WHERE client_id = ${req.apiClient.id} ORDER BY id DESC LIMIT 100`;
    res.json({ webhooks: rows.map((r) => ({ ...r, id: Number(r.id) })) });
  });
  app.delete("/v1/webhooks/:id", requireKey, async (req, res) => {
    if (!db) return res.status(503).json({ error: "storage unavailable" });
    const rows = await db`DELETE FROM webhook_alerts WHERE id = ${Number(req.params.id) || 0} AND client_id = ${req.apiClient.id} RETURNING id`;
    if (!rows.length) return res.status(404).json({ error: "not found" });
    res.json({ deleted: true });
  });
  app.post("/v1/webhooks/:id/test", requireKey, async (req, res) => {
    if (!db) return res.status(503).json({ error: "storage unavailable" });
    const [row] = await db`SELECT * FROM webhook_alerts WHERE id = ${Number(req.params.id) || 0} AND client_id = ${req.apiClient.id}`;
    if (!row) return res.status(404).json({ error: "not found" });
    const event = { id: "evt_" + crypto.randomBytes(12).toString("hex"), type: "webhook.test",
      createdAt: new Date().toISOString(), data: { symbol: row.sym, dir: row.dir, target: row.target } };
    const out = await deliverWebhook({ url: row.url, secret: row.secret, event, fetchImpl });
    await db`INSERT INTO webhook_deliveries (alert_id, delivery_id, ok, status, attempts, error)
      VALUES (${row.id}, ${event.id}, ${out.ok}, ${out.status}, ${out.attempts}, ${out.error || null})`.catch(() => {});
    res.json({ delivered: out.ok, status: out.status, attempts: out.attempts });
  });
  // Firing sweep: every 60s against the shared overview snapshot.
  // One-shot alerts deactivate on fire; repeat re-arms after 1h.
  // 10 consecutive delivery failures deactivate (dead endpoint hygiene).
  let webhookSweepRunning = false;
  async function runWebhookSweep() {
    // Sequential delivery (up to ~34s per failing endpoint with retries)
    // can outlive the 60s interval; without this guard the next sweep
    // re-read the same active rows (last_fired_at not yet stamped) and
    // delivered every crossed alert again, in parallel.
    if (!db || webhookSweepRunning) return 0;
    webhookSweepRunning = true;
    try { return await runWebhookSweepInner(); }
    finally { webhookSweepRunning = false; }
  }
  async function runWebhookSweepInner() {
    // Deterministic order (post-962 audit): LIMIT 500 with no ORDER BY
    // could starve the same tail rows forever once active alerts pass
    // 500. Never-fired first, then longest-waiting.
    const rows = await db`SELECT * FROM webhook_alerts WHERE active AND (last_fired_at IS NULL OR last_fired_at < now() - interval '1 hour') ORDER BY last_fired_at ASC NULLS FIRST, id ASC LIMIT 500`;
    if (!rows.length) return 0;
    const body = await getOverview().catch(() => null);
    if (!body?.items) return 0;
    let fired = 0;
    for (const row of rows) {
      const item = body.items[row.sym];
      // A stale price never fires (post-962 audit): if the feed died
      // after crossing, a newly created alert "crossed" on a days-old
      // price and delivered as if it just happened. The alert stays
      // active and fires on the first fresh crossing instead.
      if (!item || item.stale || !crossed(row.dir, item.price, row.target)) continue;
      const event = { id: "evt_" + crypto.randomBytes(12).toString("hex"), type: "price.alert",
        createdAt: new Date().toISOString(),
        data: { symbol: row.sym, dir: row.dir, target: row.target, price: item.price, updated: body.updated } };
      const out = await deliverWebhook({ url: row.url, secret: row.secret, event, fetchImpl });
      fired++;
      await db`INSERT INTO webhook_deliveries (alert_id, delivery_id, ok, status, attempts, error)
        VALUES (${row.id}, ${event.id}, ${out.ok}, ${out.status}, ${out.attempts}, ${out.error || null})`.catch(() => {});
      const fails = out.ok ? 0 : (row.fail_count || 0) + 1;
      await db`UPDATE webhook_alerts SET last_fired_at = now(), fail_count = ${fails},
        active = ${row.repeat && fails < 10} WHERE id = ${row.id}`.catch(() => {});
    }
    return fired;
  }
  if (env.WEBHOOK_SWEEP !== "off") setInterval(() => runWebhookSweep().catch((e) => console.error("webhook sweep", e.message)), 60000).unref?.();
  return { runRetentionSweep, runWebhookSweep };
}
