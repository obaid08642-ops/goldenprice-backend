// Number-one plan phases 1-2 contract (2026-12-24), expanded slice 2.
// Arabic quotable pockets — gold SA/EG/AE/KW, silver SA/EG, USD/EGP —
// carry one quotable capsule + a dated why-it-moved block computed from
// page data / documented in-repo data only, with no claimed news cause;
// the named Local-Gap and Bar-Premium Series lives on the methodology
// page (ar/en) with one CSV download for all countries.
// Pins: pocket gating (ar + asset view + pocket sets), capsule figures
// (karats/purities, observed board + gap, dealer buy/sell where the
// retail confidence gate allows it, reference-mid FX + margin layer,
// source line), why block honesty (no attributed cause, no parallel
// rate claimed), the evidence each new pocket rests on (dated AE/KW
// boards, low-confidence AE/KW retail, medium SA/EG silver premiums,
// dated EG float disclosure), series section + citation line + CSV
// link, CSV endpoint columns/basis/confidence, llms series line, and no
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
const disclosures = read("src/data/disclosures.json");
const boardAE = read("src/data/gold-premium/AE.json");
const boardKW = read("src/data/gold-premium/KW.json");
const retailAE = read("src/data/retail/AE.json");
const retailKW = read("src/data/retail/KW.json");
const retailSA = read("src/data/retail/SA.json");
const retailEG = read("src/data/retail/EG.json");

let fails = 0;
const check = (name, ok) => {
  console.log(`${ok ? "OK  " : "FAIL"} ${name}`);
  if (!ok) fails++;
};

for (const pin of [
  'const GOLD_POCKETS = ["SA", "EG", "AE", "KW"]',
  'const SILVER_POCKETS = ["SA", "EG"]',
  'a.slug === "usd-egp" && country.code === "EG"',
  'id="pocket-capsule"', 'id="why-moved"', 'id="direct-answer"',
  "كبسولة قابلة للاقتباس", "لماذا تحرك سعر الذهب",
  "سعر الفضة في", "لماذا تحرك سعر الفضة",
  "سعر الدولار مقابل الجنيه المصري اليوم",
  "لماذا تحرك سعر الدولار مقابل الجنيه المصري اليوم؟",
  "لا ننسب الحركة إلى سبب خبري",
  "فجوة السوق المحلية الموثقة",
  "الشراء من التاجر نحو", "البيع للتاجر نحو",
  "الشراء من التاجر تقديرًا نحو",
  "لا خصم إعادة شراء موثقًا عندنا",
  "سعر مرجعي وسطي", "فلا نعرض سعر سوق موازية ولا ندّعيه",
  "2024-03-06",
  "/ar/methodology/#local-gap-series",
  "المصدر: قاعدة بيانات رادار الأسعار",
])
  check(`asset pins ${pin}`, asset.includes(pin));
check("pockets gated ar + asset view + pocket sets",
  asset.includes('if (view !== "asset" || !arLang) return null;') &&
  asset.includes('a.sym === "GOLD" && GOLD_POCKETS.includes(country.code)') &&
  asset.includes('a.sym === "SILVER" && SILVER_POCKETS.includes(country.code)'));
check("no derived previous close (changePct semantics undocumented)",
  !asset.includes("prevClose") && !asset.includes("إغلاق سابق"));
check("gold pocket sell uses researched used discount, labelled",
  asset.includes("usedGoldDiscountPct?.typical") && asset.includes("خصم ذهب مستعمل موثق"));
check("dealer figures behind the retail confidence gate (gold + silver)",
  asset.includes('retail?.confidence !== "low" ? retail?.gold.barPremiumPct') &&
  asset.includes('retail?.confidence !== "low" ? retail?.silver.barPremiumPct'));
// Evidence each slice-2 pocket rests on, pinned so a pocket cannot
// outlive its documented basis: dated AE/KW boards, low-confidence
// AE/KW retail (dealer figures must stay omitted there), medium SA/EG
// retail with dated 100 g / 1000 g silver premiums, EG float disclosure.
check("AE/KW gold boards dated 2026-12-08",
  boardAE.includes('"date": "2026-12-08"') && boardKW.includes('"date":"2026-12-08"'));
check("AE/KW retail low-confidence (no dealer figures claimed)",
  retailAE.includes('"confidence": "low"') && retailKW.includes('"confidence": "low"'));
check("SA/EG retail medium with silver 100g+1000g premiums",
  retailSA.includes('"confidence": "medium"') && retailEG.includes('"confidence": "medium"') &&
  retailSA.includes('"100g"') && retailSA.includes('"1000g"') &&
  retailEG.includes('"100g"') && retailEG.includes('"1000g"'));
check("EG float disclosure dated 2024-03-06 in-repo",
  disclosures.includes('"date": "2024-03-06"'));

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
