// AssetPage inLanguage contract (gap scan 2026-12-23).
// The country-asset/tail component declared
// inLanguage: `${bcpOf(lang)}-${country.code}` on its WebPage/Dataset
// nodes — zh-CN-EG / zh-TW-HK / zh-TW-TW stack two region subtags
// (invalid BCP 47, Intl throws), sr/no disagreed with <html lang>
// (sr-Latn-RS vs sr-RS, nb-NO vs no-NO) — and its FAQPage node
// declared no language at all. coins/costs/cities were fixed
// 2026-12-21; AssetPage was the remainder named in check-a11y's
// locale pin. It now declares pageLocale, the exact <html lang>
// Base.astro emits: raw code on tail, regionLocale on primary
// country pages, bcpOf on non-primary light pages.
// Run: node web/scripts/assetpage-inlanguage.test.mjs [path]
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const file = process.argv[2] || join(here, "..", "src", "components", "AssetPage.astro");
const src = readFileSync(file, "utf8");

let fails = 0;
const check = (name, ok) => {
  console.log(`${ok ? "OK  " : "FAIL"} ${name}`);
  if (!ok) fails++;
};

check("regionLocale imported", /import \{[^}]*\bregionLocale\b[^}]*\} from "\.\.\/data\/languages"/.test(src));
check("pageLocale mirrors Base htmlLang derivation",
  src.includes("const pageLocale = tail ? lang : primary ? regionLocale(lang, country.code) : bcpOf(lang);"));
check("no stacked-region inLanguage template left",
  !src.includes("inLanguage: tail ? bcpOf(lang) : `${bcpOf(lang)}-${country.code}`"));
for (const type of ["WebPage", "FAQPage", "Dataset"]) {
  const node = src.split("\n").find((l) => l.includes(`"@type": "${type}"`));
  check(`${type} node declares inLanguage: pageLocale`,
    !!node && node.includes("inLanguage: pageLocale"));
}
check("exactly the three JSON-LD nodes carry inLanguage",
  (src.match(/inLanguage: pageLocale/g) || []).length === 3);
// The locales pageLocale can emit for the affected languages are
// valid BCP 47; the old stacked forms are not.
for (const tag of ["zh-EG", "zh-Hant-HK", "zh-Hant-TW", "sr-Latn-RS", "nb-NO", "zh", "zh-tw"]) {
  let ok = true;
  try { Intl.getCanonicalLocales(tag); } catch { ok = false; }
  check(`emitted locale ${tag} is valid BCP 47`, ok);
}

if (fails) { console.log(`assetpage-inlanguage: ${fails} FAIL`); process.exit(1); }
console.log("assetpage-inlanguage: OK");
