// Number-one plan phases 1-2 contract (2026-12-24).
// Arabic gold pockets (SA/EG) carry one quotable capsule + a dated
// why-it-moved block computed from page data only, with no claimed news
// cause; the named Local-Gap and Bar-Premium Series lives on the
// methodology page (ar/en) with one CSV download for all countries.
// Pins: pocket gating (ar + GOLD + SA/EG), capsule figures (karats,
// observed board + gap, dealer buy/sell, source line), why block honesty
// (no attributed cause), series section + citation line + CSV link,
// CSV endpoint columns/basis/confidence, llms series line, and no
// open-data licence claim anywhere in the new copy.
// Run: node web/scripts/num1-phase12.test.mjs [webRoot]
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = process.argv[2] || join(here, "..");
const read = (p) => readFileSync(join(root, p), "utf8");
const asset = read("src/components/AssetPage.astro");
const legal = read("src/pages/[lang]/[legal].astro");
const csv = read("src/pages/data/local-gap.csv.ts");
const llms = read("src/pages/llms.txt.ts");
const retail = read("src/data/retail.ts");
const gp = read("src/data/gold-premium.ts");

let fails = 0;
const check = (name, ok) => {
  console.log(`${ok ? "OK  " : "FAIL"} ${name}`);
  if (!ok) fails++;
};

for (const pin of [
  'country.code === "SA" || country.code === "EG"',
  'id="pocket-capsule"', 'id="why-moved"', 'id="direct-answer"',
  "كبسولة قابلة للاقتباس", "لماذا تحرك سعر الذهب",
  "لا ننسب الحركة إلى سبب خبري",
  "فجوة السوق المحلية الموثقة",
  "الشراء من التاجر نحو", "البيع للتاجر نحو",
  "/ar/methodology/#local-gap-series",
  "المصدر: قاعدة بيانات رادار الأسعار",
])
  check(`asset pins ${pin}`, asset.includes(pin));
check("pocket gated ar+GOLD+asset view",
  asset.includes('view === "asset" && arLang && a.sym === "GOLD"'));
check("no derived previous close (changePct semantics undocumented)",
  !asset.includes("prevClose") && !asset.includes("إغلاق سابق"));
check("pocket sell uses researched used discount, labelled",
  asset.includes("usedGoldDiscountPct?.typical") && asset.includes("خصم ذهب مستعمل موثق"));

for (const pin of [
  'id="local-gap-series"',
  "سلسلة رادار الأسعار لفجوة السعر المحلي وعلاوات السبائك",
  "Radar Price Local-Gap and Bar-Premium Series",
  "/data/local-gap.csv",
  "سطر استشهاد مقترح", "Suggested citation",
  "research-note",
  "/ar/sa/gold/", "/ar/eg/gold/",
])
  check(`legal pins ${pin}`, legal.includes(pin));
check("series section methodology ar/en only",
  legal.includes('legal === "methodology" && (lang === "en" || lang === "ar")'));
check("no open-data licence granted in series copy",
  legal.includes("لا ترخيص بيانات مفتوحة ممنوح") &&
  legal.includes("No open-data licence is granted") &&
  !legal.includes("CC BY"));

for (const pin of [
  '"country", "verified_at", "confidence", "basis", "size_g"',
  '"bar_premium_pct"', '"board_gram_24k"', '"source_count", "version"',
  '"research-note"', '"researched"',
  "RETAIL_ALL", "GOLD_PREMIUM_ALL",
  "text/csv; charset=utf-8",
])
  check(`csv pins ${pin}`, csv.includes(pin));
check("retail exports RETAIL_ALL", retail.includes("export const RETAIL_ALL"));
check("gold-premium exports GOLD_PREMIUM_ALL", gp.includes("export const GOLD_PREMIUM_ALL"));
check("llms names the series + CSV",
  llms.includes("Local-Gap and Bar-Premium") || llms.includes("local-gap.csv"));

if (fails) { console.log(`num1-phase12: ${fails} FAIL`); process.exit(1); }
console.log("num1-phase12: OK");
