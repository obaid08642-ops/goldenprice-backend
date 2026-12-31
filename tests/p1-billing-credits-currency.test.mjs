// Phase 1 slice A: PayPal capture + payment-events idempotency +
// refund/chargeback downgrade, native-currency conversion in /v1+MCP,
// credits charged only after success/scope pass, keys/status rate limit
// and status token out of provider return URLs.
import { test } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { EventEmitter } from "node:events";
import { mountClients, nativeCurrencyOf, convertPriceCurrency } from "../clients.js";

process.env.PAYPAL_CLIENT_ID = "test-client";
process.env.PAYPAL_CLIENT_SECRET = "test-secret";
process.env.PAYPAL_WEBHOOK_ID = "test-webhook";
process.env.NOWPAYMENTS_API_KEY = "test-np-key";
process.env.NOWPAYMENTS_IPN_SECRET = "test-ipn-secret";
process.env.SITE_URL = "https://radarprice.org";
process.env.API_PUBLIC_URL = "https://api.radarprice.org";

const BY_SYM = {
  GOLD: { sym: "GOLD", kind: "precious", units: [{ key: "ounce", f: 1 }, { key: "gram", f: 1 / 31.1035 }] },
  SILVER: { sym: "SILVER", kind: "precious", units: [{ key: "ounce", f: 1 }] },
  ARAMCO: { sym: "ARAMCO", kind: "stock", nativeCur: "SAR", units: [{ key: "share", f: 1 }] },
  SP500: { sym: "SP500", kind: "index", index: true, units: [{ key: "point", f: 1 }] },
  EURUSD: { sym: "EURUSD", kind: "forex", index: true, units: [{ key: "rate", f: 1 }] },
};
const ITEMS = {
  GOLD: { price: 4500, unit: "usd" },
  ARAMCO: { price: 25, unit: "sar" },
  SP500: { price: 6000, unit: "points" },
  EURUSD: { price: 1.08, unit: "rate" },
};
let idBase = 1000;

function harness({ fetchImpl } = {}) {
  const base = (idBase += 100);
  const rows = new Map();
  const ledger = new Map(); // provider|event_ref -> {client_id}
  const addRow = (over = {}) => {
    const id = over.id ?? base + rows.size + 1;
    const row = { id, email: "a@b.co", plan: "free", requested_plan: "pro", scopes: ["all"],
      requested_scopes: ["all"], status: "awaiting_payment", api_key: null,
      status_token: "statustoken" + id, expires_at: null, provider: "card",
      provider_ref: null, approved_at: null, note: null, ...over };
    rows.set(id, row);
    return row;
  };
  const db = (strings, ...vals) => {
    const q = strings.join("?");
    if (q.includes("CREATE TABLE IF NOT EXISTS payment_events")) return Promise.resolve([]);
    if (q.includes("INSERT INTO payment_events")) {
      const [provider, eventRef, clientId] = vals;
      const k = provider + "|" + eventRef;
      if (ledger.has(k)) return Promise.resolve([]);
      ledger.set(k, { client_id: clientId });
      return Promise.resolve([{ id: ledger.size }]);
    }
    if (q.includes("FROM payment_events")) {
      const hit = ledger.get("paypal|" + vals[0]);
      return Promise.resolve(hit ? [{ client_id: hit.client_id }] : []);
    }
    if (q.includes("INSERT INTO api_clients")) {
      const row = addRow({ email: vals[0], requested_plan: vals[1], requested_scopes: vals[2], status_token: vals[3], provider: vals[4] });
      return Promise.resolve([{ id: row.id }]);
    }
    if (q.includes("status_token_hash")) {
      const row = rows.get(vals[0]);
      return Promise.resolve(row && row.status_token === vals[2] || row.status_token === vals[1] ? [row] : []);
    }
    if (q.includes("WHERE api_key_hash")) {
      const row = [...rows.values()].find((r) => r.api_key_hash === vals[0] || r.api_key === vals[1] || r.prev_api_key_hash === vals[0]);
      return Promise.resolve(row ? [{ id: row.id, plan: row.plan, scopes: row.scopes, status: row.status, expires_at: row.expires_at, approved_at: row.approved_at }] : []);
    }
    if (q.includes("api_hits")) return Promise.resolve([{ d: 0, m: 0, b: 0 }]);
    if (q.includes("FROM api_clients WHERE id")) {
      const row = rows.get(vals[0]);
      return Promise.resolve(row ? [row] : []);
    }
    if (q.includes("status = 'approved'") && q.includes("provider_ref")) {
      const [plan, until, provider, ref, keyHash, keyPrefix, id] = vals;
      const row = rows.get(id);
      if (!row) return Promise.resolve([]);
      Object.assign(row, { status: "approved", plan, scopes: row.requested_scopes, expires_at: until, provider, provider_ref: ref, api_key: null, api_key_hash: row.api_key_hash || keyHash, api_key_prefix: keyPrefix });
      return Promise.resolve([{ email: row.email }]);
    }
    if (q.includes("status = 'disabled'")) {
      const row = rows.get(vals[1]);
      if (row) Object.assign(row, { status: "disabled", expires_at: vals[0] });
      return Promise.resolve([]);
    }
    if (q.includes("partial refund")) {
      const row = rows.get(vals[1]);
      if (row) row.expires_at = vals[0];
      return Promise.resolve([]);
    }
    return Promise.resolve([]);
  };
  const routes = [];
  const app = {
    use: () => {},
    get: (path, ...handlers) => routes.push({ method: "GET", path, handlers }),
    post: (path, ...handlers) => routes.push({ method: "POST", path, handlers }),
    delete: (path, ...handlers) => routes.push({ method: "DELETE", path, handlers }),
  };
  const buckets = new Map();
  const limited = (ip, bucket, cap) => {
    const k = ip + "|" + bucket, n = (buckets.get(k) || 0) + 1;
    buckets.set(k, n);
    return n > cap;
  };
  mountClients({
    app, okAdmin: () => false, limited, clientIp: () => "1.2.3.4",
    EMAIL_RE: /^[^@\s]+@[^@\s]+\.[^@\s]+$/, clean: (s, n) => String(s ?? "").trim().slice(0, n),
    getOverview: async () => ({ updated: "2026-12-31T00:00:00Z", items: ITEMS }),
    getRates: () => ({ updated: "2026-12-31T00:00:00Z", rates: { SAR: 3.75, EGP: 48, EUR: 0.92 } }),
    BY_SYM, CATALOG: Object.values(BY_SYM), sendMail: async () => {},
    sqlImpl: db, fetchImpl: fetchImpl || (async () => { throw new Error("no fetch stub"); }),
  });
  async function call(method, path, { query = {}, body = {}, headers = {} } = {}) {
    const route = routes.find((r) => r.method === method &&
      new RegExp("^" + r.path.replace(/:[^/]+/g, "([^/]+)") + "$").test(path));
    assert.ok(route, `route ${method} ${path} mounted`);
    const params = {};
    const names = [...route.path.matchAll(/:([^/]+)/g)].map((m) => m[1]);
    const vals = path.match(new RegExp("^" + route.path.replace(/:[^/]+/g, "([^/]+)") + "$")).slice(1);
    names.forEach((n, i) => { params[n] = decodeURIComponent(vals[i]); });
    const req = { method, path, query, body, headers, params };
    const res = new EventEmitter();
    Object.assign(res, { statusCode: 200, body: null, headers: {}, redirectTo: null,
      status(c) { this.statusCode = c; return this; },
      json(b) { this.body = b; return this; },
      set(k, v) { if (typeof k === "object") Object.assign(this.headers, k); else this.headers[k] = v; return this; },
      get(k) { return this.headers[k]; },
      end(b) { if (b) this.body = Buffer.isBuffer(b) ? b.toString() : b; return this; },
      redirect(code, url) { this.statusCode = code; this.redirectTo = url; return this; },
      finish() { this.emit("finish"); },
    });
    let i = 0;
    // requireKey calls next() without awaiting it (Express style), so
    // track every handler promise and drain them all before returning —
    // otherwise finish could be emitted while an async handler is still
    // running and the charge-on-success hook would see status 200.
    const pending = [];
    const next = () => {
      const h = route.handlers[i++];
      if (!h) return Promise.resolve();
      const p = (async () => h(req, res, next))();
      pending.push(p);
      return p;
    };
    await next();
    while (pending.length) await Promise.allSettled(pending.splice(0));
    return res;
  }
  return { call, rows, addRow, ledger };
}

const jsonRes = (obj) => new Response(JSON.stringify(obj), { headers: { "Content-Type": "application/json" } });
function paypalFetch({ captureFor, seen = [] }) {
  return async (url, opts = {}) => {
    seen.push({ url, opts });
    if (url.includes("/v1/oauth2/token")) return jsonRes({ access_token: "tok" });
    if (url.includes("/verify-webhook-signature")) return jsonRes({ verification_status: "SUCCESS" });
    if (url.endsWith("/capture")) return jsonRes(captureFor(url));
    if (url.includes("/v2/checkout/orders/")) return jsonRes(captureFor(url));
    if (url.endsWith("/v2/checkout/orders")) return jsonRes({ id: "ORDER1", links: [{ rel: "approve", href: "https://paypal.example/approve" }] });
    if (url.includes("nowpayments")) return jsonRes({ invoice_url: "https://np.example/invoice" });
    throw new Error("unexpected fetch " + url);
  };
}
const captureOrder = (clientId, captureId = "CAP1", value = "19") => ({
  status: "COMPLETED",
  purchase_units: [{ custom_id: `${clientId}:pro`, payments: { captures: [{ id: captureId, status: "COMPLETED", custom_id: `${clientId}:pro`, amount: { value, currency_code: "USD" } }] } }],
});
const daysFromNow = (d) => (new Date(d).getTime() - Date.now()) / 864e5;

test("checkout: PayPal return_url is the capture endpoint, status token in no provider URL", async () => {
  const seen = [];
  const h = harness({ fetchImpl: paypalFetch({ captureFor: () => ({}), seen }) });
  const r = await h.call("POST", "/api/billing/checkout", { body: { email: "a@b.co", plan: "pro", provider: "card", scopes: ["all"] } });
  assert.equal(r.body.ok, true);
  const order = JSON.parse(seen.find((s) => s.url.endsWith("/v2/checkout/orders")).opts.body);
  assert.equal(order.application_context.return_url, "https://api.radarprice.org/api/billing/paypal/return");
  assert.ok(!JSON.stringify(order).includes(r.body.statusToken), "status token must not travel to PayPal");
  const r2 = await h.call("POST", "/api/billing/checkout", { body: { email: "a@b.co", plan: "pro", provider: "crypto", scopes: ["all"] } });
  const invoice = JSON.parse(seen.find((s) => s.url.includes("nowpayments")).opts.body);
  assert.ok(!invoice.success_url.includes(r2.body.statusToken), "status token must not be in success_url");
  assert.ok(!invoice.success_url.includes("token="));
});

test("capture-on-return activates once; refresh + webhook for same capture do not re-extend", async () => {
  const seen = [];
  let clientId;
  const h = harness({ fetchImpl: paypalFetch({ seen, captureFor: () => captureOrder(clientId) }) });
  const row = h.addRow(); clientId = row.id;
  const r = await h.call("GET", "/api/billing/paypal/return", { query: { token: "ORDER123", PayerID: "P1" } });
  assert.equal(r.statusCode, 302);
  assert.ok(r.redirectTo.includes("payment=done"));
  assert.ok(!r.redirectTo.includes(row.status_token));
  assert.equal(row.status, "approved");
  assert.ok(Math.abs(daysFromNow(row.expires_at) - 30) < 0.01, `expiry ~+30d, got ${daysFromNow(row.expires_at)}`);
  const capCall = seen.find((s) => s.url.endsWith("/capture"));
  assert.equal(capCall.opts.headers["PayPal-Request-Id"], "capture-ORDER123");
  // Refresh of the return URL and the webhook for the same capture: no +30 again.
  await h.call("GET", "/api/billing/paypal/return", { query: { token: "ORDER123" } });
  await h.call("POST", "/api/billing/paypal", { body: { event_type: "PAYMENT.CAPTURE.COMPLETED", resource: { id: "CAP1", status: "COMPLETED", custom_id: `${clientId}:pro`, amount: { value: "19", currency_code: "USD" } } } });
  assert.ok(Math.abs(daysFromNow(row.expires_at) - 30) < 0.01, "duplicate capture/webhook must not extend");
});

test("replaying an OLD capture webhook after a renewal cannot extend again", async () => {
  const h = harness({ fetchImpl: paypalFetch({ captureFor: () => ({}) }) });
  const row = h.addRow();
  const hook = (cap) => h.call("POST", "/api/billing/paypal", { body: { event_type: "PAYMENT.CAPTURE.COMPLETED", resource: { id: cap, status: "COMPLETED", custom_id: `${row.id}:pro`, amount: { value: "19", currency_code: "USD" } } } });
  await hook("CAP_OLD");
  assert.ok(Math.abs(daysFromNow(row.expires_at) - 30) < 0.01);
  await hook("CAP_NEW"); // genuine renewal
  assert.ok(Math.abs(daysFromNow(row.expires_at) - 60) < 0.01);
  await hook("CAP_OLD"); // replay of the older signed webhook
  assert.ok(Math.abs(daysFromNow(row.expires_at) - 60) < 0.01, "old replay must not add another 30d");
});

test("full refund disables, partial refund shortens, refund replay is a no-op", async () => {
  const h = harness({ fetchImpl: paypalFetch({ captureFor: () => ({}) }) });
  const row = h.addRow({ status: "approved", plan: "pro", expires_at: new Date(Date.now() + 30 * 864e5) });
  const refund = (id, value) => h.call("POST", "/api/billing/paypal", { body: { event_type: "PAYMENT.CAPTURE.REFUNDED", resource: { id, custom_id: `${row.id}:pro`, amount: { value, currency_code: "USD" }, links: [{ rel: "up", href: "https://api-m.paypal.com/v2/payments/captures/CAP1" }] } } });
  await refund("REF_HALF", "9.50");
  assert.equal(row.status, "approved");
  assert.ok(Math.abs(daysFromNow(row.expires_at) - 15) < 0.01, `half refund -> ~15d left, got ${daysFromNow(row.expires_at)}`);
  await refund("REF_HALF", "9.50");
  assert.ok(Math.abs(daysFromNow(row.expires_at) - 15) < 0.01, "refund replay must not shorten twice");
  await refund("REF_REST", "19");
  assert.equal(row.status, "disabled");
  assert.ok(daysFromNow(row.expires_at) <= 0.01);
});

test("chargeback resolved for buyer downgrades via ledger capture lookup", async () => {
  const h = harness({ fetchImpl: paypalFetch({ captureFor: () => ({}) }) });
  const row = h.addRow();
  await h.call("POST", "/api/billing/paypal", { body: { event_type: "PAYMENT.CAPTURE.COMPLETED", resource: { id: "CAP_CB", status: "COMPLETED", custom_id: `${row.id}:pro`, amount: { value: "19", currency_code: "USD" } } } });
  assert.equal(row.status, "approved");
  await h.call("POST", "/api/billing/paypal", { body: { event_type: "CUSTOMER.DISPUTE.RESOLVED", resource: { dispute_id: "DISP1", dispute_outcome: { outcome_code: "RESOLVED_BUYER_FAVOUR" }, dispute_amount: { value: "19", currency_code: "USD" }, disputed_transactions: [{ seller_transaction_id: "CAP_CB" }] } } });
  assert.equal(row.status, "disabled");
});

test("NOWPayments: finished activates once, wrong currency rejected, refunded downgrades", async () => {
  const h = harness();
  const row = h.addRow({ provider: "crypto" });
  const sign = (body) => crypto.createHmac("sha512", process.env.NOWPAYMENTS_IPN_SECRET)
    .update(JSON.stringify(Object.fromEntries(Object.entries(body).sort()))).digest("hex");
  const ipn = (body) => h.call("POST", "/api/billing/nowpayments", { body, headers: { "x-nowpayments-sig": sign(body) } });
  await ipn({ order_id: `${row.id}:pro`, payment_id: 555, payment_status: "finished", price_amount: 19, price_currency: "eur" });
  assert.equal(row.status, "awaiting_payment", "19 EUR is not the 19 USD plan price");
  await ipn({ order_id: `${row.id}:pro`, payment_id: 555, payment_status: "finished", price_amount: 19, price_currency: "usd" });
  assert.equal(row.status, "approved");
  assert.ok(Math.abs(daysFromNow(row.expires_at) - 30) < 0.01);
  await ipn({ order_id: `${row.id}:pro`, payment_id: 555, payment_status: "finished", price_amount: 19, price_currency: "usd" });
  assert.ok(Math.abs(daysFromNow(row.expires_at) - 30) < 0.01, "IPN replay must not extend");
  await ipn({ order_id: `${row.id}:pro`, payment_id: 555, payment_status: "refunded", price_amount: 19, price_currency: "usd" });
  assert.equal(row.status, "disabled");
});

test("native currency: SAR stock converts from SAR, index/forex refuse, USD assets unchanged", async () => {
  assert.equal(nativeCurrencyOf(BY_SYM.ARAMCO), "SAR");
  assert.equal(nativeCurrencyOf(BY_SYM.SP500), null);
  assert.equal(nativeCurrencyOf(BY_SYM.EURUSD), null);
  assert.equal(nativeCurrencyOf(BY_SYM.GOLD), "USD");
  assert.equal(convertPriceCurrency(BY_SYM.ARAMCO, 25, "EGP", { SAR: 3.75, EGP: 48 }).price, 320);
  assert.throws(() => convertPriceCurrency(BY_SYM.SP500, 6000, "EGP", { EGP: 48 }), /points/);

  const h = harness();
  const key = "gp_" + "b".repeat(36);
  h.addRow({ status: "approved", plan: "pro", api_key: key, approved_at: new Date() });
  const get = async (path, query = {}) => {
    const res = await h.call("GET", path, { query, headers: { "x-api-key": key } });
    res.finish();
    return res;
  };
  const aramco = await get("/v1/price/ARAMCO", { currency: "EGP", unit: "share" });
  const body = JSON.parse(aramco.body);
  assert.equal(body.currency, "SAR");
  assert.equal(body.priceInCurrency.price, 320, "25 SAR = 320 EGP, not 1200");
  assert.equal(body.pricePerUnit.currency, "EGP");
  assert.equal(body.pricePerUnit.price, 320);
  const same = JSON.parse((await get("/v1/price/ARAMCO", { currency: "SAR" })).body);
  assert.equal(same.priceInCurrency.price, 25);
  assert.equal(same.priceInCurrency.rate, 1);
  const idx = await get("/v1/price/SP500", { currency: "EGP" });
  assert.equal(idx.statusCode, 400, "index points must not be currency-converted");
  const gold = JSON.parse((await get("/v1/price/GOLD", { currency: "EGP" })).body);
  assert.equal(gold.priceInCurrency.price, 4500 * 48);
  // MCP get_price follows the same rule.
  const mcp = async (args) => {
    const res = await h.call("POST", "/mcp", { headers: { "x-api-key": key }, body: { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "get_price", arguments: args } } });
    res.finish();
    return res.body;
  };
  const m1 = JSON.parse((await mcp({ symbol: "ARAMCO", currency: "EGP" })).result.content[0].text);
  assert.equal(m1.priceInCurrency.price, 320);
  assert.equal(m1.currency, "SAR");
  const m2 = await mcp({ symbol: "SP500", currency: "EGP" });
  assert.ok(m2.error && /points/.test(m2.error.message));
});

test("credits charged only after success + scope pass", async () => {
  const h = harness();
  const keyAll = "gp_" + "c".repeat(36), keyGold = "gp_" + "d".repeat(36);
  h.addRow({ status: "approved", plan: "pro", api_key: keyAll, approved_at: new Date() });
  h.addRow({ status: "approved", plan: "free", scopes: ["sym:GOLD"], api_key: keyGold, approved_at: new Date() });
  const call = async (method, path, key, opts = {}) => {
    const res = await h.call(method, path, { ...opts, headers: { "x-api-key": key } });
    res.finish();
    return res;
  };
  const usage = async (key) => (await call("GET", "/v1/usage", key)).body.usedToday;
  const u0 = await usage(keyAll); // usage itself costs 1 on success
  assert.equal((await call("GET", "/v1/price/NOPE", keyAll)).statusCode, 404);
  assert.equal((await call("GET", "/v1/price/SILVER", keyAll)).statusCode, 503); // no price
  const mcpErr = await call("POST", "/mcp", keyAll, { body: { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "get_price", arguments: { symbol: "NOPE" } } } });
  assert.ok(mcpErr.body.error);
  assert.equal(await usage(keyAll), u0 + 1, "404/503/MCP-error must not debit (only this usage call did)");
  await call("GET", "/v1/price/GOLD", keyAll);
  assert.equal(await usage(keyAll), u0 + 3, "successful price (1) + usage (1) debit");
  // Scope failure: gold-only key asking for ARAMCO is 403 and free.
  const g0 = await usage(keyGold);
  assert.equal((await call("GET", "/v1/price/ARAMCO", keyGold)).statusCode, 403);
  assert.equal(await usage(keyGold), g0 + 1, "403 out-of-scope must not debit");
});

test("/api/keys/status is rate limited", async () => {
  const h = harness();
  const row = h.addRow({ status: "approved", plan: "pro", api_key: "gp_" + "e".repeat(36) });
  let last;
  for (let i = 0; i < 31; i++) {
    last = await h.call("POST", "/api/keys/status", { body: { id: row.id, token: row.status_token } });
    if (i < 30) assert.equal(last.statusCode, 200);
  }
  assert.equal(last.statusCode, 429);
});
