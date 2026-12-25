// Native-config patches: App Links intent filter lands in the launcher
// activity (both hosts, autoVerify), POST_NOTIFICATIONS declared, FCM
// Gradle wiring, iOS associated-domains entitlement + pbxproj anchor.
// Every patch is idempotent — re-running apply-native changes nothing.
import {
  patchAndroidManifest, patchRootBuildGradle, patchAppBuildGradle,
  iosEntitlements, patchPbxproj,
} from "../app/scripts/apply-native-config.mjs";

let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log(`FAIL ${name}`); } };

const manifest = `<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android">
    <uses-permission android:name="android.permission.INTERNET" />
    <application android:label="Radar Price">
        <activity android:name=".MainActivity" android:exported="true">
            <intent-filter>
                <action android:name="android.intent.action.MAIN" />
                <category android:name="android.intent.category.LAUNCHER" />
            </intent-filter>
        </activity>
    </application>
</manifest>`;

const once = patchAndroidManifest(manifest);
ok("autoVerify intent filter added", once.xml.includes('android:autoVerify="true"'));
ok("apex host", once.xml.includes('android:host="radarprice.org"'));
ok("world host", once.xml.includes('android:host="world.radarprice.org"'));
ok("https scheme only", !once.xml.includes('android:scheme="http"'));
ok("POST_NOTIFICATIONS declared", once.xml.includes("android.permission.POST_NOTIFICATIONS"));
ok("filter inside launcher activity",
  once.xml.indexOf("autoVerify") > once.xml.indexOf("LAUNCHER")
  && once.xml.indexOf("autoVerify") < once.xml.indexOf("</activity>"));
const twice = patchAndroidManifest(once.xml);
ok("manifest patch idempotent", twice.xml === once.xml && twice.notes.length === 0);

let threw = false;
try { patchAndroidManifest("<manifest><application></application></manifest>"); } catch { threw = true; }
ok("manifest without launcher fails loudly", threw);

const rootGradle = "buildscript {\n    dependencies {\n        classpath 'com.android.tools.build:gradle:8.7.2'\n    }\n}\n";
const rootOnce = patchRootBuildGradle(rootGradle);
ok("google-services classpath", rootOnce.gradle.includes("classpath 'com.google.gms:google-services:"));
ok("root gradle idempotent", patchRootBuildGradle(rootOnce.gradle).gradle === rootOnce.gradle);

const appOnce = patchAppBuildGradle("apply plugin: 'com.android.application'\n");
ok("google-services plugin applied", appOnce.gradle.includes("apply plugin: 'com.google.gms.google-services'"));
ok("app gradle idempotent", patchAppBuildGradle(appOnce.gradle).gradle === appOnce.gradle);

const ent = iosEntitlements();
ok("entitlement apex", ent.includes("<string>applinks:radarprice.org</string>"));
ok("entitlement world", ent.includes("<string>applinks:world.radarprice.org</string>"));
ok("entitlement key", ent.includes("com.apple.developer.associated-domains"));

const pbx = "\t\t\t\tPRODUCT_BUNDLE_IDENTIFIER = com.radarprice.app;\n";
const pbxOnce = patchPbxproj(pbx);
ok("CODE_SIGN_ENTITLEMENTS set", pbxOnce.pbx.includes("CODE_SIGN_ENTITLEMENTS = App/App.entitlements;"));
ok("pbxproj idempotent", patchPbxproj(pbxOnce.pbx).pbx === pbxOnce.pbx);

console.log(`app-native-config ${pass}/${pass + fail}`);
process.exit(fail ? 1 : 0);
