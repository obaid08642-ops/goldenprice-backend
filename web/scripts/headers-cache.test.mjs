// Headers/cache contract guard (audit 2026-12-23, live sample both
// domains). Pins the _headers cache lifetimes that live measurement
// proved, so a dropped rule cannot silently return a crawler-facing
// generated file to max-age=0:
//   - every generated crawler/tool file has an explicit Cache-Control
//     rule (sitemaps, llms, ai, ads, security root + well-known,
//     sitemap-langs, openapi, verification keys, robots, manifest);
//   - /security.txt (200 rewrite to /.well-known/security.txt) carries
//     the same lifetime as its target — _headers matches the request
//     path, and live it shipped max-age=0, must-revalidate;
//   - HTML keeps s-maxage=900 + stale-if-error and NO
//     stale-while-revalidate (browser stale-HTML overlay root cause);
//   - /_astro/* stays immutable 1y, /sw.js stays no-cache.
// Run: node web/scripts/headers-cache.test.mjs [path-to-_headers]
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const file = process.argv[2] || join(here, "..", "public", "_headers");
const text = readFileSync(file, "utf8");

// Parse _headers into path -> {header: value} (comments/blank skipped).
const rules = new Map();
let current = null;
for (const line of text.split(/\r?\n/)) {
  if (!line.trim() || line.trimStart().startsWith("#")) continue;
  if (!/^\s/.test(line)) {
    current = line.trim();
    if (!rules.has(current)) rules.set(current, {});
  } else if (current) {
    const m = line.trim().match(/^([^:]+):\s*(.*)$/);
    if (m) rules.get(current)[m[1].trim().toLowerCase()] = m[2].trim();
  }
}

let fails = 0;
const check = (name, ok) => {
  console.log(`${ok ? "OK  " : "FAIL"} ${name}`);
  if (!ok) fails++;
};
const cc = (p) => rules.get(p)?.["cache-control"] || "";

const crawlerFiles = [
  "/robots.txt", "/sitemap.xml", "/sitemap-1.xml", "/sitemap-2.xml",
  "/sitemap-3.xml", "/sitemap-4.xml", "/llms.txt", "/llms-full.txt",
  "/ai.txt", "/.well-known/ai.txt", "/ads.txt", "/security.txt",
  "/.well-known/security.txt", "/sitemap-langs.json", "/openapi.json",
  "/manifest.webmanifest",
  "/cc72db7c745869304ac458adaa9a9b24.txt", "/3619259.txt",
];
for (const p of crawlerFiles)
  check(`${p} has explicit public Cache-Control`, /^public, max-age=\d+/.test(cc(p)));

check(
  "/security.txt lifetime equals /.well-known/security.txt",
  cc("/security.txt") !== "" && cc("/security.txt") === cc("/.well-known/security.txt"),
);

for (const p of ["/*.html", "/*/", "/"]) {
  check(`${p} HTML s-maxage=900 + stale-if-error`, cc(p).includes("s-maxage=900") && cc(p).includes("stale-if-error=86400"));
  check(`${p} HTML has NO stale-while-revalidate`, !cc(p).includes("stale-while-revalidate"));
  check(`${p} HTML browser max-age=0`, cc(p).includes("max-age=0"));
}
// /offline is extensionless, so /*.html and /*/ never matched it and
// it shipped max-age=0, must-revalidate with no CORP (live both
// domains 2026-12-23). It must carry the HTML contract verbatim.
check(
  "/offline Cache-Control equals /*.html HTML contract",
  cc("/offline") !== "" && cc("/offline") === cc("/*.html"),
);
check(
  "/offline Cross-Origin-Resource-Policy same-site",
  rules.get("/offline")?.["cross-origin-resource-policy"] === "same-site",
);
check("/_astro/* immutable 1y", cc("/_astro/*") === "public, max-age=31536000, immutable");
check("/sw.js no-cache", cc("/sw.js") === "no-cache");
check("/* detaches ACAO", "! access-control-allow-origin" in (rules.get("/*") || {}) ||
  text.includes("! Access-Control-Allow-Origin"));
check("/* HSTS two-year floor", /Strict-Transport-Security: max-age=(6[3-9]\d{6}|[7-9]\d{7,})/.test(text));

if (fails) {
  console.error(`headers-cache: ${fails} FAIL`);
  process.exit(1);
}
console.log("headers-cache: OK");
