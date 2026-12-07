// Generate src/data/kw2/forecast-phrases.json from the gold keyword record.
//
// The forecast page (/{lang}/forecast/gold/) is the one surface that answers
// F7f (forecast / prediction / price-target) phrases. The phrases themselves
// are record data (src/data/kw2/records/gold.json, intent F7f) — this script
// projects them into the small runtime table the page imports, grouped by
// language. The page still filters every phrase through the asset-scoped
// isDenied(lang, phrase, "gold") at render time, so the denylist remains the
// single authority: if a phrase is ever denied even for gold, it drops off
// the page without a data change here.
//
// Usage: node scripts/gen-forecast-phrases.mjs   (run from web/)
import fs from "node:fs";

const rec = JSON.parse(fs.readFileSync("src/data/kw2/records/gold.json", "utf8"));
const byLang = {};
for (const p of rec.phrases ?? []) {
  if (!String(p.intent ?? "").includes("F7f")) continue;
  (byLang[p.lang] ??= []).push(p.text);
}
for (const lang of Object.keys(byLang)) byLang[lang] = [...new Set(byLang[lang])].sort();
fs.writeFileSync("src/data/kw2/forecast-phrases.json", JSON.stringify(byLang, null, 1) + "\n");
const n = Object.values(byLang).reduce((a, b) => a + b.length, 0);
console.log(`forecast-phrases.json: ${n} phrases across ${Object.keys(byLang).length} languages`);
