// Deep-link / app-shell wiring guard: the verification files, headers,
// shell chunk, native plugin dependency and owner docs must stay in
// agreement. Fingerprint/Team ID are owner values — this guard pins
// the fail-closed shape (empty fingerprints, single REPLACE token) or
// a real value in valid format, never an invented-looking placeholder.
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = process.argv[2] || join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => readFileSync(join(root, p), "utf8");
let fails = 0;
const check = (name, ok) => { console.log(`${ok ? "OK  " : "FAIL"} ${name}`); if (!ok) fails++; };

// --- Android assetlinks ---
const assetlinks = JSON.parse(read("web/public/.well-known/assetlinks.json"));
const entry = Array.isArray(assetlinks) ? assetlinks[0] : null;
check("assetlinks relation handle_all_urls",
  entry?.relation?.includes("delegate_permission/common.handle_all_urls"));
check("assetlinks package is the Play package",
  entry?.target?.namespace === "android_app" && entry?.target?.package_name === "com.radarprice.app");
const fps = entry?.target?.sha256_cert_fingerprints;
check("assetlinks fingerprints empty (owner step) or real SHA-256 format",
  Array.isArray(fps) && fps.every((f) => /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/.test(f)));

// --- iOS apple-app-site-association ---
const aasa = JSON.parse(read("web/public/.well-known/apple-app-site-association"));
const detail = aasa?.applinks?.details?.[0];
check("AASA appID ends with bundle id, team id owner token or real",
  Array.isArray(detail?.appIDs) && detail.appIDs.length === 1
  && /^(REPLACE_WITH_APPLE_TEAM_ID|[A-Z0-9]{10})\.com\.radarprice\.app$/.test(detail.appIDs[0]));
const components = detail?.components || [];
check("AASA excludes /api/*", components.some((c) => c["/"] === "/api/*" && c.exclude === true));
check("AASA opens all other paths", components.some((c) => c["/"] === "/*" && !c.exclude));

// --- headers: JSON content type on both verification files ---
const headers = read("web/public/_headers");
for (const p of ["/.well-known/assetlinks.json", "/.well-known/apple-app-site-association"]) {
  const i = headers.indexOf(`\n${p}\n`);
  check(`_headers ${p} served as application/json`,
    i !== -1 && headers.slice(i, i + 220).includes("Content-Type: application/json"));
}

// --- shell wiring ---
const base = read("web/src/layouts/Base.astro");
check("Base dynamic-imports app-shell only inside Capacitor",
  base.includes('if ((window as any).Capacitor) import("../scripts/app-shell.ts")'));
const shell = read("web/src/scripts/app-shell.ts");
check("app-shell handles backButton", shell.includes('"backButton"'));
check("app-shell handles appUrlOpen", shell.includes('"appUrlOpen"'));
check("app-shell reads cold launch URL", shell.includes("getLaunchUrl"));

const appPkg = JSON.parse(read("app/package.json"));
check("native shell depends on @capacitor/app ^7",
  /^\^7\./.test(appPkg.dependencies?.["@capacitor/app"] || ""));
check("apply-native script wired",
  (appPkg.scripts?.["apply-native"] || "").includes("apply-native-config.mjs"));
check("native patch script exists", existsSync(join(root, "app/scripts/apply-native-config.mjs")));
check("intent-filter reference copy exists", existsSync(join(root, "app/native/android-intent-filters.xml")));
check("entitlements reference copy exists", existsSync(join(root, "app/native/App.entitlements")));

const config = read("app/capacitor.config.ts");
check("capacitor allowNavigation both hosts",
  config.includes('allowNavigation: ["radarprice.org", "world.radarprice.org"]'));

// --- push sending ---
const server = read("server.js");
check("server imports FCM sender", server.includes('from "./fcm-push.js"'));
check("admin push send endpoint gated",
  server.includes('app.post("/api/admin/push/send"') && server.includes("okAdminPost(req)"));
check("env docs name FCM_SERVICE_ACCOUNT_JSON", read("docs/env.md").includes("FCM_SERVICE_ACCOUNT_JSON"));

// --- owner docs (Arabic, exact steps) ---
const docs = read("docs/app-mobile-ar.md");
for (const needle of ["App signing", "SHA-256", "Team ID", "google-services.json",
  "GoogleService-Info.plist", "FCM_SERVICE_ACCOUNT_JSON", "apply-native", "versionCode"]) {
  check(`owner docs cover ${needle}`, docs.includes(needle));
}

if (fails) { console.error(`app-deeplinks-guard: ${fails} FAIL`); process.exit(1); }
console.log("app-deeplinks-guard OK");
