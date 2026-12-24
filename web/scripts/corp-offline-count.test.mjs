// Publish-build guard contract (2026-12-24): check-seo counted 3 CORP
// same-site rules in _headers; offline-headers (#790) added the
// extensionless /offline HTML rule as the fourth, so every Cloudflare
// publish build failed in post-build check-seo (world 0f6a4086 log:
// "FAIL _headers CORP same-site must stay HTML-scoped (3 rules)").
// The guard must expect 4 and pin the /offline block itself.
// Supersedes #814 (conflicted after #812 merged): the count pin is
// strengthened to the exact selector set, because count=4 alone
// passes if a CORP rule moves from an HTML selector onto /*.
// Run: node web/scripts/corp-offline-count.test.mjs [check-seo-path] [_headers-path]
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const here = dirname(fileURLToPath(import.meta.url));
const guard = readFileSync(process.argv[2] || join(here, "check-seo.mjs"), "utf8");
const hdrs = readFileSync(process.argv[3] || join(here, "..", "public", "_headers"), "utf8");
let fails = 0;
const check = (name, ok) => { console.log(`${ok ? "OK  " : "FAIL"} ${name}`); if (!ok) fails++; };
check("_headers carries exactly 4 CORP same-site rules",
  (hdrs.match(/Cross-Origin-Resource-Policy: same-site/g) || []).length === 4);
check("_headers /offline block carries CORP + HTML cache contract",
  /^\/offline\n  Cross-Origin-Resource-Policy: same-site\n  Cache-Control: public, max-age=0, s-maxage=900, stale-if-error=86400$/m.test(hdrs));
const corpSelectors = (h) => {
  const out = []; let selector = null;
  for (const line of h.split("\n")) {
    if (!line.trim() || line.trimStart().startsWith("#")) continue;
    if (!/^\s/.test(line)) selector = line.trim();
    else if (/^\s+Cross-Origin-Resource-Policy:\s*same-site\s*$/.test(line) && selector) out.push(selector);
  }
  return out;
};
check("_headers CORP selectors are exactly the HTML set",
  JSON.stringify(corpSelectors(hdrs)) === JSON.stringify(["/*.html", "/*/", "/", "/offline"]));
check("negative: CORP moved from / to /* (count still 4) is caught",
  JSON.stringify(corpSelectors(hdrs.replace("/\n  Cross-Origin-Resource-Policy: same-site", "/*\n  Cross-Origin-Resource-Policy: same-site")))
    !== JSON.stringify(["/*.html", "/*/", "/", "/offline"]));
check("check-seo pins the exact CORP selector set", guard.includes('const expected = ["/*.html", "/*/", "/", "/offline"]'));
check("check-seo pins the /offline block", guard.includes("_headers /offline HTML contract"));
check("no stale 3-rule expectation remains", !guard.includes("length !== 3"));
console.log(fails ? `corp-offline-count FAIL (${fails})` : "corp-offline-count OK");
process.exit(fails ? 1 : 0);
