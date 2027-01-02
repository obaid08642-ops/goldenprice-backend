// Post-962 deep audit (backend/security/billing/data/API/MCP/notifications):
// churn-discount perpetual re-claim + checkout stacking, payment ledger
// claim lost on apply failure, refund currency, free-key duplicate race,
// admin rotate on revoked rows, gateway MCP notification charge parity,
// privacy retention/suppression completeness, stale-price alert firing,
// webhook sweep ordering + delivery retention.
import { test } from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { readFileSync } from "node:fs";
import crypto from "node:crypto";
import { mountClients } from "../clients.js";
import { churnSaveEffect } from "../retention.js";
import { hashCode } from "../instant-key.js";
import { hashStatusToken } from "../api-key-hash.js";
import { exportByEmail, deleteByEmail, runRetention } from "../privacy-rights.js";
import { checkNativeAlerts } from "../native-price-alerts.js";
import worker, { KeyLimiter } from "../gateway/src/worker.js";
import { keyIdFor } from "../gateway/src/auth.js";

process.env.WEBHOOK_SWEEP = "off";
process.env.RETENTION_SWEEP = "off";
process.env.PAYPAL_CLIENT_ID = "cid";
process.env.PAYPAL_CLIENT_SECRET = "sec";
process.env.PAYPAL_WEBHOOK_ID = "wh";
process.env.RESEND_API_KEY = "rk";
process.env.NOWPAYMENTS_API_KEY = "np";
process.env.NOWPAYMENTS_IPN_SECRET = "test-ipn-secret";
const DAY = 864e5;
const dbSrc = readFileSync(new URL("../db.js", import.meta.url), "utf8");
const serverSrc = readFileSync(new URL("../server.js", import.meta.url), "utf8");
const telegramSrc = readFileSync(new URL("../telegram.js", import.meta.url), "utf8");

// Fake DB that simulates the SQL semantics actually written in the query
// text (status filters, lower(email), NOT EXISTS, conditional updates),
// so a missing predicate in production SQL fails these tests.
function harness({ overview = { items: { GOLD: { price: 2600, stale: false } }, updated: Date.now() } } = {}) {
  const rows = new Map(), ledger = new Map(), mails = [], queries = [];
  let seq = 100;
  const addRow = (over = {}) => {
    const row = { id: ++seq, email: "a@b.co", canonical_email: null, plan: "free",
      requested_plan: "pro", scopes: ["all"], requested_scopes: ["all"],
      status: "awaiting_payment", api_key: null, api_key_hash: null, api_key_prefix: null,
      status_token: "tok" + seq, status_token_hash: null, expires_at: null,
      provider: "card", provider_ref: null, billing_period: "monthly",
      auto_renew: false, subscription_id: null, save_discount_pct: 0,
      save_discount_claimed_at: null, save_paused_at: null, dunning_since: null,
      verify_code_hash: null, verify_expires_at: null, verify_attempts: 0, ...over };
    if (!row.status_token_hash) row.status_token_hash = hashStatusToken(row.status_token);
    rows.set(row.id, row); return row;
  };
  const state = { failActivateOnce: false, webhookRows: [], deliveries: [] };
  const db = (strings, ...vals) => {
    const q = strings.join("?").replace(/\s+/g, " ");
    queries.push({ q, vals });
    if (q.includes("CREATE TABLE") || q.includes("CREATE INDEX") || q.includes("CREATE UNIQUE INDEX")) return Promise.resolve([]);
    if (q.includes("INSERT INTO payment_events")) {
      const k = vals[0] + "|" + vals[1];
      if (ledger.has(k)) return Promise.resolve([]);
      ledger.set(k, { client_id: vals[2], kind: vals[3], amount: vals[4] });
      return Promise.resolve([{ id: ledger.size }]);
    }
    if (q.includes("DELETE FROM payment_events")) {
      const k = vals[0] + "|" + vals[1];
      return Promise.resolve(ledger.delete(k) ? [{ id: 1 }] : []);
    }
    if (q.includes("SELECT amount FROM payment_events")) {
      const caps = [...ledger.values()].filter((e) => e.client_id === vals[0] && e.kind === "capture");
      return Promise.resolve(caps.length ? [{ amount: caps[caps.length - 1].amount }] : []);
    }
    if (q.includes("INSERT INTO invoices")) return Promise.resolve([{ id: 9, number: "RP-1", issued_at: new Date() }]);
    if (q.includes("INSERT INTO webhook_deliveries")) { state.deliveries.push(vals); return Promise.resolve([]); }
    if (q.includes("FROM webhook_alerts WHERE active")) return Promise.resolve(state.webhookRows);
    if (q.includes("UPDATE webhook_alerts SET last_fired_at")) return Promise.resolve([]);
    // checkout discount inheritance
    if (q.includes("SELECT save_discount_pct FROM api_clients")) {
      let cand = [...rows.values()].filter((x) => x.save_discount_pct > 0);
      cand = q.includes("lower(email)") ? cand.filter((x) => x.email.toLowerCase() === String(vals[0]).toLowerCase())
        : cand.filter((x) => x.email === vals[0]);
      if (q.includes("status IN ('approved'")) cand = cand.filter((x) => ["approved", "expired"].includes(x.status));
      if (q.includes("NOT EXISTS") && [...rows.values()].some((x) =>
        x.status === "awaiting_payment" && x.save_discount_pct > 0 &&
        x.email.toLowerCase() === String(vals[0]).toLowerCase())) cand = [];
      const r = cand.pop();
      return Promise.resolve(r ? [{ save_discount_pct: r.save_discount_pct }] : []);
    }
    if (q.includes("INSERT INTO api_clients") && q.includes("awaiting_payment")) {
      const row = addRow({ email: vals[0], requested_plan: vals[1], requested_scopes: vals[2],
        status_token_hash: vals[3], provider: vals[4], billing_period: vals[5],
        auto_renew: vals[6], save_discount_pct: vals[7] });
      return Promise.resolve([{ id: row.id }]);
    }
    // free-key verify
    if (q.includes("verify_attempts = verify_attempts + 1")) {
      const r = rows.get(vals[0]);
      if (!r || r.status !== "pending_verification" || r.verify_attempts >= 5) return Promise.resolve([]);
      r.verify_attempts++; return Promise.resolve([{ verify_attempts: r.verify_attempts }]);
    }
    if (q.includes("count(*)::int AS n FROM api_clients")) return Promise.resolve([{ n: 0 }]);
    if (q.includes("UPDATE api_clients SET status = 'approved', plan = 'free'")) {
      const id = vals[vals.length - 1], r = rows.get(id);
      if (!r || r.status !== "pending_verification") return Promise.resolve([]);
      if (q.includes("NOT EXISTS") && [...rows.values()].some((x) =>
        x.id !== id && x.status === "approved" && x.plan === "free" &&
        x.canonical_email && x.canonical_email === r.canonical_email)) return Promise.resolve([]);
      Object.assign(r, { status: "approved", plan: "free", api_key_hash: vals[0] });
      return Promise.resolve([{ email: r.email }]);
    }
    // payment activation (activate())
    if (q.includes("UPDATE api_clients SET status = 'approved', plan = ?")) {
      if (state.failActivateOnce) { state.failActivateOnce = false; return Promise.reject(new Error("db down")); }
      const id = vals[vals.length - 1], r = rows.get(id);
      Object.assign(r, { status: "approved", plan: vals[0], expires_at: vals[1], provider: vals[2] });
      return Promise.resolve([]);
    }
    if (q.includes("billing_period = ?")) {
      const r = rows.get(vals[5]);
      if (r) Object.assign(r, { billing_period: vals[0], save_discount_pct: 0, dunning_since: null });
      return Promise.resolve([]);
    }
    // discount consume across same-email rows
    if (q.includes("SET save_discount_pct = 0 WHERE lower(email)")) {
      for (const r of rows.values())
        if (r.email.toLowerCase() === String(vals[0]).toLowerCase() && r.id !== vals[1] &&
          (!q.includes("status = 'approved'") || r.status === "approved")) r.save_discount_pct = 0;
      return Promise.resolve([]);
    }
    // churn-save discount claim
    if (q.includes("SET save_discount_pct = ?")) {
      const r = rows.get(vals[2]);
      if (r) { r.save_discount_pct = vals[0]; if (q.includes("save_discount_claimed_at")) r.save_discount_claimed_at = new Date(); }
      return Promise.resolve([]);
    }
    // rotate
    if (q.includes("prev_api_key_hash = ?")) {
      const id = vals[4], r = rows.get(id);
      if (!r) return Promise.resolve([]);
      if (q.includes("status = 'approved'") && r.status !== "approved") return Promise.resolve([]);
      if (q.includes("IS NOT DISTINCT FROM") && (r.api_key_hash || null) !== (vals[5] ?? null)) return Promise.resolve([]);
      Object.assign(r, { api_key: null, api_key_hash: vals[0], api_key_prefix: vals[1] });
      return Promise.resolve([{ id }]);
    }
    if (q.includes("UPDATE api_clients SET status = 'disabled'")) {
      const r = rows.get(vals[vals.length - 1]);
      if (r) Object.assign(r, { status: "disabled", expires_at: vals[0] });
      return Promise.resolve([]);
    }
    if (q.includes("UPDATE api_clients SET expires_at = ?")) {
      const r = rows.get(vals[vals.length - 1]);
      if (r) r.expires_at = vals[0];
      return Promise.resolve([]);
    }
    if (q.includes("FROM api_clients WHERE id")) {
      const r = rows.get(vals[0]);
      if (!r) return Promise.resolve([]);
      if (q.includes("status_token") && !(r.status_token_hash === vals[1] || r.status_token === vals[2]))
        return Promise.resolve([]);
      return Promise.resolve([r]);
    }
    return Promise.resolve([]);
  };
  const routes = [];
  const app = { use: () => {}, get: (p, ...h) => routes.push({ method: "GET", path: p, h }),
    post: (p, ...h) => routes.push({ method: "POST", path: p, h }),
    delete: (p, ...h) => routes.push({ method: "DELETE", path: p, h }) };
  const fetchImpl = async (url) => {
    const reply = (o) => new Response(JSON.stringify(o), { status: 200, headers: { "content-type": "application/json" } });
    if (url.includes("/oauth2/token")) return reply({ access_token: "at" });
    if (url.includes("verify-webhook-signature")) return reply({ verification_status: "SUCCESS" });
    if (url.includes("/v2/checkout/orders")) return reply({ id: "ORD1", links: [{ rel: "approve", href: "https://paypal/approve" }] });
    if (url.includes("example.com")) return new Response("ok", { status: 200 });
    return reply({});
  };
  const mounted = mountClients({ app, okAdmin: () => true, okAdminPost: () => true,
    limited: () => false, clientIp: () => "1.1.1.1",
    EMAIL_RE: /^[^@\s]+@[^@\s]+(\.[^@\s]+)+$/,
    clean: (s, n) => String(s ?? "").trim().slice(0, n),
    getOverview: async () => overview, getRates: () => ({ rates: {} }),
    BY_SYM: { GOLD: { sym: "GOLD", kind: "precious" } }, CATALOG: [],
    sendMail: async (to, subject, text) => { mails.push({ to, subject, text }); return true; },
    sqlImpl: db, fetchImpl });
  async function call(method, path, body = {}, headers = {}, params = {}) {
    const route = routes.find((r) => r.method === method && r.path === path);
    assert.ok(route, `${method} ${path}`);
    const req = { method, path, query: {}, body, headers, params };
    const res = new EventEmitter();
    Object.assign(res, { statusCode: 200, body: null, headers: {},
      status(c) { this.statusCode = c; return this; }, json(b) { this.body = b; return this; },
      set(k, v) { if (typeof k === "object") Object.assign(this.headers, k); else this.headers[k] = v; return this; },
      get(k) { return this.headers[k]; }, end() { return this; },
      redirect(c, u) { this.statusCode = c; this.redirectTo = u; return this; } });
    for (const h of route.h) {
      let nexted = false;
      await h(req, res, () => { nexted = true; });
      if (!nexted && res.body !== null) break;
    }
    return res;
  }
  return { rows, addRow, mails, queries, state, call, mounted };
}
const ipn = (body) => ({ "x-nowpayments-sig":
  crypto.createHmac("sha512", "test-ipn-secret")
    .update(JSON.stringify(Object.fromEntries(Object.entries(body).sort()))).digest("hex") });

test("churn discount: once per year, never while one is already armed", async () => {
  const now = Date.now();
  const base = { plan: "pro", status: "approved", expires_at: new Date(now - DAY) };
  assert.equal(churnSaveEffect({ ...base, save_discount_pct: 30 }, "discount", now).ok, false,
    "already-armed discount cannot be re-claimed");
  assert.equal(churnSaveEffect({ ...base, save_discount_pct: 0,
    save_discount_claimed_at: new Date(now - 30 * DAY) }, "discount", now).ok, false,
    "consumed discount cannot be re-claimed next cycle (perpetual 30%)");
  assert.ok(churnSaveEffect({ ...base, save_discount_pct: 0,
    save_discount_claimed_at: new Date(now - 400 * DAY) }, "discount", now).ok,
    "after a year the offer returns");
  const h = harness();
  const row = h.addRow({ plan: "pro", status: "approved", expires_at: new Date(now - DAY) });
  let res = await h.call("POST", "/api/billing/churn-save",
    { id: row.id, token: row.status_token, action: "discount" });
  assert.equal(res.body.ok, true); assert.equal(row.save_discount_pct, 30);
  assert.ok(row.save_discount_claimed_at, "claim stamped");
  row.save_discount_pct = 0; // consumed by a payment
  res = await h.call("POST", "/api/billing/churn-save",
    { id: row.id, token: row.status_token, action: "discount" });
  assert.equal(res.statusCode, 400, "second claim in the same year refused");
  assert.equal(row.save_discount_pct, 0);
});

test("checkout discount: approved source only, case-insensitive, no stacking", async () => {
  const checkout = (h, email) => h.call("POST", "/api/billing/checkout",
    { email, plan: "pro", period: "monthly", scopes: ["all"] });
  // Disabled (refunded) source must not fund a discount.
  let h = harness();
  h.addRow({ email: "a@b.co", plan: "pro", status: "disabled", save_discount_pct: 30 });
  assert.equal((await checkout(h, "a@b.co")).body.amount, 19, "disabled source: full price");
  // Case variant of the account email still inherits (promised in mail).
  h = harness();
  h.addRow({ email: "A@B.co", plan: "pro", status: "approved", save_discount_pct: 30 });
  assert.equal((await checkout(h, "a@b.co")).body.amount, 13.3, "case-insensitive inheritance");
  // A second pre-created checkout cannot stack the one-time discount.
  h = harness();
  h.addRow({ email: "a@b.co", plan: "pro", status: "approved", save_discount_pct: 30 });
  assert.equal((await checkout(h, "a@b.co")).body.amount, 13.3, "first checkout discounted");
  assert.equal((await checkout(h, "a@b.co")).body.amount, 19, "second stacked checkout full price");
});

test("payment ledger: apply failure releases the claim so retry activates", async () => {
  const h = harness();
  const row = h.addRow({ status: "awaiting_payment", requested_plan: "pro" });
  const body = { order_id: `${row.id}:pro:monthly`, payment_id: "p1",
    payment_status: "finished", price_amount: 19, price_currency: "usd" };
  h.state.failActivateOnce = true;
  let res = await h.call("POST", "/api/billing/nowpayments", body, ipn(body));
  assert.equal(res.statusCode, 500, "provider told to retry");
  assert.notEqual(row.status, "approved");
  res = await h.call("POST", "/api/billing/nowpayments", body, ipn(body));
  assert.equal(res.statusCode, 200);
  assert.equal(row.status, "approved", "retry activates — claim was not burned");
  const exp = new Date(row.expires_at).getTime();
  await h.call("POST", "/api/billing/nowpayments", body, ipn(body));
  assert.equal(new Date(row.expires_at).getTime(), exp, "true replay still duplicate");
});

test("refund: non-USD amount fails closed, never partial-shorten math", async () => {
  const h = harness();
  const row = h.addRow({ plan: "pro", status: "approved", billing_period: "annual",
    expires_at: new Date(Date.now() + 300 * DAY) });
  const ev = { event_type: "PAYMENT.CAPTURE.REFUNDED",
    resource: { id: "RF1", custom_id: `${row.id}:pro:annual`,
      amount: { value: "10.00", currency_code: "EUR" } } };
  const res = await h.call("POST", "/api/billing/paypal", ev);
  assert.equal(res.statusCode, 200);
  assert.equal(row.status, "disabled",
    "EUR 10 against a USD capture is incomparable — access ends, not ~16 days off");
});

test("free key: second pending row for same inbox cannot also approve", async () => {
  const h = harness();
  h.addRow({ email: "a@b.co", canonical_email: "a@b.co", plan: "free", status: "approved" });
  const pending = h.addRow({ email: "a+tag@b.co", canonical_email: "a@b.co", plan: "free",
    status: "pending_verification", verify_expires_at: new Date(Date.now() + 600e3) });
  pending.verify_code_hash = hashCode("123456", pending.id);
  const res = await h.call("POST", "/api/keys/verify",
    { id: pending.id, token: pending.status_token, code: "123456" });
  assert.equal(res.statusCode, 409, "one active free key per inbox");
  assert.equal(pending.status, "pending_verification");
  assert.ok(dbSrc.includes("api_clients_one_free_per_inbox"),
    "partial unique index enforces it under true concurrency");
});

test("admin rotate: revoked/disabled rows get no fresh key", async () => {
  const h = harness();
  const row = h.addRow({ plan: "pro", status: "revoked", api_key_hash: null });
  const res = await h.call("POST", "/api/admin/clients/:id/rotate", {}, {}, { id: String(row.id) });
  assert.equal(res.statusCode, 409);
  assert.equal(row.api_key_hash, null, "no key minted on a revoked row");
  assert.ok(!h.mails.some((m) => /rotated/.test(m.subject)), "no key emailed");
});

test("gateway MCP: notifications/* are not charged (origin parity)", async (t) => {
  const prevFetch = globalThis.fetch, prevCaches = globalThis.caches;
  globalThis.caches = undefined;
  globalThis.fetch = async () => new Response(null, { status: 202 });
  t.after(() => { globalThis.fetch = prevFetch; globalThis.caches = prevCaches; });
  const KEY = "gp_" + "7".repeat(36);
  const kv = new Map(), doStore = new Map();
  const env = { GATEWAY_SECRET: "gw-secret", ORIGIN_URL: "https://origin.example",
    KEYS: { get: async (k, ty) => { const v = kv.get(k); return v == null ? null : ty === "json" ? JSON.parse(v) : v; },
      put: async (k, v) => kv.set(k, v), delete: async (k) => kv.delete(k) },
    LIMITER: { idFromName: (n) => n, get: (name) => {
      const lim = new KeyLimiter({ storage: {
        get: async (k) => structuredClone(doStore.get(name + k)),
        put: async (k, v) => doStore.set(name + k, structuredClone(v)),
        setAlarm: async () => {}, getAlarm: async () => null } }, env);
      return { fetch: (u, o) => lim.fetch(new Request(u, o)) };
    } } };
  kv.set(`key:${await keyIdFor("gw-secret", KEY)}`, JSON.stringify({
    clientId: 1, plan: "pro", planName: "Pro", scopes: ["all"], status: "approved",
    expiresAt: null, freshnessSec: 60, grandfathered: false,
    costs: { single: 1, rates: 2, symbols: 5, chart: 10, local: 10, overview: 25 },
    limits: { perMin: 300, daily: 10500, monthly: 210000, bandwidthMB: 2048 },
    baseDay: 0, baseDayDate: new Date().toISOString().slice(0, 10),
    baseMonth: 0, baseMonthYm: new Date().toISOString().slice(0, 7), baseBytesMonth: 0 }));
  const res = await worker.fetch(new Request("https://api.radarprice.org/mcp", {
    method: "POST", headers: { "x-api-key": KEY, "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }) }), env);
  assert.equal(res.status, 202);
  const st = [...doStore.values()][0];
  assert.equal(st?.day?.n || 0, 0, "notification debited 0 credits at the gateway");
  assert.deepEqual(Object.keys(st?.pending || {}), [], "nothing pending flush");
});

test("privacy: suppressions exported, other requests anonymised, verified retention", async () => {
  const seen = [];
  const sql = (strings, ...vals) => {
    const q = strings.join("?").replace(/\s+/g, " ");
    seen.push(q);
    if (q.includes("FROM email_suppressions")) return Promise.resolve([{ email: "a@b.co", reason: "bounce", created_at: new Date() }]);
    if (q.includes("SELECT id FROM api_clients")) return Promise.resolve([]);
    if (q.includes("UPDATE privacy_requests")) return Promise.resolve([1, 1]);
    return Promise.resolve([]);
  };
  const out = await exportByEmail(sql, "a@b.co");
  assert.equal(out.emailSuppressions?.length, 1, "suppression record is email-linked data");
  const summary = await deleteByEmail(sql, "a@b.co");
  assert.equal(summary.privacyRequestsAnonymized, 2,
    "other pending/verified requests for the address lose email+token");
  seen.length = 0;
  await runRetention(sql);
  assert.ok(seen.some((q) => q.includes("DELETE FROM privacy_requests") && q.includes("'verified'")),
    "verified-but-never-executed requests expire with their token");
  assert.ok(seen.some((q) => q.includes("DELETE FROM webhook_deliveries")),
    "webhook delivery log is retention-bounded");
});

test("alerts: stale price never latches a crossing (native + webhook + twins)", async () => {
  let sent = 0, latched = 0;
  const row = { id: 1, token: "t".repeat(30), sym: "GOLD", dir: "above", target: 2000,
    label: "", lang: "en", cc: "", crossed_at: null, platform: "android", token_kind: "fcm" };
  const stale = { GOLD: { price: 2600, t: Date.now() - 2 * DAY, src: "feed" } };
  let stats = await checkNativeAlerts({ rows: [row], prices: stale,
    send: async () => { sent++; return { ok: true }; },
    markFired: async () => {}, markCrossed: async () => { latched++; },
    pruneToken: async () => {}, pathFor: () => "/en/", site: "https://radarprice.org",
    nameFor: () => "Gold", attempts: new Map() });
  assert.equal(sent, 0, "2-day-old gold price does not fire a native alert");
  assert.equal(latched, 0, "and does not latch");
  assert.equal(stats.fired, 0);
  const fresh = { GOLD: { price: 2600, t: Date.now(), src: "feed" } };
  stats = await checkNativeAlerts({ rows: [row], prices: fresh,
    send: async () => { sent++; return { ok: true }; },
    markFired: async () => {}, markCrossed: async () => { latched++; },
    pruneToken: async () => {}, pathFor: () => "/en/", site: "https://radarprice.org",
    nameFor: () => "Gold", attempts: new Map() });
  assert.equal(sent, 1, "fresh crossing still fires");
  // Webhook sweep: stale overview item is skipped, order is deterministic.
  const h = harness({ overview: { items: { GOLD: { price: 2600, stale: true } }, updated: Date.now() - 2 * DAY } });
  h.state.webhookRows = [{ id: 5, client_id: 1, url: "https://example.com/hook",
    secret: "whsec_x", sym: "GOLD", dir: "above", target: 2000, repeat: false, fail_count: 0 }];
  assert.equal(await h.mounted.runWebhookSweep(), 0, "stale price does not deliver a webhook");
  assert.ok(h.queries.some(({ q }) => q.includes("FROM webhook_alerts WHERE active") && q.includes("ORDER BY")),
    "sweep order deterministic (no starvation past LIMIT 500)");
  // Email/push/telegram twins carry the same fresh-crossing gate.
  assert.ok(serverSrc.includes("freshCrossed"), "server email/push twins gate on freshness");
  assert.ok(telegramSrc.includes("item?.stale"), "telegram twin gates on freshness");
});

test("db indexes: payment ledger by client, webhook deliveries by alert/age", () => {
  assert.ok(dbSrc.includes("payment_events_client"), "refund/privacy client lookups indexed");
  assert.ok(dbSrc.includes("webhook_deliveries_alert"), "delivery FK indexed");
  assert.ok(dbSrc.includes("save_discount_claimed_at"), "discount claim column migrated");
});
