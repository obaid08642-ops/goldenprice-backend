import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { buildFcmMessage } from "../fcm-push.js";
import { patchAppDelegate, patchPbxproj, iosEntitlements } from "../app/scripts/apply-native-config.mjs";

const read = (p) => fs.readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

test("FCM messages carry TTL + apns expiration", () => {
  const m = buildFcmMessage({ token: "x".repeat(40), title: "t", body: "b", url: "https://radarprice.org/en/us/gold/", type: "alerts", sym: "GOLD" });
  assert.equal(m.message.android.ttl, "3600s");
  assert.ok(Number(m.message.apns.headers["apns-expiration"]) > Date.now() / 1000);
  const d = buildFcmMessage({ token: "x".repeat(40), title: "t", body: "b", url: "https://radarprice.org/", type: "daily" });
  assert.equal(d.message.android.ttl, "43200s");
});

test("consent: explicit user choice survives non-EEA, ads state exposed", () => {
  const c = read("web/src/lib/consent.ts");
  assert.match(c, /function realChoice\(cur\)/); // 2027-01-02: user/banner/tcf are real choices
  assert.match(c, /data-rp-ads-consent/);
  assert.match(read("web/src/styles/global.css"), /data-rp-ads-consent="pending"/);
});

test("adsense phantom network only when units exist; alerts tab targets gold", () => {
  assert.match(read("web/src/lib/ads.ts"), /configured: Object\.values\(AD_SLOTS\)\.some\(Boolean\)/);
  assert.match(read("web/src/layouts/Base.astro"), /"gold"\)\) \+ "#alert"/);
});

test("server: broadcast uncapped, native digest, reentrancy, newsletter confirm-only", () => {
  const s = read("server.js");
  assert.doesNotMatch(s, /FROM push_tokens ORDER BY updated_at DESC LIMIT 500/);
  assert.match(s, /checkNativeDigests/);
  assert.match(s, /alertPassRunning/);
  assert.doesNotMatch(s, /unsubscribed_at = NULL`\s*\n\s*\} catch \{ return res\.status\(500\)\.json\(\{ ok: false, error: "failed" \}\); \}\n  const confirmUrl/);
  assert.match(s, /oldEndpoint/);
});

test("iOS: APNs forwarding injected into existing method, bundle files, production aps", () => {
  const swift = `import UIKit\nclass AppDelegate {\n func application(_ application: UIApplication, didFinishLaunchingWithOptions x: Int) -> Bool {\n  return true\n }\n func application(_ application: UIApplication, didRegisterForRemoteNotificationsWithDeviceToken deviceToken: Data) {\n  print(deviceToken)\n }\n}`;
  const out = patchAppDelegate(swift).swift;
  assert.match(out, /Messaging\.messaging\(\)\.apnsToken = deviceToken/);
  assert.match(out, /import FirebaseMessaging/);
  const pbx = `/* Begin PBXBuildFile section */\n/* End PBXBuildFile section */\n/* Begin PBXFileReference section */\n/* End PBXFileReference section */\nABC /* Resources */ = {isa = PBXResourcesBuildPhase; files = (\n); };\nPRODUCT_BUNDLE_IDENTIFIER = com.radarprice.app;`;
  const patched = patchPbxproj(pbx).pbx;
  assert.match(patched, /GoogleService-Info\.plist in Resources/);
  assert.match(patched, /PrivacyInfo\.xcprivacy in Resources/);
  assert.match(iosEntitlements({}), /<string>production<\/string>/);
});

test("codemagic generates assets and versions", () => {
  const y = read("codemagic.yaml");
  assert.match(y, /@capacitor\/assets generate --android/);
  assert.match(y, /@capacitor\/assets generate --ios/);
  assert.match(y, /IOS_BUILD_NUMBER=\$\{BUILD_NUMBER/);
});
