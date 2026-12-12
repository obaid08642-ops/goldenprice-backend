// check-editorial.mjs — AdSense «low-value content» regression guard
// (plan ADSENSE-LOWVALUE-PLAN-AR.md, items A1/A2/A3/A5): the computed
// analytical brief on /news/, the per-page analysis block in the asset
// template, the «كيف حُسب هذا الرقم؟» methodology line, and the editorial
// pieces inside forecast/currencies/crypto, and the second batch inside
// compare/my-gold/coins/costs/partners, must not silently disappear in a
// later template edit, and the news page must never render an empty-state
// ("unavailable") section again. Presence checks only — copy quality stays
// a human review matter. Usage: node scripts/check-editorial.mjs [repoRoot]
// (arg = fixture root for negative tests).
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = process.argv[2]
  ? path.resolve(process.argv[2])
  : path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");

const read = (rel) => {
  const p = path.join(ROOT, rel);
  if (!fs.existsSync(p)) throw new Error(`missing file: ${rel}`);
  return fs.readFileSync(p, "utf8");
};

const checks = [
  // [file, mustContain[], mustNotContain[]]
  ["web/src/pages/[lang]/news.astro",
    ["briefParas", "briefHead", "nw-headlines", "methodology/", "قاعدة بيانات رادار الأسعار"],
    ["nw_empty", "unavailable right now"]],
  ["web/src/components/AssetPage.astro",
    ["analysisParas", "howCalcText", "methodology/"],
    []],
  ["web/src/pages/[lang]/forecast/gold.astro",
    ["fcParas", "قاعدة بيانات رادار الأسعار"],
    []],
  ["web/src/pages/[lang]/currencies.astro",
    ["currParas", "قاعدة بيانات رادار الأسعار", "methodology/"],
    []],
  ["web/src/pages/[lang]/crypto.astro",
    ["cryptoParas", "قاعدة بيانات رادار الأسعار", "methodology/"],
    []],
  ["web/src/pages/[lang]/compare/index.astro",
    ["cmpParas", "cmpHead", "قاعدة بيانات رادار الأسعار", "methodology/"],
    []],
  ["web/src/pages/[lang]/my-gold.astro",
    ["mgParas", "mgHead", "قاعدة بيانات رادار الأسعار", "methodology/"],
    []],
  ["web/src/pages/[lang]/[country]/coins.astro",
    ["coinParas", "coinHead", "قاعدة بيانات رادار الأسعار", "methodology/"],
    []],
  ["web/src/pages/[lang]/[country]/costs.astro",
    ["costParas", "costHead", "قاعدة بيانات رادار الأسعار", "methodology/"],
    []],
  ["web/src/pages/[lang]/partners.astro",
    ["partnerParas", "partnerHead", "قاعدة بيانات رادار الأسعار", "methodology/"],
    []],
  // Tools/API surfaced in primary navigation (plan A4).
  ["web/src/layouts/Base.astro",
    ["news/", "developers/", "my-gold/"],
    []],
];

let failures = 0;
for (const [rel, must, mustNot] of checks) {
  let text;
  try { text = read(rel); } catch (e) { console.error(`FAIL ${e.message}`); failures++; continue; }
  for (const needle of must) {
    if (!text.includes(needle)) { console.error(`FAIL ${rel}: editorial marker missing: ${needle}`); failures++; }
  }
  for (const needle of mustNot) {
    if (text.includes(needle)) { console.error(`FAIL ${rel}: banned empty-state marker present: ${needle}`); failures++; }
  }
}
if (failures) { console.error(`check-editorial: ${failures} failure(s)`); process.exit(1); }
console.log("check-editorial: OK (brief, per-page analysis, how-calculated line and both editorial batches present; no news empty state)");
