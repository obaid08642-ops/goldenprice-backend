// Phase 6 slice A: privacy rights tooling, retention, inventory accuracy.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { deleteByEmail, exportByEmail, deleteByIdentifier, runRetention, RETENTION, sha256 } from "../privacy-rights.js";

// Fake sql tag: records normalised query text, returns canned rows by match.
function fakeSql(rules = []) {
  const calls = [];
  const sql = (strings, ...vals) => {
    const q = strings.join("?").replace(/\s+/g, " ").trim();
    calls.push({ q, vals });
    for (const [re, rows] of rules) if (re.test(q)) return Promise.resolve(typeof rows === "function" ? rows(q, vals) : rows);
    return Promise.resolve([]);
  };
  sql.calls = calls;
  return sql;
}

test("deleteByEmail deletes every email-linked category and unlinks payments", async () => {
  const sql = fakeSql([
    [/SELECT id FROM api_clients/, [{ id: 7 }]],
    [/DELETE FROM api_hits/, [1, 1, 1]],
    [/UPDATE payment_events/, [1]],
    [/DELETE FROM api_clients/, [1]],
    [/DELETE FROM api_keys/, [1]],
    [/DELETE FROM alerts/, [1, 1]],
    [/DELETE FROM contact_messages/, [1]],
    [/DELETE FROM email_subscriptions/, [1]],
  ]);
  const s = await deleteByEmail(sql, "User@Example.com");
  assert.deepEqual(s, { apiClients: 1, apiUsageDays: 3, legacyApiKeys: 1, priceAlerts: 2, contactMessages: 1, emailSubscriptions: 1, paymentEventsUnlinked: 1, invoicesAnonymized: 0, webhookAlerts: 0, retentionEvents: 0, privacyRequestsAnonymized: 0, emailSuppressionRetained: true });
  assert.ok(sql.calls.every((c) => !c.q.includes("User@Example.com")), "email is a bound parameter, never interpolated");
});

test("exportByEmail masks secrets and never exports tokens", async () => {
  const sql = fakeSql([
    [/FROM api_clients/, [{ id: 7, email: "a@b.co", api_key: "gp_secretsecret1234", plan: "free" }]],
    [/FROM api_hits/, [{ day: "2026-12-01", client_id: 7, hits: 5 }]],
    [/FROM api_keys/, [{ key: "gp_legacy9999", email: "a@b.co" }]],
    [/FROM alerts/, [{ id: 1, sym: "GOLD" }]],
    [/FROM contact_messages/, [{ id: 2, message: "hi" }]],
  ]);
  const out = await exportByEmail(sql, "a@b.co");
  const text = JSON.stringify(out);
  assert.ok(!text.includes("gp_secretsecret1234") && !text.includes("gp_legacy9999"));
  assert.equal(out.apiClients[0].apiKeyMasked, "…1234");
  assert.ok(out.notEmailLinked.includes("not linked"));
});

test("deleteByIdentifier covers push, web-push and telegram; rejects junk", async () => {
  const sql = fakeSql([[/DELETE/, [1]]]);
  assert.deepEqual(await deleteByIdentifier(sql, "push_token", "tok"), { pushTokens: 1, nativeAlerts: 1 });
  assert.deepEqual(await deleteByIdentifier(sql, "web_push_endpoint", "https://x"), { pushSubscriptions: 1, pushAlerts: 1 });
  assert.deepEqual(await deleteByIdentifier(sql, "tg_chat", "12345"), { tgAlerts: 1, tgLocalAlerts: 1 });
  assert.equal(await deleteByIdentifier(sql, "tg_chat", "not-a-number"), null);
  assert.equal(await deleteByIdentifier(sql, "nope", "x"), null);
  assert.equal(await deleteByIdentifier(sql, "push_token", ""), null);
});

test("retention enforces every published category with age predicates", async () => {
  const sql = fakeSql([[/DELETE/, [1]]]);
  const out = await runRetention(sql);
  for (const t of ["contact_messages", "alerts", "push_alerts", "native_alerts", "tg_alerts",
    "tg_local_alerts", "push_subscriptions", "push_tokens", "api_hits", "privacy_requests"])
    assert.ok(sql.calls.some((c) => c.q.includes(`DELETE FROM ${t}`)), t);
  assert.ok(sql.calls.every((c) => /interval|CURRENT_DATE/.test(c.q)), "no unbounded delete");
  assert.equal(Object.keys(out).length, 11); // + webhookDeliveries (post-962)
  assert.equal(RETENTION.alertsDays, 90);
  assert.equal(await runRetention(null), null);
});

test("server wires privacy routes + retention into the prune job", () => {
  const server = readFileSync(new URL("../server.js", import.meta.url), "utf8");
  const db = readFileSync(new URL("../db.js", import.meta.url), "utf8");
  assert.ok(server.includes("mountPrivacyRights({ app, sql: dbSql, okAdmin, okAdminPost"));
  assert.ok(db.includes("runRetention(sql)"));
  const mod = readFileSync(new URL("../privacy-rights.js", import.meta.url), "utf8");
  for (const route of ["/api/privacy/request", "/api/privacy/execute",
    "/api/admin/privacy/requests", "/api/admin/privacy/execute",
    "/api/admin/privacy/reject", "/api/admin/privacy/delete-identifier"])
    assert.ok(mod.includes(route), route);
  assert.ok(mod.includes("sha256(token)"), "only the token hash is stored");
  assert.ok(mod.includes("email = NULL"), "completed requests are anonymised");
});

test("privacy + cookies inventory en/ar covers all stored categories and keys", () => {
  for (const lang of ["en", "ar"]) {
    const d = JSON.parse(readFileSync(new URL(`../web/src/i18n/lang/${lang}.json`, import.meta.url), "utf8"));
    const privacy = d.legal.privacy.join(" ");
    for (const term of ["90", "180", "24", "GDPR", "support@radarprice.org"])
      assert.ok(privacy.includes(term), `${lang} privacy missing ${term}`);
    const cookies = d.legal.cookies.join(" ");
    for (const key of ["pref", "theme", "rp_watch", "chart-mode", "rp-mygold-v1", "rp-mygold-cur",
      "geo-dismissed", "rp_pwa_x", "rp_notif_prefs", "rp_consent_v1", "rp-ht-",
      "rp_region", "rp-sw-reloaded", "rp-api-checkout"])
      assert.ok(cookies.includes(key), `${lang} cookies missing ${key}`);
  }
  const en = JSON.parse(readFileSync(new URL("../web/src/i18n/lang/en.json", import.meta.url), "utf8"));
  const inv = en.legal.privacy.join(" ").toLowerCase();
  for (const cat of ["contact messages", "web-push", "push tokens", "telegram", "passkey", "payment"])
    assert.ok(inv.includes(cat), `inventory missing ${cat}`);
});

test("every localStorage/sessionStorage key in web code is in the en inventory", () => {
  const cookies = JSON.parse(readFileSync(new URL("../web/src/i18n/lang/en.json", import.meta.url), "utf8")).legal.cookies.join(" ");
  const files = [];
  const walk = (dir) => { for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = `${dir}/${e.name}`;
    if (e.isDirectory()) walk(p); else if (/\.(ts|astro)$/.test(e.name)) files.push(p);
  } };
  walk(new URL("../web/src", import.meta.url).pathname);
  const keys = new Set();
  for (const f of files) {
    const src = readFileSync(f, "utf8");
    for (const m of src.matchAll(/(?:local|session)Storage\.(?:get|set|remove)Item\("([^"]+)"/g)) keys.add(m[1]);
  }
  assert.ok(keys.size >= 8, `found ${keys.size} literal keys`);
  for (const k of keys) assert.ok(cookies.includes(k), `undisclosed storage key: ${k}`);
});

test("deletion page lists web-push/telegram and the self-serve form", () => {
  const del = readFileSync(new URL("../web/src/data/deletion.ts", import.meta.url), "utf8");
  assert.ok(del.includes("Web-push subscriptions and Telegram alerts"));
  assert.ok(del.includes("اشتراكات إشعارات الويب"));
  const page = readFileSync(new URL("../web/src/pages/[lang]/data-deletion.astro", import.meta.url), "utf8");
  assert.ok(page.includes("/api/privacy/request") && page.includes("/api/privacy/execute"));
  assert.equal(sha256("x").length, 64);
});
