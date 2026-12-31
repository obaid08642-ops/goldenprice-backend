// Phase 5 iOS: token-kind classification (raw APNs never enters FCM),
// native-config patches (entitlements/Info.plist/AppDelegate/version),
// privacy manifest, generated assets, client Firebase path wiring.
import { readFileSync, existsSync, statSync } from "node:fs";
import { classifyTokenKind, isFcmSendable, looksLikeRawApnsToken } from "../push-token-kind.js";
import {
  iosEntitlements, patchInfoPlist, patchAppDelegate, patchPbxprojVersion, privacyManifest,
} from "../app/scripts/apply-native-config.mjs";

let pass = 0, fail = 0, skip = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log(`FAIL ${name}`); } };

const APNS = "a1b2c3d4".repeat(8); // 64 hex = raw APNs device token shape
const FCM = "fMcToken123:APA91bExample-registration_token_value_0123456789";

// --- token kind ---
ok("raw apns shape detected", looksLikeRawApnsToken(APNS));
ok("fcm token not apns shape", !looksLikeRawApnsToken(FCM));
ok("ios legacy undeclared = apns", classifyTokenKind({ platform: "ios", token: APNS }) === "apns");
ok("android legacy undeclared = fcm", classifyTokenKind({ platform: "android", token: FCM }) === "fcm");
ok("ios declared fcm + fcm shape = fcm", classifyTokenKind({ platform: "ios", token: FCM, declared: "fcm" }) === "fcm");
ok("declared fcm but apns shape downgraded", classifyTokenKind({ platform: "ios", token: APNS, declared: "fcm" }) === "apns");
ok("sendable: fcm row", isFcmSendable({ token: FCM, platform: "ios", token_kind: "fcm" }));
ok("not sendable: apns row", !isFcmSendable({ token: APNS, platform: "ios", token_kind: "apns" }));
ok("not sendable: legacy ios row", !isFcmSendable({ token: APNS, platform: "ios", token_kind: null }));
ok("sendable: legacy android row", isFcmSendable({ token: FCM, platform: "android", token_kind: null }));
ok("not sendable: kind fcm but apns shape", !isFcmSendable({ token: APNS, platform: "ios", token_kind: "fcm" }));

// --- entitlements ---
const ent = iosEntitlements();
ok("entitlement applinks both hosts", ent.includes("applinks:radarprice.org") && ent.includes("applinks:world.radarprice.org"));
ok("entitlement aps-environment", ent.includes("<key>aps-environment</key>"));

// --- Info.plist ---
const plist0 = `<?xml version="1.0" encoding="UTF-8"?>\n<plist version="1.0">\n<dict>\n\t<key>CFBundleName</key>\n\t<string>App</string>\n</dict>\n</plist>\n`;
const p1 = patchInfoPlist(plist0, {});
ok("plist remote-notification", p1.plist.includes("remote-notification"));
ok("plist export compliance", p1.plist.includes("ITSAppUsesNonExemptEncryption"));
ok("plist no admob without env", !p1.plist.includes("GADApplicationIdentifier") && !p1.plist.includes("NSUserTrackingUsageDescription"));
ok("plist idempotent", patchInfoPlist(p1.plist, {}).plist === p1.plist);
const p2 = patchInfoPlist(plist0, { ADMOB_IOS_APP_ID: "ca-app-pub-1234567890123456~1234567890" });
ok("plist admob gated on", p2.plist.includes("GADApplicationIdentifier") && p2.plist.includes("cstr6suwn9.skadnetwork") && p2.plist.includes("NSUserTrackingUsageDescription"));
let threw = false;
try { patchInfoPlist(plist0, { ADMOB_IOS_APP_ID: "bogus" }); } catch { threw = true; }
ok("plist bad admob id fails loudly", threw);

// --- AppDelegate ---
const swift0 = `import UIKit\nimport Capacitor\n\n@UIApplicationMain\nclass AppDelegate: UIResponder, UIApplicationDelegate {\n    func application(_ application: UIApplication, didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {\n        return true\n    }\n}\n`;
const s1 = patchAppDelegate(swift0);
ok("appdelegate firebase configure", s1.swift.includes("FirebaseApp.configure()") && s1.swift.includes("import FirebaseCore"));
ok("appdelegate apns forwarding", s1.swift.includes("Messaging.messaging().apnsToken = deviceToken") && s1.swift.includes("import FirebaseMessaging"));
ok("appdelegate idempotent", patchAppDelegate(s1.swift).swift === s1.swift);
threw = false;
try { patchAppDelegate("class X {}"); } catch { threw = true; }
ok("appdelegate unknown template fails loudly", threw);

// --- versioning ---
const pbx0 = "\t\t\t\tPRODUCT_BUNDLE_IDENTIFIER = com.radarprice.app;\n";
const v1 = patchPbxprojVersion(pbx0, { marketingVersion: "1.1.0", buildNumber: "7" });
ok("pbx marketing version", v1.pbx.includes("MARKETING_VERSION = 1.1.0;"));
ok("pbx build number", v1.pbx.includes("CURRENT_PROJECT_VERSION = 7;"));
const v2 = patchPbxprojVersion(v1.pbx, { marketingVersion: "1.2.0", buildNumber: "8" });
ok("pbx version bump replaces", v2.pbx.includes("MARKETING_VERSION = 1.2.0;") && v2.pbx.includes("CURRENT_PROJECT_VERSION = 8;") && !v2.pbx.includes("1.1.0"));
threw = false;
try { patchPbxprojVersion(pbx0, { marketingVersion: "x", buildNumber: "1" }); } catch { threw = true; }
ok("pbx bad version fails loudly", threw);

// --- privacy manifest ---
const manifest = privacyManifest();
ok("privacy no tracking", manifest.includes("<key>NSPrivacyTracking</key>") && manifest.includes("<false/>"));
ok("privacy device id declared", manifest.includes("NSPrivacyCollectedDataTypeDeviceID"));
ok("privacy required-reason apis", ["CA92.1", "C617.1", "E174.1", "35F9.1"].every((r) => manifest.includes(r)));

// --- assets + client wiring ---
// Binary assets cannot cross the GitHub App text channel used for PRs, so
// they are generated, not committed (app/assets/README.md). When present
// they must be real PNGs of the exact store sizes; when absent the check
// is an explicit SKIP (counted below, never a silent pass) and the
// generator + source logo must exist so absence is always recoverable:
//   python3 app/scripts/generate-assets.py
const ASSET_SIZES = { "app/assets/icon.png": 1024, "app/assets/splash.png": 2732, "app/assets/splash-dark.png": 2732 };
for (const [f, dim] of Object.entries(ASSET_SIZES)) {
  const url = new URL(`../${f}`, import.meta.url);
  if (!existsSync(url)) {
    skip++;
    console.log(`SKIP asset ${f}: binary not in repo (text channel) — run python3 app/scripts/generate-assets.py`);
    continue;
  }
  const head = readFileSync(url).subarray(0, 24);
  const png = head.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  ok(`asset ${f} is ${dim}x${dim} PNG >10KB`,
    png && head.readUInt32BE(16) === dim && head.readUInt32BE(20) === dim && statSync(url).size > 10000);
}
ok("asset generator exists", existsSync(new URL("../app/scripts/generate-assets.py", import.meta.url)));
ok("asset source logo exists", existsSync(new URL("../web/public/logo.png", import.meta.url)));
const pushTs = readFileSync(new URL("../web/src/scripts/push.ts", import.meta.url), "utf8");
ok("client ios firebase path", pushTs.includes("FirebaseMessaging") && pushTs.includes('nativePlatform() === "ios"'));
ok("client sends tokenKind fcm", pushTs.includes('tokenKind: "fcm"'));
const pkg = JSON.parse(readFileSync(new URL("../app/package.json", import.meta.url), "utf8"));
ok("shell bundles firebase messaging", Boolean(pkg.dependencies["@capacitor-firebase/messaging"]));

console.log(`p5-ios ${pass}/${pass + fail} passed, ${skip} skipped (binary assets absent)`);
process.exit(fail ? 1 : 0);
