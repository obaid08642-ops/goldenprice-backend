import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { patchAndroidManifest, admobManifestPatch } from "../app/scripts/apply-native-config.mjs";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const cfg = read("web/src/lib/admob-config.ts");
const admob = read("web/src/scripts/admob.ts");
const shell = read("web/src/scripts/app-shell.ts");
const css = read("web/src/styles/global.css");
const pkg = JSON.parse(read("app/package.json"));

test("plugin pinned for Capacitor 7 shell", () => {
  assert.match(pkg.dependencies["@capacitor-community/admob"], /^\^7\./);
  assert.match(pkg.dependencies["@capacitor/core"], /^\^7\./);
});

test("empty ids = no ads (config-gated off)", () => {
  assert.match(cfg, /androidBannerUnitId: ""/);
  assert.match(cfg, /isTesting: false/);
  assert.match(admob, /if \(started \|\| !admobReady\(\)\) return/);
  assert.equal(JSON.parse(read("app/admob.config.json")).androidAppId, "");
});

test("banner fixed reserved only; covering formats banned everywhere", () => {
  assert.match(admob, /adSize: "ADAPTIVE_BANNER"/);
  assert.match(admob, /position: "BOTTOM_CENTER"/);
  for (const banned of ["showInterstitial", "prepareInterstitial", "showReward", "prepareReward", "AppOpen", "appOpen"])
    assert.ok(!admob.includes(banned) && !shell.includes(banned), banned);
  assert.match(css, /--rp-admob-h/);
  assert.match(admob, /bannerAdSizeChanged/);
  assert.match(admob, /bannerAdFailedToLoad/);
});

test("UMP consent gate fails closed before initialize/show", () => {
  const ump = admob.indexOf("requestConsentInfo");
  const init = admob.indexOf("AdMob.initialize");
  assert.ok(ump > -1 && init > ump, "consent before initialize");
  assert.match(cfg, /status === "OBTAINED" \|\| status === "NOT_REQUIRED"/);
  assert.match(admob, /showConsentForm/);
  assert.match(admob, /__rpAdmobPrivacyOptions/);
});

test("android+ios, guarded, wired from app-shell (Phase 15)", () => {
  assert.match(cfg, /iosBannerUnitId: ""/);
  assert.match(admob, /platform !== "android" && platform !== "ios"/);
  assert.match(admob, /admobUnitFor\(platform\)/);
  assert.match(admob, /registerPlugin\("AdMob"\)/);
  assert.match(shell, /import\("\.\/admob\.ts"\)/);
});

test("manifest patch: empty id inserts nothing; real id idempotent", () => {
  const xml = `<manifest><application android:label="x"><activity android:name=".Main"><intent-filter><action android:name="android.intent.action.MAIN"/><category android:name="android.intent.category.LAUNCHER"/></intent-filter></activity></application></manifest>`;
  assert.equal(admobManifestPatch(""), "");
  assert.equal(admobManifestPatch("bogus"), "");
  assert.ok(!patchAndroidManifest(xml).xml.includes("APPLICATION_ID"));
  const once = patchAndroidManifest(xml, "ca-app-pub-1234567890123456~1234567890");
  assert.ok(once.xml.includes("com.google.android.gms.ads.APPLICATION_ID"));
  assert.ok(once.xml.includes("com.google.android.gms.permission.AD_ID"));
  const twice = patchAndroidManifest(once.xml, "ca-app-pub-1234567890123456~1234567890");
  assert.equal(twice.xml.match(/APPLICATION_ID/g).length, 1);
});

test("app-ads.txt placeholder documented, single google line", () => {
  const b = read("web/public/app-ads.txt");
  assert.equal(b.match(/^google\.com,/gm).length, 1);
  assert.match(b, /pub-XXXXXXXXXXXXXXXX/);
});
