// APP/NOTIFICATION remaining-items guard (2027-01-01):
// 1 dead plugins now real Capacitor-7 deps, 2 widgets, 3 assetlinks,
// 4 iOS update placeholder, 5 token rotation, 6 quiet-hours latch,
// 7 attempt-cap cooldown, 8 FCM error classification.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { classifyFcmError } from "../fcm-push.js";
import { checkNativeAlerts, rotationPlan, tokenHashOf } from "../native-price-alerts.js";
import { attemptDue, recordAttemptFailure, MAX_SEND_ATTEMPTS, ATTEMPT_COOLDOWN_MS } from "../alert-attempts.js";
import { storeUpdateUrl } from "../web/src/lib/app-feel-core.js";
import {
  androidWidgetProviderJava, androidWidgetInfoXml, iosWidgetSwift,
  iosWidgetInfoPlist, assetlinksStatus, patchAndroidManifest,
} from "../app/scripts/apply-native-config.mjs";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const TOKEN = "fcm-token-".padEnd(40, "x");
const row = (over = {}) => ({
  id: 1, token: TOKEN, platform: "android", token_kind: "fcm",
  sym: "GOLD", dir: "above", target: 3000, label: "3000", lang: "en", cc: "US",
  prefs: { enabled: true, types: { alerts: true }, quiet: { enabled: false } },
  ...over,
});
const base = {
  prices: { GOLD: 3100 }, pathFor: () => "/en/us/gold/", nameFor: (s) => s,
  markFired: async () => {}, pruneToken: async () => {},
};

// --- 1: plugins are real, Capacitor-7-line deps with matching APIs ---
test("plugins: 3 deps in app/package.json + lockfile, Cap7 ranges", () => {
  const pkg = JSON.parse(read("app/package.json"));
  assert.match(pkg.dependencies["@aparajita/capacitor-biometric-auth"], /^\^9\./); // 9.x = Capacitor 7 line
  assert.match(pkg.dependencies["@capgo/capacitor-navigation-bar"], /^\^7\./);
  assert.match(pkg.dependencies["@capacitor-community/in-app-review"], /^\^7\./);
  const lock = JSON.parse(read("app/package-lock.json"));
  for (const name of ["@aparajita/capacitor-biometric-auth", "@capgo/capacitor-navigation-bar", "@capacitor-community/in-app-review"]) {
    assert.ok(lock.packages[`node_modules/${name}`]?.version, `${name} in lockfile`);
    assert.equal(lock.packages[""].dependencies[name], pkg.dependencies[name]);
  }
  const feel = read("web/src/scripts/app-feel.ts");
  assert.ok(feel.includes("setNavigationBarColor"), "Capgo API name, not hugotomazi setColor");
  assert.ok(feel.includes('plugin("BiometricAuth")') && feel.includes("allowDeviceCredential"));
  assert.ok(feel.includes('plugin("InAppReview")'));
  assert.ok(read("app/capacitor.config.ts").includes("NavigationBar:"));
  // biometric flag has a real writer now (settings toggle), native-only
  assert.ok(read("web/src/scripts/notifications.ts").includes("rp_biometric_lock"));
  assert.ok(read("web/src/pages/[lang]/my-gold.astro").includes("nt-biometric"));
  // single review-prompt owner
  assert.ok(!read("web/src/scripts/app-shell.ts").includes("maybeReviewPrompt"));
});

// --- 2: widgets 2/2 code, 0/2 device-proven ---
test("widgets: Android provider wired, iOS Swift source complete", () => {
  const java = androidWidgetProviderJava();
  assert.ok(java.includes("extends AppWidgetProvider") && java.includes("overview?lite=1"));
  assert.ok(java.includes("stale") && java.includes("radarprice://gold"));
  assert.ok(androidWidgetInfoXml().includes('android:updatePeriodMillis="1800000"'));
  const manifest = '<manifest><application><activity><intent-filter><category android:name="android.intent.category.LAUNCHER"/></intent-filter></activity></application></manifest>';
  const once = patchAndroidManifest(manifest);
  assert.ok(once.xml.includes("RadarPriceWidgetProvider"));
  assert.ok(once.xml.includes("USE_BIOMETRIC"));
  assert.deepEqual(patchAndroidManifest(once.xml).notes, []);
  const swift = iosWidgetSwift();
  assert.ok(swift.includes('kind = "RadarPriceWidget"') && swift.includes(".systemSmall"));
  assert.ok(swift.includes("overview?lite=1") && swift.includes("stale"));
  assert.ok(iosWidgetInfoPlist().includes("com.apple.widgetkit-extension"));
  const apply = read("app/scripts/apply-native-config.mjs");
  assert.ok(apply.includes("RadarPriceWidgetProvider.java") && apply.includes("RadarPriceWidget.swift"));
});

// --- 3: assetlinks honest-empty + guard ---
test("assetlinks: empty ok, placeholder/malformed/duplicate rejected", () => {
  const live = read("web/public/.well-known/assetlinks.json");
  const st = assetlinksStatus(live);
  assert.equal(st.ok, true); // empty (owner) or real fingerprints
  assert.equal(assetlinksStatus('[{"target":{"sha256_cert_fingerprints":["AA:BB:CC"]}}]').ok, false);
  const fp = Array(32).fill("AB").join(":");
  assert.equal(assetlinksStatus(JSON.stringify([{ target: { sha256_cert_fingerprints: [fp, fp] } }])).ok, false);
  assert.equal(assetlinksStatus(JSON.stringify([{ target: { sha256_cert_fingerprints: [fp] } }])).ok, true);
  assert.ok(read("app/scripts/apply-native-config.mjs").includes("OWNER: assetlinks.json"));
});

// --- 4: iOS update URL placeholder removed ---
test("storeUpdateUrl: iOS null until real listing, placeholder rejected", () => {
  assert.equal(storeUpdateUrl("ios", { iosStoreUrl: "" }), null);
  assert.equal(storeUpdateUrl("ios", {}), null);
  assert.equal(storeUpdateUrl("ios", { iosStoreUrl: "https://apps.apple.com/app/radar-price/id0000000000" }), null);
  assert.equal(storeUpdateUrl("ios", { iosStoreUrl: "https://evil.example/app/x/id123456789" }), null);
  assert.equal(
    storeUpdateUrl("ios", { iosStoreUrl: "https://apps.apple.com/us/app/radar-price/id1234567890" }),
    "https://apps.apple.com/us/app/radar-price/id1234567890");
  assert.match(storeUpdateUrl("android", {}), /play\.google\.com.*com\.radarprice\.app/);
  assert.equal(storeUpdateUrl("web", {}), null);
  assert.ok(!read("web/src/scripts/app-feel.ts").includes("id0000000000"));
  assert.equal(JSON.parse(read("web/public/app-version.json")).iosStoreUrl, "");
});

// --- 5: token rotation plan + wiring ---
test("rotationPlan: valid pair migrates, junk rejected", () => {
  const plan = rotationPlan({ token: TOKEN, previousToken: "old-token-".padEnd(40, "y"), platform: "android" });
  assert.equal(plan.toHash, tokenHashOf(TOKEN));
  assert.equal(rotationPlan({ token: TOKEN, previousToken: TOKEN, platform: "android" }), null);
  assert.equal(rotationPlan({ token: TOKEN, previousToken: "short", platform: "android" }), null);
  assert.equal(rotationPlan({ token: TOKEN, previousToken: "old-token-".padEnd(40, "y"), platform: "web" }), null);
  const server = read("server.js");
  assert.ok(server.includes("migrateRotatedToken") && server.includes("previousToken"));
  assert.ok(server.includes("UPDATE native_alerts SET token ="));
  const push = read("web/src/scripts/push.ts");
  assert.ok(push.includes("rp_push_token") && push.includes("previousToken"));
});

// --- 6: quiet-hours latch survives recross ---
test("latch: crossed in quiet hours, recrossed back, still delivers after", async () => {
  const quiet = { enabled: true, types: { alerts: true }, quiet: { enabled: true, start: "22:00", end: "07:00" }, tzOffsetMinutes: 0 };
  const latched = [];
  let sent = 0;
  const night = new Date("2027-01-01T23:00:00Z");
  const s1 = await checkNativeAlerts({
    ...base, rows: [row({ prefs: quiet })], date: night,
    send: async () => { sent++; return { ok: true }; },
    markCrossed: async (id) => latched.push(id),
  });
  assert.equal(sent, 0); // quiet: deferred, not sent
  assert.deepEqual(latched, [1]); // but crossing latched
  assert.equal(s1.deferred, 1);
  // Morning: price back below target — latched alert still fires once.
  const fired = [];
  const s2 = await checkNativeAlerts({
    ...base, prices: { GOLD: 2900 },
    rows: [row({ prefs: quiet, crossed_at: night.toISOString() })],
    date: new Date("2027-01-02T08:00:00Z"),
    send: async () => { sent++; return { ok: true }; },
    markFired: async (id) => fired.push(id),
    markCrossed: async () => { throw new Error("must not re-latch"); },
  });
  assert.equal(sent, 1);
  assert.deepEqual(fired, [1]);
  assert.equal(s2.fired, 1);
  // Stale latch (>7d) retires unsent instead of surprising the user.
  const retired = [];
  const s3 = await checkNativeAlerts({
    ...base, prices: { GOLD: 2900 },
    rows: [row({ crossed_at: "2026-12-20T00:00:00Z" })],
    date: new Date("2027-01-02T08:00:00Z"),
    send: async () => { sent++; return { ok: true }; },
    retireAlert: async (id) => retired.push(id),
  });
  assert.equal(s3.expired, 1);
  assert.deepEqual(retired, [1]);
  assert.equal(sent, 1);
});

// --- 7: attempt cap is a cooldown, not death ---
test("attempts: backoff, cap cooldown resets, config/quota never count", () => {
  const attempts = new Map();
  const t0 = 1_000_000;
  assert.equal(attemptDue(attempts, 1, t0), true);
  recordAttemptFailure(attempts, 1, { nowMs: t0, category: "config" });
  assert.equal(attempts.get(1).count, 0); // config never counts
  assert.equal(attemptDue(attempts, 1, t0 + 1000), false);
  assert.equal(attemptDue(attempts, 1, t0 + 3600_000 + 1), true);
  recordAttemptFailure(attempts, 1, { nowMs: t0, category: "quota", retryAfterMs: 120_000 });
  assert.equal(attempts.get(1).count, 0);
  assert.equal(attempts.get(1).retryAt, t0 + 120_000);
  for (let i = 0; i < MAX_SEND_ATTEMPTS; i++) {
    recordAttemptFailure(attempts, 2, { nowMs: t0, category: "transient" });
  }
  assert.equal(attempts.get(2).count, MAX_SEND_ATTEMPTS);
  assert.equal(attemptDue(attempts, 2, t0 + ATTEMPT_COOLDOWN_MS - 1), false);
  assert.equal(attemptDue(attempts, 2, t0 + ATTEMPT_COOLDOWN_MS + 1), true); // revives
  assert.equal(attempts.has(2), false); // fresh budget
  // legacy capped plain number starts cooldown instead of dying
  const legacy = new Map([[3, 10]]);
  assert.equal(attemptDue(legacy, 3, t0), false);
  assert.equal(attemptDue(legacy, 3, t0 + ATTEMPT_COOLDOWN_MS + 1), true);
});

test("checkNativeAlerts: config failure does not count toward cap", async () => {
  const attempts = new Map();
  const s = await checkNativeAlerts({
    ...base, rows: [row()], attempts, date: new Date("2027-01-01T12:00:00Z"),
    send: async () => ({ ok: false, error: "fcm-not-configured" }),
    markCrossed: async () => {},
  });
  assert.equal(s.failed, 1);
  assert.equal(attempts.get(1).count, 0);
});

// --- 8: FCM classification matrix ---
test("classifyFcmError: prune only truly dead tokens", () => {
  const c = (status, detail, ra) => classifyFcmError(status, JSON.stringify(detail), ra);
  assert.equal(c(404, { error: { status: "UNREGISTERED" } }).invalidToken, true);
  assert.equal(c(403, { error: { details: [{ errorCode: "SENDER_ID_MISMATCH" }] } }).invalidToken, true);
  assert.equal(c(400, { error: { status: "INVALID_ARGUMENT", message: "Invalid value at message.token" } }).invalidToken, true);
  const payload = c(400, { error: { status: "INVALID_ARGUMENT", message: "Invalid value at message.notification.title" } });
  assert.equal(payload.category, "payload");
  assert.equal(payload.invalidToken, false);
  for (const [status, code] of [[401, "THIRD_PARTY_AUTH_ERROR"], [401, "UNAUTHENTICATED"], [403, "PERMISSION_DENIED"]]) {
    const r = c(status, { error: { status: code } });
    assert.equal(r.category, "config", code);
    assert.equal(r.invalidToken, false);
    assert.equal(r.countsTowardCap, false);
  }
  const quota = c(429, { error: { status: "QUOTA_EXCEEDED" } }, 120);
  assert.equal(quota.category, "quota");
  assert.equal(quota.retryAfterMs, 120_000);
  assert.equal(quota.countsTowardCap, false);
  for (const status of [500, 503]) {
    const r = c(status, { error: { status: "UNAVAILABLE" } });
    assert.equal(r.category, "transient");
    assert.equal(r.invalidToken, false);
    assert.equal(r.countsTowardCap, true);
  }
});
