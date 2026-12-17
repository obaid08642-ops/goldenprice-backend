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
  // 0330: a malformed F7f row (no lang/text) used to project into an
  // "undefined" language bucket / null phrase instead of failing.
  if (typeof p.lang !== "string" || !p.lang || typeof p.text !== "string" || !p.text.trim()) {
    console.error(`gen-forecast-phrases: F7f phrase with missing lang/text: ${JSON.stringify(p).slice(0, 120)}`);
    process.exit(1);
  }
  (byLang[p.lang] ??= []).push(p.text);
}
for (const lang of Object.keys(byLang)) byLang[lang] = [...new Set(byLang[lang])].sort();
const n = Object.values(byLang).reduce((a, b) => a + b.length, 0);
// 0330: an emptied/mis-shaped gold record (no phrases, or none tagged
// F7f) used to overwrite forecast-phrases.json with {} and exit 0 —
// the forecast page silently lost every phrase. Refuse the empty
// projection and keep the stored table.
if (!n) {
  console.error("gen-forecast-phrases: 0 F7f phrases in records/gold.json — refusing to overwrite forecast-phrases.json with {}");
  process.exit(1);
}
fs.writeFileSync("src/data/kw2/forecast-phrases.json", JSON.stringify(byLang, null, 1) + "\n");
console.log(`forecast-phrases.json: ${n} phrases across ${Object.keys(byLang).length} languages`);
