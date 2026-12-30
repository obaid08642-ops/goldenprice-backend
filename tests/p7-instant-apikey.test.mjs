import assert from "node:assert";
import fs from "node:fs";
import { isDisposableEmail, canonicalEmail, hashCode, codeMatches, gatewayBudget, issuanceDecision } from "../instant-key.js";
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };
ok(isDisposableEmail("a@mailinator.com") && !isDisposableEmail("a@gmail.com"), "disposable block");
ok(canonicalEmail("A.B+promo@googlemail.com") === "ab@gmail.com", "gmail canonical");
ok(canonicalEmail("a+tag@example.com") === "a@example.com", "plus canonical");
ok(codeMatches("123456", 7, hashCode("123456", 7)) && !codeMatches("123457", 7, hashCode("123456", 7)), "code hash");
const b = gatewayBudget({});
ok(b.capDay === 100000 && b.operatingDay === 80000 && b.reserveDay === 20000 && b.apiBudgetDay === 60000, "budget split");
ok(b.freeKeyMaxActive === 171, "free cap 60000/350=171");
ok(b.typicalSubscribers.overview5min === 208 && b.typicalSubscribers.hourly === 2500, "typical subscribers");
ok(gatewayBudget({ FREE_KEY_MAX_ACTIVE: "500", CF_SITE_APP_RESERVE_DAY: "0" }).freeKeyMaxActive === 500, "owner override");
ok(!issuanceDecision({ activeFree: 171, issuedToday: 0, budget: b }).ok, "global cap blocks");
ok(!issuanceDecision({ activeFree: 0, issuedToday: 50, budget: b }).ok, "daily cap blocks");
ok(issuanceDecision({ activeFree: 10, issuedToday: 1, budget: b }).ok, "under caps ok");
const clients = fs.readFileSync(new URL("../clients.js", import.meta.url), "utf8");
for (const pin of ["/api/keys/verify", "pending_verification", "New free API key issued (instant)", "/api/admin/clients/issue", "/suspend", "/revoke", "byPlan", "byStatus", "hits30", "keyAlreadyShown", "isDisposableEmail"])
  ok(clients.includes(pin), "clients pin " + pin);
const dev = fs.readFileSync(new URL("../web/src/pages/en/developers.astro", import.meta.url), "utf8");
for (const pin of ["verify-form", "churn-form", "autoRenew", "period", "instant after email verification"])
  ok(dev.includes(pin), "developers pin " + pin);
const admin = fs.readFileSync(new URL("../public/admin.html", import.meta.url), "utf8");
for (const pin of ["issueKey", "Cloudflare API budget", "usage30d"]) ok(admin.includes(pin), "admin pin " + pin);
console.log(`p7-instant-apikey ${n}/${n} pass`);
