// Post-958 deep audit (backend/API/gateway, no ads UI): verify-code
// attempt race, email-domain canonicalisation bypasses, churn-save
// resurrection of disabled rows, one-time discount reuse, sweep
// overlap double-delivery, future-dated gateway snapshots, webhook
// SSRF address forms.
import { test } from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { readFileSync } from "node:fs";
import { canonicalEmail, emailDomain, isDisposableEmail, hashCode } from "../instant-key.js";
import { churnSaveEffect } from "../retention.js";
import { isPrivateIp, validateWebhookUrl } from "../webhook-alerts.js";
import { validateSnapshot } from "../gateway/src/snapshot.js";
import { mountClients } from "../clients.js";
import { hashStatusToken } from "../api-key-hash.js";

process.env.WEBHOOK_SWEEP = "off";
process.env.RETENTION_SWEEP = "off";
const clientsSrc = readFileSync(new URL("../clients.js", import.meta.url), "utf8");

test("email domain: trailing root dot and disposable subdomains cannot bypass dedupe", () => {
  assert.equal(emailDomain("User@Gmail.COM."), "gmail.com");
  assert.equal(canonicalEmail("a.b+tag@gmail.com."), "ab@gmail.com");
  assert.equal(canonicalEmail("a.b+tag@googlemail.com."), "ab@gmail.com");
  assert.ok(isDisposableEmail("a@mailinator.com."));
  assert.ok(isDisposableEmail("a@x.mailinator.com"));
  assert.ok(!isDisposableEmail("a@notmailinator.com"));
  assert.ok(!isDisposableEmail("a@gmail.com."));
});

test("webhook SSRF: root-dot internal hosts and hex/NAT64 private forms rejected", () => {
  assert.equal(validateWebhookUrl("https://localhost./hook"), null);
  assert.equal(validateWebhookUrl("https://svc.internal./hook"), null);
  assert.equal(validateWebhookUrl("https://example.com./hook"), "https://example.com./hook");
  assert.ok(isPrivateIp("::ffff:a00:1")); // 10.0.0.1 hex mapped
  assert.ok(isPrivateIp("64:ff9b::a00:1")); // NAT64 embedding 10.0.0.1
  assert.ok(isPrivateIp("ff02::1")); // multicast
  assert.ok(isPrivateIp("2001:db8::1")); // documentation
  assert.ok(!isPrivateIp("::ffff:808:808")); // 8.8.8.8 mapped stays public
  assert.ok(!isPrivateIp("2606:4700:4700::1111"));
});

test("churn-save: disabled/rejected/awaiting rows cannot resurrect themselves", () => {
  const row = { plan: "pro", expires_at: new Date(Date.now() - 864e5) };
  for (const status of ["disabled", "rejected", "awaiting_payment", "pending"])
    assert.equal(churnSaveEffect({ ...row, status }, "pause").ok, false, status);
  assert.ok(churnSaveEffect({ ...row, status: "approved" }, "pause").ok);
  assert.ok(churnSaveEffect({ ...row, status: "expired" }, "pause").ok);
});

test("gateway snapshot: future-dated doc/seq rejected, small skew accepted", () => {
  const now = Date.UTC(2027, 0, 2, 12, 0, 0);
  const doc = (updated, seq) => ({ seq, updated, items: { GOLD: { price: 1 } },
    kinds: { GOLD: "precious" }, rates: { rates: {} } });
  assert.ok(validateSnapshot(doc(now - 1000, now - 1000), null, now));
  assert.ok(validateSnapshot(doc(now + 60_000, now + 60_000), null, now), "1min skew");
  assert.equal(validateSnapshot(doc(now + 3600_000, now), null, now), null, "future updated");
  assert.equal(validateSnapshot(doc(now, now + 86400_000), null, now), null, "future epoch seq");
  assert.ok(validateSnapshot(doc(now, 7), null, now), "legacy small seq");
});

test("source pins: exact-suffix domain cap, discount consume, sweep guards, scopes shape", () => {
  assert.ok(!clientsSrc.includes('email LIKE ${"%@" + domain}'), "no wildcard LIKE domain cap");
  assert.ok(clientsSrc.includes("right(lower(email)"), "exact suffix domain count");
  // Post-962: consume clears EVERY same-email row (pre-created awaiting
  // checkouts each carried a copy), a superset of the approved-source pin.
  assert.ok(clientsSrc.includes("id <> ${Number(id)} AND save_discount_pct > 0"),
    "discount consumed at source row on payment");
  assert.ok(clientsSrc.includes("webhookSweepRunning") && clientsSrc.includes("retentionSweepRunning"),
    "sweep overlap guards");
  assert.ok(clientsSrc.includes("DELETE FROM retention_events"), "failed lifecycle send releases claim");
  assert.ok(clientsSrc.includes("ORDER BY expires_at ASC LIMIT 500"), "retention sweep urgent-first");
  assert.ok(clientsSrc.includes("!Array.isArray(row.scopes)"), "NULL scopes deny not crash");
  assert.ok(clientsSrc.includes("Math.floor(Number(req.query.limit))"), "integer local-history limit");
});

// ---- mounted harness: verify-code race + churn-save + webhook sweep ----
function harness({ overviewDelayMs = 0 } = {}) {
  const rows = new Map();
  let seq = 9000, webhookSelects = 0;
  const addRow = (over = {}) => {
    const row = { id: ++seq, email: "a@b.co", plan: "free", requested_plan: "free",
      scopes: ["all"], requested_scopes: ["all"], status: "pending_verification",
      status_token: "tok" + seq, verify_attempts: 0, verify_expires_at: new Date(Date.now() + 600e3),
      expires_at: null, save_discount_pct: 0, save_paused_at: null, ...over };
    row.verify_code_hash = hashCode("123456", row.id);
    rows.set(row.id, row); return row;
  };
  const db = (strings, ...vals) => {
    const q = strings.join("?");
    // Atomic claim: synchronous increment = the row lock Postgres gives.
    if (q.includes("verify_attempts = verify_attempts + 1")) {
      const r = rows.get(vals[0]);
      if (!r || r.status !== "pending_verification" || r.verify_attempts >= 5) return Promise.resolve([]);
      r.verify_attempts++; return Promise.resolve([{ verify_attempts: r.verify_attempts }]);
    }
    if (q.includes("FROM webhook_alerts WHERE active")) {
      webhookSelects++;
      return Promise.resolve([{ id: 1, url: "https://example.com/h", secret: "s", sym: "GOLD",
        dir: "above", target: 999999, repeat: false, fail_count: 0 }]);
    }
    if (q.includes("count(*)")) return Promise.resolve([{ n: 0 }]);
    if (q.includes("status_token_hash")) {
      const r = rows.get(vals[0]);
      return Promise.resolve(r && (hashStatusToken(r.status_token) === vals[1] || r.status_token === vals[2]) ? [r] : []);
    }
    if (q.includes("status = 'approved', plan = 'free'")) {
      const r = rows.get(vals[vals.length - 1]); if (r) r.status = "approved";
      return Promise.resolve([{ email: r?.email }]);
    }
    if (q.includes("save_paused_at = now()")) {
      const r = rows.get(vals[2]); if (r) { r.status = "approved"; r.expires_at = vals[0]; }
      return Promise.resolve([]);
    }
    return Promise.resolve([]);
  };
  const routes = [];
  const app = { use: () => {}, get: (p, ...h) => routes.push({ method: "GET", path: p, h }),
    post: (p, ...h) => routes.push({ method: "POST", path: p, h }),
    delete: (p, ...h) => routes.push({ method: "DELETE", path: p, h }) };
  const mounted = mountClients({ app, okAdmin: () => false, limited: () => false,
    clientIp: () => "1.1.1.1", EMAIL_RE: /^[^@\s]+@[^@\s]+\.[^@\s]+$/,
    clean: (s, n) => String(s ?? "").trim().slice(0, n),
    getOverview: async () => { if (overviewDelayMs) await new Promise((r) => setTimeout(r, overviewDelayMs));
      return { items: { GOLD: { price: 2600 } }, updated: Date.now() }; },
    getRates: () => ({ rates: {} }), BY_SYM: { GOLD: { sym: "GOLD", kind: "precious" } },
    CATALOG: [], sendMail: async () => true, sqlImpl: db,
    fetchImpl: async () => new Response("{}", { status: 200 }) });
  async function call(method, path, body = {}) {
    const route = routes.find((r) => r.method === method && r.path === path);
    assert.ok(route, `${method} ${path}`);
    const req = { method, path, query: {}, body, headers: {}, params: {} };
    const res = new EventEmitter();
    Object.assign(res, { statusCode: 200, body: null, headers: {},
      status(c) { this.statusCode = c; return this; }, json(b) { this.body = b; return this; },
      set(k, v) { this.headers[k] = v; return this; }, get(k) { return this.headers[k]; },
      end() { return this; } });
    for (const h of route.h) await h(req, res, () => {});
    return res;
  }
  return { rows, addRow, call, mounted, webhookSelects: () => webhookSelects };
}

test("verify code: 20 parallel wrong guesses get only 5 tries, correct 5th try works", async () => {
  const h = harness();
  const row = h.addRow();
  const results = await Promise.all(Array.from({ length: 20 }, () =>
    h.call("POST", "/api/keys/verify", { id: row.id, token: row.status_token, code: "000000" })));
  assert.equal(results.filter((r) => r.statusCode === 400).length, 5, "only 5 guesses evaluated");
  assert.equal(results.filter((r) => r.statusCode === 429).length, 15, "rest capped");
  assert.equal(row.verify_attempts, 5);
  // Even the correct code is refused once the budget is spent.
  const late = await h.call("POST", "/api/keys/verify", { id: row.id, token: row.status_token, code: "123456" });
  assert.equal(late.statusCode, 429);

  const h2 = harness();
  const row2 = h2.addRow();
  for (let i = 0; i < 4; i++)
    assert.equal((await h2.call("POST", "/api/keys/verify",
      { id: row2.id, token: row2.status_token, code: "000000" })).statusCode, 400);
  const okRes = await h2.call("POST", "/api/keys/verify",
    { id: row2.id, token: row2.status_token, code: "123456" });
  assert.equal(okRes.body.ok, true, "correct code within budget still issues");
  assert.match(okRes.body.key, /^gp_[0-9a-f]{36}$/);
});

test("churn-save endpoint: disabled paid row stays disabled", async () => {
  const h = harness();
  const row = h.addRow({ plan: "pro", status: "disabled", expires_at: new Date(Date.now() - 864e5) });
  const res = await h.call("POST", "/api/billing/churn-save",
    { id: row.id, token: row.status_token, action: "pause" });
  assert.equal(res.statusCode, 400);
  assert.equal(row.status, "disabled", "not resurrected to approved");
});

test("webhook sweep: overlapping invocation is a no-op (no double delivery scan)", async () => {
  const h = harness({ overviewDelayMs: 60 });
  const [a, b] = await Promise.all([h.mounted.runWebhookSweep(), h.mounted.runWebhookSweep()]);
  assert.equal(a + b, 0, "nothing crossed, nothing fired");
  assert.equal(h.webhookSelects(), 1, "second sweep never re-read active rows");
  await h.mounted.runWebhookSweep();
  assert.equal(h.webhookSelects(), 2, "guard releases after completion");
});
