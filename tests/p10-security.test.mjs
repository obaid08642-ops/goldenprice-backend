import assert from "node:assert";
import fs from "node:fs";
import crypto from "node:crypto";
import { hashApiKey, hashStatusToken, keyPrefix, apiKeyMatches, statusTokenMatches, rotationFields, prevKeyStillValid } from "../api-key-hash.js";
import { validateAdEvents, aggregateAdEvents, AD_EVENTS } from "../ad-telemetry.js";
import { verifySvix, suppressionFromEvent } from "../email-suppression.js";
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };

// hashing at rest
const KEY = "gp_" + "a".repeat(36);
ok(hashApiKey(KEY) !== KEY && /^[0-9a-f]{64}$/.test(hashApiKey(KEY)), "key hash shape");
ok(apiKeyMatches(KEY, { api_key_hash: hashApiKey(KEY) }), "hash match");
ok(apiKeyMatches(KEY, { api_key: KEY }), "legacy plaintext match (migration overlap)");
ok(!apiKeyMatches("gp_" + "b".repeat(36), { api_key_hash: hashApiKey(KEY) }), "wrong key rejected");
ok(keyPrefix(KEY) === "gp_aaaaaaa", "prefix for support id");
ok(statusTokenMatches("tok123", { status_token_hash: hashStatusToken("tok123") }), "status token hash match");
ok(!statusTokenMatches("tok124", { status_token_hash: hashStatusToken("tok123") }), "status token mismatch");

// rotation grace
const rf = rotationFields("gp_" + "c".repeat(36), hashApiKey(KEY), 24, 1000000);
ok(rf.prev_api_key_hash === hashApiKey(KEY) && rf.prev_expires_at.getTime() === 1000000 + 24 * 3600e3, "rotation grace fields");
ok(prevKeyStillValid(rf, 1000000 + 3600e3) && !prevKeyStillValid(rf, 1000000 + 25 * 3600e3), "prev key window");
ok(rotationFields(KEY, null).prev_api_key_hash === null, "no prev when none");

// ad telemetry validation: allowlist only, PII-ish fields dropped
const evs = validateAdEvents({ events: [
  { ev: "filled", slot: "rail", net: "adsterra", page: "gold", lang: "ar", ip: "1.2.3.4", url: "https://x/?q=secret" },
  { ev: "filled", slot: "rail", net: "adsterra", page: "gold", lang: "ar" },
  { ev: "click", slot: "rail", net: "x", page: "gold", lang: "ar" },
  { ev: "viewable", slot: "<script>", net: "x", page: "gold", lang: "ar" },
  { ev: "assigned", slot: "sec1", net: "", page: "home", lang: "en" },
]});
ok(evs.length === 3 && !("ip" in evs[0]) && !("url" in evs[0]), "telemetry allowlist drops extras");
const agg = aggregateAdEvents(evs);
ok(agg.find((r) => r.ev === "filled").n === 2, "telemetry aggregates");
ok(AD_EVENTS.includes("viewable") && validateAdEvents(null).length === 0, "telemetry empty safe");

// Resend/Svix suppression
const secret = "whsec_" + Buffer.from("test-signing-key").toString("base64");
const body = JSON.stringify({ type: "email.bounced", data: { to: ["User@Example.com"], bounce: { type: "Permanent" } } });
const ts = String(Math.floor(Date.now() / 1000));
const sig = crypto.createHmac("sha256", Buffer.from("test-signing-key")).update(`msg_1.${ts}.${body}`).digest("base64");
ok(verifySvix(secret, { "svix-id": "msg_1", "svix-timestamp": ts, "svix-signature": `v1,${sig}` }, body), "svix verify");
ok(!verifySvix(secret, { "svix-id": "msg_1", "svix-timestamp": ts, "svix-signature": "v1,bad" }, body), "svix rejects bad sig");
ok(!verifySvix(secret, { "svix-id": "msg_1", "svix-timestamp": String(Number(ts) - 3600), "svix-signature": `v1,${sig}` }, body), "svix replay window");
assert.deepEqual(suppressionFromEvent(JSON.parse(body)), { email: "user@example.com", reason: "bounce" }); n++;
ok(suppressionFromEvent({ type: "email.bounced", data: { to: ["a@b.co"], bounce: { type: "Transient" } } }) === null, "soft bounce not suppressed");
ok(suppressionFromEvent({ type: "email.complained", data: { to: "a@b.co" } }).reason === "complaint", "complaint suppressed");
ok(suppressionFromEvent({ type: "email.delivered", data: { to: "a@b.co" } }) === null, "delivered ignored");

// wiring pins: no plaintext storage paths, POST status, sink + suppression mounted
const clients = fs.readFileSync(new URL("../clients.js", import.meta.url), "utf8");
for (const pin of ["api_key_hash = ${hashApiKey(key)}", 'app.post("/api/keys/status"', 'app.post("/api/keys/rotate"',
  "/api/admin/clients/:id/rotate", "prev_api_key_hash = ${kh}", "status_token_hash = ${hashStatusToken(token)}"])
  ok(clients.includes(pin), "clients pin " + pin);
ok(!clients.includes("api_key = COALESCE(api_key"), "no plaintext coalesce left");
ok(!clients.includes("req.query.token") || !clients.includes('app.get("/api/keys/status", async'), "status token not in GET query");
const db = fs.readFileSync(new URL("../db.js", import.meta.url), "utf8");
for (const pin of ["api_key_hash", "status_token_hash", "prev_api_key_hash", "email_suppressions", "ad_telemetry_daily"])
  ok(db.includes(pin), "db pin " + pin);
const server = fs.readFileSync(new URL("../server.js", import.meta.url), "utf8");
for (const pin of ["mountAdTelemetry", "mountEmailSuppression", "isSuppressed(dbSql, to)", "List-Unsubscribe-Post",
  'app.post("/api/newsletter/unsubscribe"'])
  ok(server.includes(pin), "server pin " + pin);
const ads = fs.readFileSync(new URL("../web/src/lib/ads.ts", import.meta.url), "utf8");
ok(ads.includes("/api/ad-telemetry") && ads.includes("globalPrivacyControl"), "client telemetry sink + GPC");
for (const f of ["../web/src/pages/en/developers.astro", "../web/src/pages/[lang]/developers.astro"]) {
  const dev = fs.readFileSync(new URL(f, import.meta.url), "utf8");
  ok(dev.includes('"/api/keys/status"') || dev.includes("/api/keys/status`"), f + " status path");
  ok(!dev.includes("keys/status?id="), f + " no token in query");
}
console.log(`p10-security ${n}/${n} pass`);
