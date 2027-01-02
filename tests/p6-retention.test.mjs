// Phase 6 slice C: annual config, auto-renew subscription checkout +
// sale webhook, dunning, renewal reminders, churn-save, double opt-in
// copy, sandbox-sender guard. All payments/email mocked.
import { test } from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { periodPrice, periodDays, mailFrom, lifecycleAction, lifecycleEmail, churnSaveEffect, optInEmail } from "../retention.js";
import { mountClients } from "../clients.js";
import { hashStatusToken } from "../api-key-hash.js";

process.env.PAYPAL_CLIENT_ID = "cid"; process.env.PAYPAL_CLIENT_SECRET = "sec";
process.env.PAYPAL_WEBHOOK_ID = "wh"; process.env.RESEND_API_KEY = "rk";
process.env.PAYPAL_PLAN_PRO_ANNUAL = "P-PRO-ANNUAL";
process.env.SITE_URL = "https://radarprice.org"; process.env.API_PUBLIC_URL = "https://api.radarprice.org";
const DAY = 864e5;

test("annual = 10x monthly, 365d; discount applies", () => {
  assert.equal(periodPrice("pro", "monthly"), 19);
  assert.equal(periodPrice("pro", "annual"), 190);
  assert.equal(periodPrice("starter", "annual", 30), 49);
  assert.equal(periodDays("annual"), 365);
  assert.equal(periodPrice("free", "annual"), 0);
});

test("sandbox sender refused unless explicitly allowed", () => {
  assert.equal(mailFrom({}), null);
  assert.equal(mailFrom({ MAIL_FROM: "Radar Price <onboarding@resend.dev>" }), null);
  assert.match(mailFrom({ MAIL_ALLOW_SANDBOX: "1" }), /resend\.dev/);
  assert.equal(mailFrom({ MAIL_FROM: "Radar Price <alerts@mail.radarprice.org>" }), "Radar Price <alerts@mail.radarprice.org>");
});

test("lifecycle decisions: reminders, charge-soon, dunning stages, churn-save", () => {
  const now = Date.now();
  const base = { plan: "pro", status: "approved", auto_renew: false };
  assert.equal(lifecycleAction({ ...base, expires_at: new Date(now + 7 * DAY) }, now).kind, "renewal-reminder-7");
  assert.equal(lifecycleAction({ ...base, expires_at: new Date(now + 1 * DAY) }, now).kind, "renewal-reminder-1");
  assert.equal(lifecycleAction({ ...base, expires_at: new Date(now + 5 * DAY) }, now), null);
  assert.equal(lifecycleAction({ ...base, auto_renew: true, expires_at: new Date(now + 7 * DAY) }, now).kind, "renewal-charge-soon");
  assert.equal(lifecycleAction({ ...base, auto_renew: true, dunning_since: new Date(now - 3 * DAY), expires_at: new Date(now - DAY) }, now).kind, "dunning-2");
  assert.equal(lifecycleAction({ ...base, auto_renew: true, dunning_since: new Date(now - 9 * DAY), expires_at: new Date(now - 8 * DAY) }, now).kind, "dunning-3");
  assert.equal(lifecycleAction({ ...base, expires_at: new Date(now - 2 * DAY) }, now).kind, "churn-save");
  assert.equal(lifecycleAction({ ...base, plan: "free", expires_at: new Date(now + DAY) }, now), null);
  const m = lifecycleEmail({ plan: "pro", expires_at: new Date(now) }, { kind: "churn-save" });
  assert.match(m.text, /30% off/); assert.match(m.text, /\$190/);
});

test("churn-save effects incl pause once/year", () => {
  const now = Date.now();
  const row = { plan: "pro", expires_at: new Date(now + 2 * DAY) };
  const pause = churnSaveEffect(row, "pause", now);
  assert.ok(pause.ok && pause.expiresAt.getTime() >= now + 31 * DAY);
  assert.equal(churnSaveEffect({ ...row, save_paused_at: new Date(now - 10 * DAY) }, "pause", now).ok, false);
  assert.equal(churnSaveEffect(row, "discount", now).saveDiscountPct, 30);
  assert.equal(churnSaveEffect(row, "downgrade", now).plan, "free");
  assert.equal(churnSaveEffect({ plan: "free" }, "pause", now).ok, false);
  assert.match(optInEmail("newsletter", "https://x/confirm?t=1").text, /confirm/i);
  assert.match(optInEmail("alerts", "https://x", "ar").subject, /أكّد/);
});

// ---- mounted harness (mock db + PayPal fetch + mail) ----
function harness() {
  const rows = new Map(), ledger = new Map(), retention = new Set(), mails = [], calls = [];
  let seq = 5000;
  const addRow = (over = {}) => { const row = { id: ++seq, email: "a@b.co", plan: "free", requested_plan: "pro", scopes: ["all"], requested_scopes: ["all"], status: "awaiting_payment", api_key: null, status_token: "tok" + seq, expires_at: null, provider: "card", provider_ref: null, billing_period: "monthly", auto_renew: false, subscription_id: null, save_discount_pct: 0, save_paused_at: null, dunning_since: null, ...over }; rows.set(row.id, row); return row; };
  const db = (strings, ...vals) => {
    const q = strings.join("?");
    if (q.includes("CREATE TABLE")) return Promise.resolve([]);
    if (q.includes("INSERT INTO payment_events")) { const k = vals[0] + "|" + vals[1]; if (ledger.has(k)) return Promise.resolve([]); ledger.set(k, 1); return Promise.resolve([{ id: 1 }]); }
    if (q.includes("INSERT INTO retention_events")) { const k = vals.join("|"); if (retention.has(k)) return Promise.resolve([]); retention.add(k); return Promise.resolve([{ id: 1 }]); }
    if (q.includes("INSERT INTO api_clients")) { const row = addRow({ email: vals[0], requested_plan: vals[1], requested_scopes: vals[2], status_token: vals[3], provider: vals[4], billing_period: vals[5], auto_renew: vals[6], save_discount_pct: vals[7] }); return Promise.resolve([{ id: row.id }]); }
    if (q.includes("save_discount_pct > 0")) { const r = [...rows.values()].filter((x) => x.email === vals[0] && x.save_discount_pct > 0).pop(); return Promise.resolve(r ? [{ save_discount_pct: r.save_discount_pct }] : []); }
    if (q.includes("WHERE subscription_id")) { const r = [...rows.values()].filter((x) => x.subscription_id === vals[0]).pop(); return Promise.resolve(r ? [r] : []); }
    if (q.includes("status_token_hash")) { const r = rows.get(vals[0]); return Promise.resolve(r && (hashStatusToken(r.status_token) === vals[1] || r.status_token === vals[2]) ? [r] : []); }
    if (q.includes("plan <> 'free'")) return Promise.resolve([...rows.values()].filter((r) => r.plan !== "free" && r.expires_at));
    if (q.includes("FROM api_clients WHERE id")) { const r = rows.get(vals[0]); return Promise.resolve(r ? [r] : []); }
    if (q.includes("status = 'approved'") && q.includes("provider_ref")) { const [plan, until, provider, ref, keyHash, keyPrefix, id] = vals; const r = rows.get(id); Object.assign(r, { status: "approved", plan, expires_at: until, provider, provider_ref: ref, api_key: null, api_key_hash: r.api_key_hash || keyHash, api_key_prefix: keyPrefix }); return Promise.resolve([{ email: r.email }]); }
    if (q.includes("billing_period = ?")) { const r = rows.get(vals[5]); if (r) Object.assign(r, { billing_period: vals[0], subscription_id: vals[1] ?? r.subscription_id, auto_renew: vals[2], dunning_since: null, save_discount_pct: 0 }); return Promise.resolve([]); }
    if (q.includes("SET subscription_id")) { const r = rows.get(vals[1]); if (r) r.subscription_id = vals[0]; return Promise.resolve([]); }
    if (q.includes("dunning_since = COALESCE")) { const r = rows.get(vals[0]); if (r) r.dunning_since ??= new Date(); return Promise.resolve([]); }
    if (q.includes("auto_renew = false WHERE subscription_id")) { for (const r of rows.values()) if (r.subscription_id === vals[0]) r.auto_renew = false; return Promise.resolve([]); }
    if (q.includes("save_paused_at = now()")) { const r = rows.get(vals[2]); Object.assign(r, { status: "approved", expires_at: vals[0], save_paused_at: new Date() }); return Promise.resolve([]); }
    if (q.includes("lower(email)")) { for (const r of rows.values()) if (r.email.toLowerCase() === String(vals[0]).toLowerCase() && r.id !== vals[1] && r.status === "approved") r.save_discount_pct = 0; return Promise.resolve([]); }
    if (q.includes("SET save_discount_pct")) { const r = rows.get(vals[2]); r.save_discount_pct = vals[0]; return Promise.resolve([]); }
    if (q.includes("SET plan = 'free'")) { const r = rows.get(vals[1]); Object.assign(r, { plan: "free", auto_renew: false }); return Promise.resolve([]); }
    if (q.includes("SET auto_renew = false, note")) { const r = rows.get(vals[1]); r.auto_renew = false; return Promise.resolve([]); }
    if (q.includes("api_hits")) return Promise.resolve([{ d: 0, m: 0, b: 0 }]);
    return Promise.resolve([]);
  };
  const fetchImpl = async (url, opts = {}) => {
    let parsed = null; try { parsed = opts.body ? JSON.parse(opts.body) : null; } catch { parsed = opts.body; } calls.push({ url, body: parsed });
    const reply = (obj) => new Response(JSON.stringify(obj), { status: 200, headers: { "content-type": "application/json" } });
    // readResponseBodyCapped may use body reader; provide text fallback shape it accepts
    if (url.includes("/oauth2/token")) return reply({ access_token: "at" });
    if (url.includes("/v1/billing/subscriptions") && !url.includes("/cancel")) return reply({ id: "I-SUB1", links: [{ rel: "approve", href: "https://paypal/approve-sub" }] });
    if (url.includes("/cancel")) return reply({});
    if (url.includes("verify-webhook-signature")) return reply({ verification_status: "SUCCESS" });
    if (url.includes("/v2/checkout/orders")) return reply({ id: "ORD1", links: [{ rel: "approve", href: "https://paypal/approve" }] });
    return reply({});
  };
  const routes = [];
  const app = { use: () => {}, get: (p, ...h) => routes.push({ method: "GET", path: p, h }), post: (p, ...h) => routes.push({ method: "POST", path: p, h }), delete: (p, ...h) => routes.push({ method: "DELETE", path: p, h }) };
  const mounted = mountClients({ app, okAdmin: () => false, limited: () => false, clientIp: () => "1.1.1.1",
    EMAIL_RE: /^[^@\s]+@[^@\s]+\.[^@\s]+$/, clean: (s, n) => String(s ?? "").trim().slice(0, n),
    getOverview: async () => ({ items: {} }), getRates: () => ({ rates: {} }), BY_SYM: {}, CATALOG: [],
    sendMail: async (to, subject, text) => { mails.push({ to, subject, text }); return true; },
    sqlImpl: db, fetchImpl });
  async function call(method, path, body = {}) {
    const route = routes.find((r) => r.method === method && r.path === path);
    assert.ok(route, `${method} ${path}`);
    const req = { method, path, query: {}, body, headers: {}, params: {} };
    const res = new EventEmitter();
    Object.assign(res, { statusCode: 200, body: null, headers: {}, status(c) { this.statusCode = c; return this; }, json(b) { this.body = b; return this; }, set(k, v) { this.headers[k] = v; return this; }, get(k) { return this.headers[k]; }, end() { return this; }, redirect(c, u) { this.statusCode = c; this.redirectTo = u; return this; } });
    for (const h of route.h) await h(req, res, () => {});
    return res;
  }
  return { rows, addRow, mails, calls, call, mounted };
}

test("annual auto-renew checkout creates PayPal subscription; sale webhook extends 365d once", async () => {
  const h = harness();
  const res = await h.call("POST", "/api/billing/checkout", { email: "a@b.co", plan: "pro", period: "annual", autoRenew: true, scopes: ["all"] });
  assert.equal(res.body.autoRenew, true); assert.equal(res.body.amount, 190);
  const sub = h.calls.find((c) => c.url.includes("/v1/billing/subscriptions"));
  assert.equal(sub.body.plan_id, "P-PRO-ANNUAL");
  const row = h.rows.get(res.body.id);
  assert.equal(row.subscription_id, "I-SUB1");
  const ev = { event_type: "PAYMENT.SALE.COMPLETED", resource: { id: "SALE1", billing_agreement_id: "I-SUB1", amount: { total: "190.00", currency: "USD" } } };
  await h.call("POST", "/api/billing/paypal", ev);
  const exp1 = new Date(row.expires_at).getTime();
  assert.ok(exp1 > Date.now() + 360 * DAY, "extended ~365d");
  assert.equal(row.status, "approved"); assert.equal(row.auto_renew, true);
  await h.call("POST", "/api/billing/paypal", ev); // replay
  assert.equal(new Date(row.expires_at).getTime(), exp1, "replay does not extend twice");
});

test("failed subscription payment starts dunning + email; sweep dedupes reminders", async () => {
  const h = harness();
  const row = h.addRow({ plan: "pro", status: "approved", auto_renew: true, subscription_id: "I-SUB9", expires_at: new Date(Date.now() + DAY) });
  await h.call("POST", "/api/billing/paypal", { event_type: "BILLING.SUBSCRIPTION.PAYMENT.FAILED", resource: { id: "I-SUB9" } });
  assert.ok(row.dunning_since);
  assert.ok(h.mails.some((m) => /Payment failed/.test(m.subject)));
  const r2 = h.addRow({ plan: "starter", status: "approved", expires_at: new Date(Date.now() + 3 * DAY) });
  const s1 = await h.mounted.runRetentionSweep();
  const s2 = await h.mounted.runRetentionSweep();
  assert.ok(s1.sent >= 1); assert.equal(s2.sent, 0, "second sweep sends nothing new");
  assert.ok(h.mails.some((m) => /expires in 3 days/.test(m.subject)));
});

test("churn-save pause/discount/downgrade via token; wrong token 404", async () => {
  const h = harness();
  const row = h.addRow({ plan: "pro", status: "approved", expires_at: new Date(Date.now() - DAY) });
  let res = await h.call("POST", "/api/billing/churn-save", { id: row.id, token: "wrong", action: "pause" });
  assert.equal(res.statusCode, 404);
  res = await h.call("POST", "/api/billing/churn-save", { id: row.id, token: row.status_token, action: "pause" });
  assert.equal(res.body.ok, true);
  assert.ok(new Date(row.expires_at).getTime() > Date.now() + 29 * DAY);
  res = await h.call("POST", "/api/billing/churn-save", { id: row.id, token: row.status_token, action: "discount" });
  assert.equal(row.save_discount_pct, 30);
  // discount inherited by a fresh checkout with same email
  const co = await h.call("POST", "/api/billing/checkout", { email: row.email, plan: "pro", period: "monthly", scopes: ["all"] });
  assert.equal(co.body.amount, 13.3);
  res = await h.call("POST", "/api/billing/churn-save", { id: row.id, token: row.status_token, action: "downgrade" });
  assert.equal(row.plan, "free");
});
