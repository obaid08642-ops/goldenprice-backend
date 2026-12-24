// Web-test wiring guard: the 38 source-level tests in web/scripts/*.test.mjs
// (CLS reserve, headers/cache, robots, sitemap, manifest, ...) were run by
// NO gate — root `npm test` globbed tests/, clients/ and gateway/ only,
// web/package.json has no test script, and no workflow runs them. The
// cls-geo-contain partner-reserve pin therefore went stale undetected
// when PartnerCard.astro moved from min-height to exact height+overflow:
// the test failed on main while every gate stayed green. This guard pins
// the wiring (root test script must include the web glob) and the exact-
// reserve pin, so a future unwiring or pin drift fails loudly.
// Run: node tests/web-tests-wired.test.mjs [repo-root]
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = process.argv[2] || join(dirname(fileURLToPath(import.meta.url)), "..");
let fail = 0;
const ok = (cond, msg) => { if (!cond) { console.error(`FAIL ${msg}`); fail++; } };

const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
ok((pkg.scripts?.test || "").includes("web/scripts/*.test.mjs"),
   "root npm test must include web/scripts/*.test.mjs (web tests unwired)");

const cls = readFileSync(join(root, "web/scripts/cls-geo-contain.test.mjs"), "utf8");
ok(cls.includes('{ height: 140px; overflow: hidden; }'),
   "cls-geo-contain must pin the primary exact reserve");
ok(cls.includes('{ height: 88px; overflow: hidden; }'),
   "cls-geo-contain must pin the secondary exact reserve");
ok(!cls.includes("min-height: 140px") && !cls.includes("min-height: 88px"),
   "cls-geo-contain still pins the retired min-height reserve");

if (fail) { console.error(`web-tests-wired: ${fail} failure(s)`); process.exit(1); }
console.log("web-tests-wired OK");
