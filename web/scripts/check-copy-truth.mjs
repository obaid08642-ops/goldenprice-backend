// Copy-truth gate: catalogue/language/currency counts in shipped copy must
// match the measured product (157 asset slugs; 97 languages = 50 main
// dicts + 47 world-only; 166 currencies = the live /api/rates feed keys,
// USD included — 149 country currencies from countries.ts plus 17
// feed-only codes such as CLF/CNH/XDR; verified 2026-12-10; 198 local-
// retail countries = web/src/data/retail/[A-Z][A-Z].json count, the
// folder's 199th entry being the _sources directory — the stale 188/199
// retail figures survived in comparisons.ts until 2026-12-10). The old figures (164 assets / 51 languages, incl. Arabic
// forms) survived in the share card, comparison pages and partners page
// long after the catalogue was deduplicated and the world host shipped;
// this gate fails the build if they reappear in shipped copy.
// Scope: the share-card renderer (../card.js) and everything under
// web/src (pages, data/editorial modules, dicts). Historical docs under
// docs/ are deliberately out of scope — they record what was true then.
// Usage (from web/): node scripts/check-copy-truth.mjs [repoRoot]
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(process.argv[2] || "..");
const STALE = [
  /\b164[-\s]assets?\b/i,
  /164\s*أصل/,
  /١٦٤\s*أصل/,
  /\b51[-\s]languages?\b/i,
  /\bfifty[-\s]one\s+languages?\b/i,
  /51\s*لغة/,
  /٥١\s*لغة/,
  // Wrong currency counts for our own catalogue (166 is the measured
  // figure; competitor figures such as GoldAPI.io's "72 currencies" are
  // deliberately not matched).
  /\b(149|164|165|167|184|188|199|215)[-\s]currencies\b/i,
  /(149|164|165|167|184|188|199|215)\s*عملة/,
  /(١٤٩|١٦٤|١٦٥|١٦٧|١٨٤|١٨٨|١٩٩|٢١٥)\s*عملة/,
  // Wrong local-retail country counts for our own dataset (198 measured;
  // a competitor genuinely covering 188/199 countries must be reworded,
  // e.g. spelled out, rather than weakening this guard).
  /\b(188|199)[-\s]countries\b/i,
  /(188|199)\s*دولة/,
  /(١٨٨|١٩٩)\s*دولة/,
  /retail data for (188|199)\b/i,
  /بيانات تجزئة لـ(188|199)\b/,
];
const TEXT_EXT = new Set([".astro", ".ts", ".js", ".mjs", ".json", ".md", ".txt", ".html"]);

function walk(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else if (TEXT_EXT.has(path.extname(e.name))) out.push(p);
  }
  return out;
}

const files = [path.join(ROOT, "card.js"), ...walk(path.join(ROOT, "web", "src"))];
const failures = [];
let scanned = 0;
for (const file of files) {
  if (!fs.existsSync(file)) {
    failures.push(`${path.relative(ROOT, file)}: expected shipped-copy file is missing — gate not exercised`);
    continue;
  }
  scanned++;
  const lines = fs.readFileSync(file, "utf8").split("\n");
  lines.forEach((line, i) => {
    for (const re of STALE) {
      if (re.test(line)) {
        failures.push(`${path.relative(ROOT, file)}:${i + 1}: stale catalogue figure — ${line.trim().slice(0, 160)}`);
        break;
      }
    }
  });
}

// Conditional-copy guards (live defects 2026-12-10): the costs title/lead
// templates promise fuel + electricity + Big Mac, so they may only be used
// behind the fullCosts section-presence guard, and the asset meta template
// "desc" promises gram/ounce/kilo, so it may only be used for precious
// metals (other assets compose their description from a1For, which names
// the asset's real unit). An unguarded use on any line fails the build.
const GUARDED = [
  { file: path.join(ROOT, "web", "src", "pages", "[lang]", "[country]", "costs.astro"),
    rules: [
      { re: /t\(lang, "costs_(title|desc)"/, guard: /fullCosts/, why: "costs_title/costs_desc used without the fullCosts section-presence guard" },
    ] },
  { file: path.join(ROOT, "web", "src", "components", "AssetPage.astro"),
    rules: [
      { re: /t\(lang, "desc",/, guard: /kind === "precious"/, why: 'asset meta "desc" (gram/ounce/kilo) used without the precious-only guard' },
    ] },
];
for (const { file, rules } of GUARDED) {
  if (!fs.existsSync(file)) { failures.push(`${path.relative(ROOT, file)}: guarded-copy file is missing — gate not exercised`); continue; }
  fs.readFileSync(file, "utf8").split("\n").forEach((line, i) => {
    for (const { re, guard, why } of rules)
      if (re.test(line) && !guard.test(line)) failures.push(`${path.relative(ROOT, file)}:${i + 1}: ${why} — ${line.trim().slice(0, 160)}`);
  });
}

console.log(`check-copy-truth: ${scanned} shipped-copy files scanned`);
if (!scanned) { console.log("check-copy-truth: nothing scanned — gate not exercised"); process.exit(1); }
if (failures.length) {
  console.log("FAIL\n" + failures.slice(0, 40).join("\n") + (failures.length > 40 ? `\n… and ${failures.length - 40} more` : ""));
  process.exit(1);
}
console.log("OK");
