import assert from "node:assert";
import fs from "node:fs";
import { shareIntents, chartTextSummary, usageSummary, reviewPromptDecision, WIDGET_CONFIG, pendingDeepLink } from "../web/src/lib/p10-ui.js";

let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };

// share intents: 3 networks (no WhatsApp, owner 2027-01-01), encoded, https only
const links = shareIntents("https://radarprice.org/ar/eg/gold/", "سعر الذهب اليوم");
assert.deepEqual(links.map((l) => l.id), ["x", "telegram", "facebook"]); n++;
ok(links.every((l) => l.href.startsWith("https://") && l.href.includes(encodeURIComponent("https://radarprice.org/ar/eg/gold/"))), "encoded url");
assert.equal(shareIntents("javascript:alert(1)", "x").length, 0); n++;
assert.equal(shareIntents("http://radarprice.org/", "x").length, 0); n++;

// chart text alternative
const alt = chartTextSummary([100, 110, 105, 120]);
assert.equal(alt.count, 4); assert.equal(alt.high, 120); assert.equal(alt.low, 100);
assert.equal(alt.direction, "up"); assert.ok(Math.abs(alt.changePct - 20) < 1e-9); n += 5;
assert.equal(chartTextSummary([]), null); assert.equal(chartTextSummary([0, -1, NaN]), null); n += 2;
assert.equal(chartTextSummary([{ v: 50 }, { close: 40 }]).direction, "down"); n++;

// usage dashboard view-model
const u = usageSummary({ plan: "free", scopes: ["kind:precious"], usedToday: 90, dailyBurstLimit: 100, usedThisMonth: 100, monthlyLimit: 1000, perMinute: 10, bandwidthUsedBytesThisMonth: 1048576, bandwidthLimitMB: 50 });
assert.equal(u.dayPct, 90); assert.equal(u.monthPct, 10); assert.equal(u.nearLimit, true); assert.equal(u.bandwidthMB, 1); n += 4;
assert.equal(usageSummary(null), null); n++;

// review prompt: rare, after real use only
const now = 100 * 864e5;
assert.equal(reviewPromptDecision({ visits: 1, firstSeen: now }, now).prompt, false);
assert.equal(reviewPromptDecision({ visits: 9, firstSeen: now - 864e5 }, now).prompt, false);
assert.equal(reviewPromptDecision({ visits: 9, firstSeen: now - 10 * 864e5, lastPrompt: now - 864e5 }, now).prompt, false);
assert.equal(reviewPromptDecision({ visits: 9, firstSeen: now - 10 * 864e5 }, now).prompt, true); n += 4;

// widgets + offline deep link
assert.equal(WIDGET_CONFIG.showAge, true); assert.ok(WIDGET_CONFIG.defaultSymbols.includes("GOLD")); n += 2;
const wj = JSON.parse(fs.readFileSync(new URL("../app/native/widgets.json", import.meta.url), "utf8"));
assert.equal(wj.refreshMinutes, WIDGET_CONFIG.refreshMinutes); assert.equal(wj.showAge, true); n += 2;
assert.equal(pendingDeepLink("https://radarprice.org/ar/eg/gold/"), "https://radarprice.org/ar/eg/gold/");
assert.equal(pendingDeepLink("https://evil.example/"), null);
assert.equal(pendingDeepLink("http://radarprice.org/"), null); n += 3;

// wiring pins
const read = (p) => fs.readFileSync(new URL(p, import.meta.url), "utf8");
const dev = read("../web/src/pages/[lang]/developers.astro");
for (const id of ["verify-form", "usage-form", "churn-form", "period-row", "renew-row"]) ok(dev.includes(id), `developers ${id}`);
ok(dev.includes("/api/keys/verify") && dev.includes("/v1/usage") && dev.includes("/api/billing/churn-save"), "developers endpoints");
ok(read("../web/src/pages/en/developers.astro").includes("usage-form"), "en usage");
const asset = read("../web/src/components/AssetPage.astro");
ok(asset.includes("shareIntents") && asset.includes("chart-alt") && asset.includes("chartTextSummary"), "asset share+chart alt");
const admin = read("../public/admin.html");
ok(admin.includes("renderAudit") && admin.includes("renderPrivacy") && admin.includes("audit-filter"), "admin polish");
const shell = read("../web/src/scripts/app-shell.ts");
ok(shell.includes("rp-pending-deeplink") && !shell.includes("maybeReviewPrompt"), "app shell (review prompt single-owned by app-feel)");
ok(read("../web/src/scripts/app-feel.ts").includes("InAppReview"), "app-feel owns in-app review");
ok(read("../app/www/index.html").includes('get("next")'), "offline next");
const css = read("../web/src/styles/global.css");
ok(css.includes("html.rp-app .bnav") && css.includes("var(--rp-admob-h,0px) + 56px"), "tab bar + admob reserve");
ok(css.includes(".share-intent") && css.includes("min-height:48px"), "share touch target");

console.log(`p10-ui-app: ${n} assertions OK`);
