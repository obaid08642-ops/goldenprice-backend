import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { routeDeepLink, pushRoute, backAction, updateDecision, reviewDue, activeTab, resumeAction } from "../web/src/lib/app-feel-core.js";
import { androidShortcutsXml, patchAndroidManifest, patchAndroidTheme, patchInfoPlist } from "../app/scripts/apply-native-config.mjs";

// Deep links: https allow-list + radarprice:// shortcuts
assert.equal(routeDeepLink("https://radarprice.org/ar/eg/gold/"), "https://radarprice.org/ar/eg/gold/");
assert.equal(routeDeepLink("https://evil.example/ar/eg/gold/"), null);
assert.equal(routeDeepLink("http://radarprice.org/ar/eg/gold/"), null);
assert.equal(routeDeepLink("radarprice://gold", "ar", "sa"), "https://radarprice.org/ar/sa/gold/");
assert.equal(routeDeepLink("radarprice://gold/eg", "ar", "sa"), "https://radarprice.org/ar/eg/gold/");
assert.equal(routeDeepLink("radarprice://rates", "ar", "eg"), "https://radarprice.org/ar/eg/rates/");
assert.equal(routeDeepLink("radarprice://my-gold", "ar", "eg"), "https://radarprice.org/ar/my-gold/");
assert.equal(routeDeepLink("radarprice://../etc"), null);

// Push routing all types
assert.equal(pushRoute({ url: "https://world.radarprice.org/en/us/gold/" }), "https://world.radarprice.org/en/us/gold/");
assert.equal(pushRoute({ url: "https://evil.example/x", sym: "gold", lang: "ar", cc: "eg" }), "https://radarprice.org/ar/eg/gold/");
assert.equal(pushRoute({ type: "alert", sym: "bitcoin", lang: "en", cc: "us" }), "https://radarprice.org/en/us/bitcoin/");
assert.equal(pushRoute({ type: "daily", lang: "ar", cc: "eg" }), "https://radarprice.org/ar/eg/");
assert.equal(pushRoute({ type: "news", lang: "ar" }), "https://radarprice.org/ar/news/");
assert.equal(pushRoute({}), null);

// Back / update / review / tab / resume decisions
assert.equal(backAction({ overlayOpen: true, canGoBack: true }), "close-overlay");
assert.equal(backAction({ canGoBack: true }), "history");
assert.equal(backAction({ now: 10000, lastRootBackAt: 0 }), "confirm-exit");
assert.equal(backAction({ now: 11000, lastRootBackAt: 10000 }), "exit");
assert.equal(updateDecision("1.0.0", { minVersion: "1.1.0", latestVersion: "1.2.0" }), "required");
assert.equal(updateDecision("1.1.0", { minVersion: "1.0.0", latestVersion: "1.2.0" }), "optional");
assert.equal(updateDecision("1.2.0", { latestVersion: "1.2.0" }), "none");
const DAY = 86400000;
assert.equal(reviewDue({ visits: 5, firstSeenAt: 0, lastPromptAt: 0, now: 4 * DAY }), true);
assert.equal(reviewDue({ visits: 2, firstSeenAt: 0, lastPromptAt: 0, now: 40 * DAY }), false);
assert.equal(activeTab("/ar/eg/gold/"), "markets"); // asset page is Markets, not Home (audit A)
assert.equal(activeTab("/ar/eg/"), "home");
assert.equal(activeTab("/zh-tw/tw/"), "home");
assert.equal(activeTab("/ar/crypto/"), "markets");
assert.equal(activeTab("/ar/eg/rates/"), "markets");
assert.equal(activeTab("/ar/my-gold/"), "watch");
assert.equal(resumeAction(30000), "none");
assert.equal(resumeAction(120000), "soft-refresh");
assert.equal(resumeAction(3600000), "reload");

// Native config patches idempotent
const manifest = '<manifest><application><activity><intent-filter><action android:name="android.intent.action.MAIN"/><category android:name="android.intent.category.LAUNCHER"/></intent-filter></activity></application></manifest>';
const once = patchAndroidManifest(manifest);
assert.ok(once.xml.includes('android:scheme="radarprice"'));
assert.ok(once.xml.includes("android.app.shortcuts"));
assert.deepEqual(patchAndroidManifest(once.xml).notes, []);
assert.ok(androidShortcutsXml().includes("radarprice://gold"));
assert.ok(patchAndroidTheme('<resources><style name="AppTheme"></style></resources>').xml.includes("navigationBarColor"));
const plist = patchInfoPlist("<?xml?><plist><dict></dict></plist>");
assert.ok(plist.plist.includes("UIApplicationShortcutItems"));
assert.ok(plist.plist.includes("<string>radarprice</string>"));
assert.deepEqual(patchInfoPlist(plist.plist).notes, []);

// Wiring pins
const shell = readFileSync(new URL("../web/src/scripts/app-shell.ts", import.meta.url), "utf8");
assert.ok(shell.includes("app-feel.ts") && shell.includes("backAction"));
const feel = readFileSync(new URL("../web/src/scripts/app-feel.ts", import.meta.url), "utf8");
for (const pin of ["StatusBar", "NavigationBar", "__rpShare", "rp_biometric_lock", "app-version.json", "InAppReview", "rp-offline"]) assert.ok(feel.includes(pin), pin);
const base = readFileSync(new URL("../web/src/layouts/Base.astro", import.meta.url), "utf8");
assert.ok((base.match(/data-tab=/g) || []).length >= 5);
console.log("p10-appfeel OK");
