// Post-960 deep audit (backend/data/security/billing/notifications/API):
// MFA gate bypass on client-admin mutations, gateway proxy-cache scope
// leak, annual-refund math, webhook-cap race, email-alert cap,
// newsletter token rotation/mail-bomb, scope case normalisation,
// privacy export/delete completeness + token expiry, telegram per-chat
// rate limit.
import { test } from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { readFileSync } from "node:fs";
import crypto from "node:crypto";
import * as plans from "../plans.js";
const { validateScopes } = plans;
const normalizeScopes = plans.normalizeScopes || (() => null);
import { mountClients } from "../clients.js";
import { mountEmailSuppression } from "../email-suppression.js";
import { exportByEmail, deleteByEmail, mountPrivacyRights, sha256 } from "../privacy-rights.js";
import * as dbMod from "../db.js";
const MAX_EMAIL_ALERTS_PER_EMAIL = dbMod.MAX_EMAIL_ALERTS_PER_EMAIL;
import worker, { KeyLimiter } from "../gateway/src/worker.js";
import { keyIdFor } from "../gateway/src/auth.js";

process.env.WEBHOOK_SWEEP = "off";
process.env.RETENTION_SWEEP = "off";
const serverSrc = readFileSync(new URL("../server.js", import.meta.url), "utf8");
const dbSrc = readFileSync(new URL("../db.js", import.meta.url), "utf8");
const telegramSrc = readFileSync(new URL("../telegram.js", import.meta.url), "utf8");

test("scopes: case variants normalise to the canonical stored form", () => {
  // validateScopes accepted cc:eg (it upper-cases for the dataset check)
  // but the scope was stored verbatim and every later check looks for
  // cc:EG — a paid Local key whose country scope could never match.
  assert.equal(validateScopes("local", ["cc:eg"], {}, ["EG"]), null);
  assert.deepEqual(normalizeScopes(["cc:eg", "sym:gold", "kind:CRYPTO", "ALL", " cc:sa "]),
    ["cc:EG", "sym:GOLD", "kind:crypto", "all", "cc:SA"]);
  assert.deepEqual(normalizeScopes("nope"), []);
  assert.deepEqual(normalizeScopes([42, null, "sym:BTC"]), ["sym:BTC"]);
});

// ---- mounted clients harness ----
function harness({ db, okAdmin = () => true, okAdminPost } = {}) {
  const routes = [];
  const app = { use: () => {}, get: (p, ...h) => routes.push({ method: "GET", path: p, h }),
    post: (p, ...h) => routes.push({ method: "POST", path: p, h }),
    delete: (p, ...h) => routes.push({ method: "DELETE", path: p, h }) };
  const mounted = mountClients({ app, okAdmin, okAdminPost, limited: () => false,
    clientIp: () => "1.1.1.1", EMAIL_RE: /^[^@\s]+@[^@\s]+(\.[^@\s]+)+$/,
    clean: (s, n) => String(s ?? "").trim().slice(0, n),
    getOverview: async () => ({ items: { GOLD: { price: 2600 } }, updated: Date.now() }),
    getRates: () => ({ rates: {} }), BY_SYM: { GOLD: { sym: "GOLD", kind: "precious" } },
    CATALOG: [], sendMail: async () => true, sqlImpl: db,
    fetchImpl: async () => new Response("{}", { status: 200 }) });
  async function call(method, path, body = {}, headers = {}) {
    const route = routes.find((r) => r.method === method && r.path === path);
    assert.ok(route, `${method} ${path}`);
    const req = { method, path, query: {}, body, headers, params: {} };
    const res = new EventEmitter();
    Object.assign(res, { statusCode: 200, body: null, headers: {},
      status(c) { this.statusCode = c; return this; }, json(b) { this.body = b; return this; },
      set(k, v) { if (typeof k === "object") Object.assign(this.headers, k); else this.headers[k] = v; return this; },
      get(k) { return this.headers[k]; }, end() { return this; } });
    for (const h of route.h) {
      let nexted = false;
      await h(req, res, () => { nexted = true; });
      if (!nexted && res.body !== null) break; // handler answered; chain ends
    }
    return res;
  }
  return { call, mounted };
}

test("admin MFA: client mutations require the post gate, reads do not", async () => {
  const db = () => Promise.resolve([]);
  // Token alone passes okAdmin; ADMIN_MFA_REQUIRED makes okAdminPost fail.
  const h = harness({ db, okAdmin: () => true, okAdminPost: () => false });
  const mut = await h.call("POST", "/api/admin/clients/:id/reject", { note: "x" });
  assert.equal(mut.statusCode, 401, "reject must not bypass MFA");
  const issue = await h.call("POST", "/api/admin/clients/issue",
    { email: "a@b.co", plan: "pro", scopes: ["all"] });
  assert.equal(issue.statusCode, 401, "issue must not bypass MFA");
  // Suppression removal is a mutation too.
  const routes = [];
  const app = { post: (p, ...hh) => routes.push({ p, hh }), get: (p, ...hh) => routes.push({ p, hh }) };
  mountEmailSuppression({ app, sql: db, okAdmin: () => true, okAdminPost: () => false,
    expressText: (req, res, next) => next() });
  const route = routes.find((r) => r.p === "/api/admin/email-suppressions/remove");
  const res = { statusCode: 200, status(c) { this.statusCode = c; return this; }, json() { return this; } };
  await route.hh[route.hh.length - 1]({ body: { email: "a@b.co" } }, res);
  assert.equal(res.statusCode, 401, "suppression remove must not bypass MFA");
  assert.ok(serverSrc.includes("mountClients({ app, okAdmin, okAdminPost"),
    "server wires the post gate into clients");
});

test("billing: partial refund of an ANNUAL plan shortens, never disables", async () => {
  process.env.NOWPAYMENTS_IPN_SECRET = "test-ipn-secret";
  const exp = new Date(Date.now() + 300 * 864e5);
  const row = { id: 42, email: "a@b.co", status: "approved", plan: "pro",
    requested_plan: "pro", billing_period: "annual", expires_at: exp,
    auto_renew: false, subscription_id: null, save_discount_pct: 0,
    save_paused_at: null, dunning_since: null, provider: "crypto", provider_ref: "1" };
  const updates = [];
  const db = (strings, ...vals) => {
    const q = strings.join("?");
    if (q.includes("SELECT id, email, status, plan, requested_plan")) return Promise.resolve([row]);
    if (q.includes("INSERT INTO payment_events")) return Promise.resolve([{ id: 1 }]);
    if (q.includes("INSERT INTO invoices")) return Promise.resolve([{ id: 9, issued_at: new Date() }]);
    if (q.includes("UPDATE api_clients")) { updates.push({ q, vals }); return Promise.resolve([]); }
    return Promise.resolve([]);
  };
  const h = harness({ db });
  // Half of the annual price (pro annual = 19*10 = 190). The old code
  // compared against the MONTHLY price (19): 95 >= 19 disabled the key
  // outright with ~300 paid days left.
  const body = { order_id: "42:pro:annual", payment_id: "777",
    payment_status: "refunded", price_amount: 95, price_currency: "usd" };
  const sorted = JSON.stringify(Object.fromEntries(Object.entries(body).sort()));
  const sig = crypto.createHmac("sha512", "test-ipn-secret").update(sorted).digest("hex");
  const res = await h.call("POST", "/api/billing/nowpayments", body,
    { "x-nowpayments-sig": sig });
  assert.equal(res.statusCode, 200);
  const disable = updates.find((u) => u.q.includes("status = 'disabled'"));
  assert.equal(disable, undefined, "partial annual refund must not disable");
  const shorten = updates.find((u) => u.q.includes("partial refund"));
  assert.ok(shorten, "expiry shortened instead");
  const until = shorten.vals.find((v) => v instanceof Date);
  const removedDays = (exp - until) / 864e5;
  assert.ok(Math.abs(removedDays - 182.5) < 1, `removed ~182.5d of 365, got ${removedDays}`);
});

test("webhooks: plan cap is enforced atomically under concurrency", async () => {
  let active = 2; // free cap is 3: exactly one of two creates may land
  const db = (strings, ...vals) => {
    const q = strings.join("?");
    if (q.includes("FROM api_clients WHERE api_key_hash"))
      return Promise.resolve([{ id: 7, plan: "free", scopes: ["all"], status: "approved",
        expires_at: null, approved_at: new Date() }]);
    if (q.includes("FROM api_hits")) return Promise.resolve([{ d: 0, m: 0, b: 0 }]);
    if (q.includes("count(*)::int AS n FROM webhook_alerts") && !q.includes("INSERT"))
      return Promise.resolve([{ n: active }]);
    if (q.includes("INSERT INTO webhook_alerts")) {
      // Emulate Postgres: the atomic form re-counts inside the insert.
      if (q.includes("SELECT count(*)") && active >= 3) return Promise.resolve([]);
      active++;
      return Promise.resolve([{ id: active, created_at: new Date() }]);
    }
    return Promise.resolve([]);
  };
  const h = harness({ db });
  const key = "gp_" + "a".repeat(36);
  const mk = () => h.call("POST", "/v1/webhooks",
    { url: "https://example.com/hook", symbol: "GOLD", dir: "above", target: 3000 },
    { "x-api-key": key });
  const [r1, r2] = await Promise.all([mk(), mk()]);
  assert.deepEqual([r1.statusCode, r2.statusCode].sort(), [201, 429]);
  assert.equal(active, 3, "cap never exceeded");
});

// ---- gateway proxy cache scope leak ----
const GW_SECRET = "gw-test-secret";
async function gwEnv(recs) {
  const kv = new Map(), doStore = new Map();
  const env = { GATEWAY_SECRET: GW_SECRET, ORIGIN_URL: "https://origin.example",
    KEYS: { get: async (k, t) => { const v = kv.get(k); return v == null ? null : t === "json" ? JSON.parse(v) : v; },
      put: async (k, v) => kv.set(k, v), delete: async (k) => kv.delete(k) },
    LIMITER: { idFromName: (n) => n, get: (name) => {
      const lim = new KeyLimiter({ storage: {
        get: async (k) => structuredClone(doStore.get(name + k)),
        put: async (k, v) => doStore.set(name + k, structuredClone(v)),
        setAlarm: async () => {}, getAlarm: async () => null } }, env);
      return { fetch: (u, o) => lim.fetch(new Request(u, o)) };
    } } };
  for (const [key, rec] of recs)
    kv.set(`key:${await keyIdFor(GW_SECRET, key)}`, JSON.stringify(rec));
  return env;
}
const gwRec = (over = {}) => ({ clientId: 1, plan: "local", planName: "Local",
  scopes: ["cc:EG"], status: "approved", expiresAt: null, freshnessSec: 60,
  grandfathered: false, costs: { single: 1, rates: 2, symbols: 5, chart: 10, local: 10, overview: 25 },
  limits: { perMin: 300, daily: 10500, monthly: 210000, bandwidthMB: 2048 },
  baseDay: 0, baseDayDate: new Date().toISOString().slice(0, 10),
  baseMonth: 0, baseMonthYm: new Date().toISOString().slice(0, 7), baseBytesMonth: 0, ...over });

test("gateway: proxy cache never serves one key's scoped body to another", async (t) => {
  const store = new Map();
  const prevCaches = globalThis.caches, prevFetch = globalThis.fetch;
  globalThis.caches = { default: {
    match: async (req) => { const hit = store.get(req.url); return hit ? hit.clone() : null; },
    put: async (req, res) => store.set(req.url, res.clone()) } };
  const EG = "gp_" + "1".repeat(36), ALL = "gp_" + "2".repeat(36),
    NOSCOPE = "gp_" + "3".repeat(36), GOLD = "gp_" + "4".repeat(36);
  globalThis.fetch = async (url, opts) => {
    const key = opts.headers.get("x-api-key");
    const path = new URL(url).pathname;
    if (path === "/v1/local")
      return Response.json({ countries: key === ALL ? ["EG", "SA"] : ["EG"] });
    if (path === "/v1/price/GOLD")
      return key === GOLD ? Response.json({ symbol: "GOLD", price: 2600 })
        : Response.json({ error: "symbol not included in your key scope" }, { status: 403 });
    return Response.json({ error: "nf" }, { status: 404 });
  };
  t.after(() => { globalThis.caches = prevCaches; globalThis.fetch = prevFetch; });
  const env = await gwEnv([
    [EG, gwRec({ clientId: 1, scopes: ["cc:EG"] })],
    [ALL, gwRec({ clientId: 2, scopes: ["all"] })],
    [NOSCOPE, gwRec({ clientId: 3, plan: "pro", planName: "Pro", scopes: ["sym:BTC"] })],
    [GOLD, gwRec({ clientId: 4, plan: "pro", planName: "Pro", scopes: ["sym:GOLD"] })],
  ]);
  const get = (path, key) => worker.fetch(new Request(`https://api.radarprice.org${path}`,
    { headers: { "x-api-key": key } }), env);
  // Local list is scope-filtered at origin; the EG-filtered body must not
  // be replayed to the all-scope key (or vice versa).
  assert.deepEqual((await (await get("/v1/local", EG)).json()).countries, ["EG"]);
  assert.deepEqual((await (await get("/v1/local", ALL)).json()).countries, ["EG", "SA"],
    "all-scope key got the cc:EG key's cached list");
  // Unit/currency price: scope is checked at origin only, so a cached
  // 200 must never answer an out-of-scope key.
  assert.equal((await get("/v1/price/GOLD?unit=gram", GOLD)).status, 200);
  assert.equal((await get("/v1/price/GOLD?unit=gram", NOSCOPE)).status, 403,
    "out-of-scope key served from proxy cache");
});

test("email alerts: per-email cap like every twin; newsletter no token rotation", () => {
  assert.equal(MAX_EMAIL_ALERTS_PER_EMAIL, 10);
  assert.ok(/INSERT INTO alerts[\s\S]{0,400}SELECT count\(\*\) FROM alerts/.test(dbSrc),
    "addAlert counts inside the insert (atomic cap)");
  assert.ok(serverSrc.includes('"alert limit reached"') || serverSrc.includes("alert limit"),
    "server maps the cap to a client error, not 503");
  assert.ok(serverSrc.includes("email_subscriptions.confirmed_at IS NOT NULL"),
    "re-subscribe of a confirmed address keeps its token");
  assert.ok(serverSrc.includes("already-subscribed") || serverSrc.includes("already subscribed"),
    "confirmed re-subscribe sends no new confirm mail");
});

test("privacy: export/delete cover invoices + webhook alerts; token expires", async () => {
  const rules = [
    [/SELECT id FROM api_clients/, [{ id: 7 }]],
    [/FROM api_clients/, [{ id: 7, email: "a@b.co", plan: "pro" }]],
    [/FROM invoices/, [{ number: "RP-2027-000001", amount: 19, email: "a@b.co" }]],
    [/FROM webhook_alerts/, [{ id: 3, url: "https://example.com/h", sym: "GOLD", secret: "whsec_x" }]],
    [/DELETE FROM api_hits/, [1]], [/UPDATE payment_events/, [1]],
    [/UPDATE invoices/, [1]], [/DELETE FROM webhook_alerts/, [1]],
    [/DELETE FROM retention_events/, [1, 1]],
    [/DELETE FROM api_clients/, [1]], [/DELETE FROM api_keys/, [1]],
    [/DELETE FROM alerts/, [1]], [/DELETE FROM contact_messages/, [1]],
    [/DELETE FROM email_subscriptions/, [1]],
  ];
  const fake = () => {
    const sql = (strings, ...vals) => {
      const q = strings.join("?").replace(/\s+/g, " ");
      for (const [re, rows] of rules) if (re.test(q)) return Promise.resolve(rows);
      return Promise.resolve([]);
    };
    return sql;
  };
  const out = await exportByEmail(fake(), "a@b.co");
  assert.equal(out.invoices?.length, 1, "invoices exported");
  assert.equal(out.webhookAlerts?.length, 1, "webhook alerts exported");
  assert.ok(!JSON.stringify(out).includes("whsec_x"), "webhook secret never exported");
  const s = await deleteByEmail(fake(), "a@b.co");
  assert.equal(s.invoicesAnonymized, 1);
  assert.equal(s.webhookAlerts, 1);
  assert.equal(s.retentionEvents, 2);

  // Confirmation token older than the promised 30 days must not execute.
  const routes = [];
  const app = { post: (p, ...hh) => routes.push({ p, hh }), get: (p, ...hh) => routes.push({ p, hh }) };
  const old = { id: 5, email: "a@b.co", kind: "export", status: "pending",
    token_hash: sha256("tok"), created_at: new Date(Date.now() - 31 * 864e5) };
  const sql = (strings) => Promise.resolve(
    strings.join("?").includes("FROM privacy_requests") ? [old] : []);
  mountPrivacyRights({ app, sql, okAdmin: () => false, okAdminPost: () => false,
    limited: () => false, clientIp: () => "1.1.1.1", sendMail: async () => true,
    clean: (v, n) => String(v ?? "").slice(0, n), EMAIL_RE: /@/ });
  const route = routes.find((r) => r.p === "/api/privacy/execute");
  const res = { statusCode: 200, status(c) { this.statusCode = c; return this; },
    json(b) { this.body = b; return this; } };
  await route.hh[route.hh.length - 1]({ body: { id: 5, token: "tok" } }, res);
  assert.equal(res.statusCode, 403, "31-day-old confirmation code refused");
});

test("telegram: per-chat rate limit on the webhook", () => {
  assert.ok(/limited\([^)]*chat/i.test(telegramSrc),
    "one chat cannot burn the shared Telegram-IP budget");
});
