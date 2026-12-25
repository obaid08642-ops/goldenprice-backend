// Copy-truth gate: catalogue/language/currency counts in shipped copy must
// match the measured product (323 price records = 157 asset slugs + 166
// currencies; 215 countries; 97 languages = 49 on radarprice.org + 48
// more on world.radarprice.org; 166 currencies = the live /api/rates feed keys,
// USD included — 149 country currencies from countries.ts plus 17
// feed-only codes such as CLF/CNH/XDR; verified 2026-12-10; 201 local-
// retail countries = web/src/data/retail/[A-Z][A-Z].json count
// (re-measured 2026-12-22, claims lane: the folder holds 201 country
// files plus the _sources directory, and 215 - 201 = 14 catalogue
// countries have no retail file; the stale 188/198/199 retail figures
// survived in comparisons.ts/dicts until 2026-12-10/2026-12-22). The old figures (164 assets / 51 languages, incl. Arabic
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
  /\b52[-\s]languages?\b/i,
  /52\s*لغة/,
  /\b219[-\s]countries\b/i,
  /219\s*دولة/,
  /\b200\+\s*countries\b/i,
  /\bfifty[-\s]one\s+languages?\b/i,
  /51\s*لغة/,
  /٥١\s*لغة/,
  // Wrong currency counts for our own catalogue (166 is the measured
  // figure; competitor figures such as GoldAPI.io's "72 currencies" are
  // deliberately not matched).
  /\b(149|164|165|167|184|188|199|215)[-\s]currencies\b/i,
  /(149|164|165|167|184|188|199|215)\s*عملة/,
  /(١٤٩|١٦٤|١٦٥|١٦٧|١٨٤|١٨٨|١٩٩|٢١٥)\s*عملة/,
  // Wrong local-retail country counts for our own dataset (201 measured
  // 2026-12-22; a competitor genuinely covering 188/198/199 countries
  // must be reworded, e.g. spelled out, rather than weakening this guard).
  /\b(188|198|199)[-\s]countries\b/i,
  /(188|198|199)\s*دولة/,
  /(١٨٨|١٩٨|١٩٩)\s*دولة/,
  /retail data for (188|198|199)\b/i,
  /بيانات تجزئة لـ(188|198|199)\b/,
  // Stale update-interval claims (owner copy plan 2026-12-10): fast pages
  // CHECK for the latest price every 20 seconds (live.ts POLL_MS:
  // precious/energy/crypto-alt 20s, indices 30s),
  // BTC/ETH update every 15 seconds, slow series claim no interval and
  // say they may be delayed at times. The old few-minutes/hourly/15-min/
  // 60-second phrasings are false in both directions and must not return.
  // Sole allowlist: web/src/data/status.ts (that page really polls 60s).
  /every few (minutes|hours|months)\b/i,
  /updated hourly\b/i,
  /\bevery hour\b/i,
  /every 15 minutes\b/i,
  /every 60 seconds\b/i,
  /updated every minute\b/i,
  /كل بضع دقائق/,
  /كل بضعة أشهر/,
  /تُحدَّث كل ساعة/,
  /كل 15 دقيقة/,
  /كل 60 ثانية/,
  /تُحدّث كل دقيقة/,
  // Unkeepable API freshness promises: gold alone is fetched about every
  // 210s, so no plan may advertise a maximum data age (15/30/60s).
  /max(imum)? data age (of|:)?\s*\d/i,
  /freshnessSec\}s/,
  /t\(lang, "dv_maxage"\)/,
  // Stale own-app availability (audit 2026-12-24): the Android app is
  // live on Google Play (com.radarprice.app) and iPhone uses the PWA;
  // comparison copy still claimed no native store app existed. Exact
  // own-claim phrases only — a competitor row may truthfully say
  // "No native app published" and must not trip this guard.
  /native store apps in preparation/i,
  /no native (app-)?store apps yet/i,
  /تطبيقات المتاجر الأصلية قيد الإعداد/,
  /لا تطبيقات متاجر أصلية بعد/,
  // Wrong record totals for the 323 = 157 + 166 breakdown.
  /\b(322|324)[-\s](price[-\s])?records?\b/i,
  /(322|324)\s*سجل/,
];
const INTERVAL_ALLOWLIST = new Set([path.join("web", "src", "data", "status.ts")]);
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

const files = [path.join(ROOT, "card.js"), path.join(ROOT, "data-sources.js"), path.join(ROOT, "plans.js"), ...walk(path.join(ROOT, "web", "src"))];
const failures = [];
let scanned = 0;
for (const file of files) {
  if (!fs.existsSync(file)) {
    failures.push(`${path.relative(ROOT, file)}: expected shipped-copy file is missing — gate not exercised`);
    continue;
  }
  scanned++;
  const lines = fs.readFileSync(file, "utf8").split("\n");
  const rel = path.relative(ROOT, file);
  lines.forEach((line, i) => {
    if (INTERVAL_ALLOWLIST.has(rel) && /every minute/.test(line)) return;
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
// behind the fullCosts section-presence guard. The asset meta template
// "desc" promised gram/ounce/kilo and, appended after a1_fast, pushed the
// delayed/indicative warning past Base's 160-char meta cap (pages
// close-out 2026-12-22): precious meta is now the plain a1 answer, and
// any return of the desc append on that line fails the build.
const GUARDED = [
  { file: path.join(ROOT, "web", "src", "pages", "[lang]", "[country]", "costs.astro"),
    rules: [
      { re: /t\(lang, "costs_(title|desc)"/, guard: /fullCosts/, why: "costs_title/costs_desc used without the fullCosts section-presence guard" },
    ] },
  { file: path.join(ROOT, "web", "src", "components", "AssetPage.astro"),
    rules: [
      { re: /let description =.*a\.kind === "precious"/, guard: /t\(lang, "a1",/, why: 'precious meta must be the plain a1 answer (desc append truncates the delay warning at the 160-char cap)' },
    ] },
];
for (const { file, rules } of GUARDED) {
  if (!fs.existsSync(file)) { failures.push(`${path.relative(ROOT, file)}: guarded-copy file is missing — gate not exercised`); continue; }
  // 0330: a guarded file whose call sites were renamed away matched
  // zero rule lines and passed vacuously — the conditional-copy gate
  // was silently unexercised. Census each rule's matches.
  const matched = rules.map(() => 0);
  fs.readFileSync(file, "utf8").split("\n").forEach((line, i) => {
    rules.forEach(({ re, guard, why }, ri) => {
      if (!re.test(line)) return;
      matched[ri]++;
      if (!guard.test(line)) failures.push(`${path.relative(ROOT, file)}:${i + 1}: ${why} — ${line.trim().slice(0, 160)}`);
    });
  });
  rules.forEach(({ why }, ri) => {
    if (!matched[ri]) failures.push(`${path.relative(ROOT, file)}: guarded-copy rule matched 0 lines (${why}) — gate not exercised`);
  });
}

console.log(`check-copy-truth: ${scanned} shipped-copy files scanned`);
if (!scanned) { console.log("check-copy-truth: nothing scanned — gate not exercised"); process.exit(1); }
if (failures.length) {
  console.log("FAIL\n" + failures.slice(0, 40).join("\n") + (failures.length > 40 ? `\n… and ${failures.length - 40} more` : ""));
  process.exit(1);
}
// Required truth phrases (2026-12-10): every dict carries the 30-second
// check wording on fast surfaces, the 15-second BTC/ETH wording in the
// FAQ/developers answers, no interval on slow surfaces, and the full
// 323 = 157 + 166 / 215 / 97 = 49 + 48 breakdown with the world link.
const dictDirs = [path.join(ROOT, "web", "src", "i18n", "lang"), path.join(ROOT, "web", "src", "i18n", "lang-world")];
let dictCount = 0;
for (const dir of dictDirs) {
  if (!fs.existsSync(dir)) { failures.push(`${path.relative(ROOT, dir)}: dict dir missing — gate not exercised`); continue; }
  for (const name of fs.readdirSync(dir).filter((n) => n.endsWith(".json"))) {
    dictCount++;
    const rel = path.relative(ROOT, path.join(dir, name));
    let d;
    try { d = JSON.parse(fs.readFileSync(path.join(dir, name), "utf8")); }
    catch (e) { failures.push(`${rel}: dict does not parse`); continue; }
    const u = d.ui || {};
    for (const k of ["desc", "desc_idx", "mg_tag", "a1_fast", "a3", "dv_faq2_a"])
      if (!/(30|٣٠)/.test(u[k] || "")) failures.push(`${rel}: ui.${k} lacks the 30-second check wording`);
    for (const k of ["a3", "dv_faq2_a"])
      if (!/(15|١٥)/.test(u[k] || "")) failures.push(`${rel}: ui.${k} lacks the 15-second BTC/ETH wording`);
    for (const k of ["a1", "tail_desc", "rates_sub", "rt_faq3_a", "dv_ep_rates", "cs_faq4_a", "costs_note"])
      if (/(30|٣٠|15|١٥)/.test((u[k] || "").replace(/166/g, ""))) failures.push(`${rel}: ui.${k} is a slow surface but claims a seconds interval`);
    for (const [where, text] of [["ui.list_desc", u.list_desc], ["ui.dv_desc", u.dv_desc], ["legal.about[0]", (d.legal?.about || [])[0]]]) {
      for (const n of ["323", "157", "166", "215", "97", "49", "48", "world.radarprice.org"])
        if (!(text || "").includes(n)) failures.push(`${rel}: ${where} lacks "${n}" of the 323/215/97 breakdown`);
    }
    if (!/(30|٣٠)/.test((d.legal?.methodology || [])[5] || "")) failures.push(`${rel}: legal.methodology[5] lacks the 30-second check wording`);
    // Claims lane 2026-12-22: the local-retail dataset is 201 countries
    // (retail/[A-Z][A-Z].json count), distinct from 215-country coverage;
    // both retail-claim paragraphs must carry 201 in every language.
    for (const [where, text] of [["legal.about[3]", (d.legal?.about || [])[3]], ["legal.methodology[4]", (d.legal?.methodology || [])[4]]])
      if (!(text || "").includes("201")) failures.push(`${rel}: ${where} lacks the 201 local-retail country count`);
  }
}
if (dictCount !== 97) failures.push(`expected 97 dicts, found ${dictCount}`);
for (const rel of ["web/src/pages/llms.txt.ts", "web/src/pages/llms-full.txt.ts"]) {
  const file = path.join(ROOT, rel);
  if (!fs.existsSync(file)) { failures.push(`${rel}: missing — gate not exercised`); continue; }
  const text = fs.readFileSync(file, "utf8");
  // Counts may be derived from the catalogue (total/ASSETS.length/
  // ALL_LANGS.length/mainLangs/worldLangs) instead of literals — derived
  // is stricter than hardcoded, so accept either form per figure. But a
  // bare identifier proves nothing: the derived form only counts when
  // the definition itself is the catalogue derivation (audit-fix
  // 2026-12-17 — previously `mainLangs` anywhere in the file passed).
  const derived = {
    "323": /\$\{total\}/.test(text) && /const total = ASSETS\.length \+ CUR/.test(text) && /const CUR = 166\b/.test(text),
    "97": /ALL_LANGS\.length/.test(text),
    "49": /\$\{mainLangs\}/.test(text) && /const mainLangs = ALL_LANGS\.filter\(\(l\) => l\.host === "main"\)\.length/.test(text),
    "48": /\$\{worldLangs\}/.test(text) && /const worldLangs = ALL_LANGS\.length - mainLangs/.test(text),
  };
  for (const n of ["323", "166", "97", "49", "48", "world.radarprice.org", "20 seconds", "15 seconds"])
    if (!text.includes(n) && !derived[n]) failures.push(`${rel}: lacks "${n}" of the description/update truth`);
}
// The static English developers page shadows [lang]/developers for en, so
// its plan copy is shipped copy too: the free-plan daily limit must be
// derived from PLANS (credits, not raw requests — plans.js), never a
// hardcoded figure. It shipped "200 requests per day" against a measured
// free daily cap of 1,050 credits (audit-fix 2026-12-17).
{
  const rel = "web/src/pages/en/developers.astro";
  const file = path.join(ROOT, rel);
  if (!fs.existsSync(file)) failures.push(`${rel}: missing — gate not exercised`);
  else {
    const text = fs.readFileSync(file, "utf8");
    if (/\b\d[\d,]* requests per day/.test(text)) failures.push(`${rel}: hardcoded requests-per-day plan claim — derive from PLANS.free.daily (credits)`);
    if (!text.includes("PLANS.free.daily")) failures.push(`${rel}: free-plan daily limit not derived from PLANS.free.daily — gate not exercised`);
  }
}
// The status page prints feed ages twice: a build-time snapshot (the
// no-JS/crawler copy) and the live client table. The client dashes a
// huge finite ageSec (epoch sent as an age) behind the 2000-01-01
// plausible-age bound; the snapshot accepted any finite age >= 0 and
// printed astronomical days ("20370370d") until 2026-12-21. Both paths
// must carry the bound — a snapshot mapping without it fails here.
{
  const rel = "web/src/pages/[lang]/status.astro";
  const file = path.join(ROOT, rel);
  if (!fs.existsSync(file)) failures.push(`${rel}: missing — gate not exercised`);
  else {
    const text = fs.readFileSync(file, "utf8");
    if (!/snapshot = j\.feeds\.map\([^\n]*Date\.UTC\(2000, 0, 1\)/.test(text))
      failures.push(`${rel}: build-time snapshot ageSec lacks the 2000-01-01 plausible-age bound the live table has — huge ages print astronomical days to no-JS readers`);
    if ((text.match(/Date\.UTC\(2000, 0, 1\)/g) || []).length < 2)
      failures.push(`${rel}: plausible-age bound present on fewer than both age paths (snapshot + live) — gate not exercised`);
  }
}
console.log(`check-copy-truth: ${dictCount} dicts phrase-checked`);
if (failures.length) {
  console.log("FAIL\n" + failures.slice(0, 40).join("\n") + (failures.length > 40 ? `\n… and ${failures.length - 40} more` : ""));
  process.exit(1);
}
console.log("OK");
