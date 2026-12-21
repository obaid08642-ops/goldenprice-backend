// check-editorial.mjs — AdSense «low-value content» regression guard
// (plan ADSENSE-LOWVALUE-PLAN-AR.md, items A1/A2/A3/A5): the computed
// analytical brief on /news/, the per-page analysis block in the asset
// template, the «كيف حُسب هذا الرقم؟» methodology line, and the editorial
// pieces inside forecast/currencies/crypto, the second batch inside
// compare/my-gold/coins/costs/partners, the third inside
// developers/widget/status/cities/tail-list, and the fourth inside the
// rates/calculators/compare/markets views and the single-city page, and the fifth inside the
// single-comparison, disclaimer, cookies, contact and data-deletion pages, the sixth inside the
// country home, tail-asset and terms pages, and the seventh inside the
// price-alert and privacy surfaces, must not silently disappear in a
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
  // Editorial batch 3 (developers/widget/status/cities index/tail list).
  ["web/src/pages/[lang]/developers.astro",
    ["devParas", "devHead", "قاعدة بيانات رادار الأسعار", "methodology/"],
    []],
  ["web/src/pages/[lang]/widget.astro",
    ["widParas", "widHead", "قاعدة بيانات رادار الأسعار", "methodology/"],
    []],
  ["web/src/pages/[lang]/status.astro",
    ["stParas", "stHead", "قاعدة بيانات رادار الأسعار", "methodology/"],
    []],
  ["web/src/pages/[lang]/[country]/cities/index.astro",
    ["ciParas", "ciHead", "قاعدة بيانات رادار الأسعار", "methodology/"],
    []],
  ["web/src/pages/[lang]/p/index.astro",
    ["pParas", "pHead", "قاعدة بيانات رادار الأسعار", "methodology/"],
    []],
  // Editorial batch 4 (rates/calculators/compare/markets views + city page).
  ["web/src/components/AssetPage.astro",
    ["ratesParas", "calcParas", "cmpViewParas", "mktParas", "ed4Paras", "قاعدة بيانات رادار الأسعار"],
    []],
  ["web/src/pages/[lang]/[country]/cities/[city].astro",
    ["cityParas", "cityHead", "قاعدة بيانات رادار الأسعار", "methodology/"],
    []],
  // Editorial batch 5 (single comparison/disclaimer/cookies/contact/deletion).
  ["web/src/pages/[lang]/compare/[cmp].astro",
    ["cmpOneParas", "cmpOneHead", "قاعدة بيانات رادار الأسعار", "methodology/"],
    []],
  ["web/src/pages/[lang]/[legal].astro",
    ["discParas", "cookParas", "contactParas", "termsParas", "ed5Paras", "قاعدة بيانات رادار الأسعار", "methodology/"],
    []],
  ["web/src/pages/[lang]/data-deletion.astro",
    ["delParas", "delHead", "قاعدة بيانات رادار الأسعار", "methodology/"],
    []],
  // Editorial batch 6 (country home/tail asset/terms — pieces 28-30 of 30).
  ["web/src/components/AssetPage.astro",
    ["homeParas", "tailParas", "ed6Paras", "قاعدة بيانات رادار الأسعار"],
    []],
  // Editorial batch 7 (price alert/privacy — pieces 31-32 beyond the 30).
  ["web/src/components/AssetPage.astro",
    ["alertParas", "alertHead", "editorial7", "قاعدة بيانات رادار الأسعار"],
    []],
  ["web/src/pages/[lang]/[legal].astro",
    ["privParas", "privHead", "قاعدة بيانات رادار الأسعار", "methodology/"],
    []],
  // Tools/API surfaced in primary navigation (plan A4).
  ["web/src/layouts/Base.astro",
    ["news/", "developers/", "my-gold/"],
    []],
  // Boot-payload guard (PageSpeed 2026-12-20): the 215-row country
  // switcher JSON must not re-ship derivable fields per page — no flag
  // emoji field (derived from the ISO code in hydrate) and no full name
  // duplicating the short name ("" marker, restored for search text).
  // Rides this source-level presence gate; there is no speed-specific
  // source gate, and the dist gates cannot see a per-page JSON field.
  ["web/src/layouts/Base.astro",
    ["o.full === o.name ? \"\" : o.full", "127397 + c.charCodeAt(0)", "r[2] || r[1]"],
    ["flagOf(o.code)"]],
  // Offline honesty guard (2026-12-21): a cached navigation served
  // offline must carry the stale banner — never bare stale prices.
  ["web/public/sw.js",
    ["prices may be outdated", "caches.match(r).then(stale)"],
    ["Prices are never cached here"]],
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
console.log("check-editorial: OK (brief, per-page analysis, how-calculated line and all seven editorial batches present; no news empty state)");
