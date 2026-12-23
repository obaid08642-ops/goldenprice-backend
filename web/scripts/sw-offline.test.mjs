import fs from "node:fs";
// SW_PATH override lets the negative run point at the pre-fix file.
//
// 2026-12-23: the edge 308-redirects /offline.html to /offline on both
// hosts, so a SHELL entry of "/offline.html" made cache.addAll store a
// redirected response, which Chrome refuses to serve for a navigation
// request — the offline fallback broke exactly when it was needed.
// Pin: every SHELL entry is extensionless/direct-200 shaped (no .html
// entry the edge would redirect), the offline fallback matches the
// same "/offline" key the shell stored, and the cache version is at
// least pr-v8 so the redirected pr-v7 entry is purged on activate.
const path = process.env.SW_PATH
  || new URL("../public/sw.js", import.meta.url);
const sw = fs.readFileSync(path, "utf8");
let fail = 0;
const ok = (c, m) => { if (!c) { console.error("FAIL", m); fail++; } };

const shell = /SHELL = \[([^\]]*)\]/.exec(sw);
ok(!!shell, "SHELL list present");
const entries = shell ? [...shell[1].matchAll(/"([^"]+)"/g)].map((m) => m[1]) : [];
ok(entries.includes("/offline"), "offline shell stored under /offline (direct 200)");
ok(!entries.some((e) => e.endsWith(".html")),
  "no .html SHELL entry (edge 308-redirects it; redirected cache entry breaks navigation fallback)");
ok(!sw.includes('caches.match("/offline.html")'),
  "offline fallback never matches the redirected /offline.html key");
ok((sw.match(/caches\.match\("\/offline"\)/g) || []).length >= 3,
  "all stale() fallbacks match /offline");
const v = /const V = "pr-v(\d+)"/.exec(sw);
ok(!!v && Number(v[1]) >= 8, "cache version pr-v8+ (purges redirected pr-v7 entry)");
const nav = /NAV = "pr-nav-v(\d+)"/.exec(sw);
ok(!!nav && v && nav[1] === v[1], "NAV cache version moves with V");
// Contracts that must survive: navigation preload + no-cache revalidate
// (stale-loader freeze fix) and the stale-price banner.
ok(sw.includes('fetch(r, { cache: "no-cache" })'), "navigation no-cache revalidate intact");
ok(sw.includes("navigationPreload"), "navigation preload intact");
ok(sw.includes('role="alert"'), "offline stale-price banner intact");
if (fail) process.exit(1);
console.log("sw-offline OK");
