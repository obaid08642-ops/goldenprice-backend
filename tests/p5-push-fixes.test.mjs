// Phase 5 push fixes: Android price_alerts channel creation, token-kind
// handling (raw APNs never sent to FCM / never pruned), badge counts,
// quiet-hours + prefs gate inside the firing pass, deep-link data.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { buildFcmMessage, tokenKindFor } from "../fcm-push.js";
import { validateNativeAlert, checkNativeAlerts } from "../native-price-alerts.js";
import { patchAndroidManifest } from "../app/scripts/apply-native-config.mjs";

const FCM = "fcmTokenPart:APA91b" + "x".repeat(120);
const APNS = "ab".repeat(32); // 64 hex

test("token kind: platform defaults, declared kind, shape mismatch rejected", () => {
  assert.equal(tokenKindFor("android", "", FCM), "fcm");
  assert.equal(tokenKindFor("ios", "", APNS), "apns");
  assert.equal(tokenKindFor("ios", "fcm", FCM), "fcm"); // future Firebase iOS SDK
  assert.equal(tokenKindFor("ios", "fcm", APNS), null); // raw APNs mislabelled
  assert.equal(tokenKindFor("android", "apns", APNS), null);
  assert.equal(tokenKindFor("ios", "apns", FCM), null);
  assert.equal(tokenKindFor("web", "", FCM), null);
  assert.equal(tokenKindFor("android", "", "short"), null);
});

test("validateNativeAlert carries kind and rejects mislabelled token", () => {
  const bySym = { GOLD: {} };
  const ok = validateNativeAlert({ token: APNS, platform: "ios", sym: "GOLD", target: 3000 }, bySym);
  assert.equal(ok.ok, true);
  assert.equal(ok.value.kind, "apns");
  const bad = validateNativeAlert({ token: APNS, platform: "ios", kind: "fcm", sym: "GOLD", target: 3000 }, bySym);
  assert.equal(bad.ok, false);
});

test("FCM message: channel, badge both platforms, deep-link data, collapse/tag", () => {
  const m = buildFcmMessage({ token: FCM, title: "t", body: "b", url: "https://radarprice.org/ar/eg/gold/", badge: 3, type: "alerts", sym: "GOLD" }).message;
  assert.equal(m.android.notification.channel_id, "price_alerts");
  assert.equal(m.android.notification.notification_count, 3);
  assert.equal(m.apns.payload.aps.badge, 3);
  assert.equal(m.data.url, "https://radarprice.org/ar/eg/gold/");
  assert.equal(m.data.sym, "GOLD");
  assert.equal(m.data.type, "alerts");
  assert.equal(m.android.collapse_key, "price-alert-GOLD");
  const clamped = buildFcmMessage({ token: FCM, title: "t", body: "b", url: "https://radarprice.org/", badge: 500 }).message;
  assert.equal(clamped.apns.payload.aps.badge, 99);
  const bare = buildFcmMessage({ token: FCM, title: "t", body: "b", url: "https://radarprice.org/" }).message;
  assert.equal("badge" in bare.apns.payload.aps, false);
});

const row = (over = {}) => ({ id: 1, token: FCM, platform: "android", kind: "fcm", sym: "GOLD", dir: "above", target: 3000, label: "", lang: "en", cc: "EG", prefs: null, ...over });
const pass = (rows, over = {}) => {
  const sent = [], fired = [], pruned = [];
  return checkNativeAlerts({
    rows, prices: { GOLD: { price: 3100 } },
    send: async (r, p) => { sent.push(p); return { ok: true }; },
    markFired: async (id) => fired.push(id),
    pruneToken: async (t) => pruned.push(t),
    pathFor: (lang, cc, sym) => `/${lang}/${cc.toLowerCase()}/${sym.toLowerCase()}/`,
    site: "https://radarprice.org", nameFor: () => "Gold", attempts: new Map(), ...over,
  }).then((stats) => ({ stats, sent, fired, pruned }));
};

test("delivery: fcm alert fires once with deep link + badge", async () => {
  const { stats, sent, fired } = await pass([row(), row({ id: 2, sym: "GOLD" })]);
  assert.equal(stats.fired, 2);
  assert.deepEqual(fired, [1, 2]);
  assert.equal(sent[0].url, "https://radarprice.org/en/eg/gold/");
  assert.equal(sent[0].badge, 2); // both firing for this token
  assert.equal(sent[0].sym, "GOLD");
});

test("delivery: raw APNs token deferred — not sent, not fired, not pruned", async () => {
  const { stats, sent, fired, pruned } = await pass([row({ token: APNS, platform: "ios", kind: "apns" })]);
  assert.equal(stats.deferred, 1);
  assert.equal(sent.length + fired.length + pruned.length, 0);
  const legacy = await pass([row({ token: APNS, platform: "ios", kind: undefined })]);
  assert.equal(legacy.stats.deferred, 1);
});

test("quiet hours + prefs gate inside firing pass defers, then fires after", async () => {
  const prefs = { enabled: true, types: { alerts: true, daily: false, news: false }, quiet: { enabled: true, start: "22:00", end: "07:00" }, tzOffsetMinutes: 180, favorites: [] };
  // 20:30 UTC = 23:30 Riyadh -> quiet
  const quiet = await pass([row({ prefs })], { date: new Date("2026-12-31T20:30:00Z") });
  assert.equal(quiet.stats.deferred, 1);
  assert.equal(quiet.sent.length, 0);
  // 05:00 UTC = 08:00 Riyadh -> outside quiet
  const awake = await pass([row({ prefs })], { date: new Date("2026-12-31T05:00:00Z") });
  assert.equal(awake.stats.fired, 1);
  const off = await pass([row({ prefs: { ...prefs, enabled: false, quiet: { enabled: false, start: "22:00", end: "07:00" } } })]);
  assert.equal(off.stats.deferred, 1);
});

test("manifest patch: FCM default channel meta-data, idempotent", () => {
  const xml = `<manifest><application android:label="x"><activity android:name=".MainActivity"><intent-filter><action android:name="android.intent.action.MAIN"/><category android:name="android.intent.category.LAUNCHER"/></intent-filter></activity></application></manifest>`;
  const once = patchAndroidManifest(xml);
  assert.match(once.xml, /default_notification_channel_id" android:value="price_alerts"/);
  const twice = patchAndroidManifest(once.xml);
  assert.equal(twice.xml, once.xml);
  assert.equal((twice.xml.match(/default_notification_channel_id/g) || []).length, 1);
});

test("wiring pins: channel creation, kind declaration, badge clear, server kind gates", () => {
  const push = fs.readFileSync(new URL("../web/src/scripts/push.ts", import.meta.url), "utf8");
  assert.match(push, /createChannel\(PRICE_ALERTS_CHANNEL\)/);
  assert.match(push, /id: "price_alerts"/);
  assert.match(push, /tokenKind: "fcm"/);
  assert.match(push, /removeAllDeliveredNotifications/);
  assert.match(push, /pushNotificationActionPerformed/);
  const server = fs.readFileSync(new URL("../server.js", import.meta.url), "utf8");
  assert.match(server, /tokenKindFor\(platform, clean\(b\.tokenKind \|\| b\.kind, 10\), token\)/);
  assert.match(server, /skippedKind/);
  assert.match(server, /t\.platform, t\.token_kind/);
  const db = fs.readFileSync(new URL("../db.js", import.meta.url), "utf8");
  assert.match(db, /ALTER TABLE push_tokens ADD COLUMN IF NOT EXISTS token_kind TEXT/);
});
