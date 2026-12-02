// Wiring consistency checks the other checkers miss:
//  1. languages.ts codes == i18n/lang/*.json files (both directions)
//  2. every registered language is wired into at least one country (and vice versa)
//  3. every keywords/*.json is valid JSON and its (lang, country) is a real matrix combo;
//     every matrix combo has a keyword file
//  4. every i18n key used in templates (t(lang, "…") / kwOf(lang, "…")) exists in en.json
import fs from "node:fs";
import path from "node:path";

const root = path.dirname(new URL(import.meta.url).pathname) + "/..";
const read = (p) => fs.readFileSync(path.join(root, p), "utf8");
let bad = 0;
const fail = (m) => { bad++; console.log("FAIL:", m); };

// --- parse countries.ts / languages.ts ---
const countriesSrc = read("src/data/countries.ts");
const countries = [...countriesSrc.matchAll(/\{ code: "([A-Z]{2})",[^}]*?langs: \[([^\]]*)\]/g)]
  .map((m) => ({ code: m[1], langs: [...m[2].matchAll(/"([a-z-]+)"/g)].map((x) => x[1]) }));
if (countries.length < 200) fail(`countries.ts parse found only ${countries.length} countries`);
const langCodes = [...read("src/data/languages.ts").matchAll(/\{ code: "([a-z-]+)"/g)].map((m) => m[1]);

// --- 1. dict files == registered languages ---
const dictFiles = fs.readdirSync(path.join(root, "src/i18n/lang")).filter((f) => f.endsWith(".json")).map((f) => f.slice(0, -5));
for (const c of langCodes) if (!dictFiles.includes(c)) fail(`language ${c} registered in languages.ts but src/i18n/lang/${c}.json is missing`);
for (const f of dictFiles) if (!langCodes.includes(f)) fail(`dictionary ${f}.json exists but ${f} is not registered in languages.ts`);

// --- 2. wiring both directions ---
const wired = new Set(countries.flatMap((c) => c.langs));
for (const c of langCodes) if (c !== "en" && !wired.has(c)) fail(`language ${c} is registered but no country lists it in langs`);
for (const l of wired) if (!langCodes.includes(l)) fail(`a country lists language ${l} which is not registered in languages.ts`);

// --- 3. keyword files ---
const combos = new Set();
for (const c of countries) for (const l of [...c.langs, "en"]) combos.add(`${l}-${c.code.toLowerCase()}`);
const kwDir = path.join(root, "src/data/keywords");
const kwFiles = fs.readdirSync(kwDir).filter((f) => f.endsWith(".json")).map((f) => f.slice(0, -5));
// Since the Round-2 keyword rebuild, a combo's data is stored as one or more
// CHUNK files ("<lang>-<cc>.json", "<lang>-<cc>.x1.json", "<lang>-<cc>.x2.json", …)
// that web/src/data/keywords.ts merges at load. The combo a file belongs to is
// its name with any ".xN" chunk suffix stripped.
const comboOf = (f) => f.replace(/\.x\d+$/, "");
for (const f of kwFiles) {
  if (!combos.has(comboOf(f))) fail(`keywords/${f}.json is not a language-country combo in the matrix`);
  try {
    const d = JSON.parse(fs.readFileSync(path.join(kwDir, f + ".json"), "utf8"));
    if (!d || typeof d !== "object" || !Object.keys(d).length) fail(`keywords/${f}.json is empty or not an object`);
  } catch (e) { fail(`keywords/${f}.json is not valid JSON: ${e.message}`); }
}
const coveredCombos = new Set(kwFiles.map(comboOf));
for (const c of combos) if (!coveredCombos.has(c)) fail(`matrix combo ${c} has no keyword file`);

// --- 4. template keys exist in en.json ---
const en = JSON.parse(read("src/i18n/lang/en.json"));
const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]);
const usedUi = new Set(), usedKw = new Set(), prefixes = new Set();
for (const f of walk(path.join(root, "src")).filter((f) => /\.(astro|ts)$/.test(f))) {
  const s = fs.readFileSync(f, "utf8");
  for (const m of s.matchAll(/\bt\(lang, "([a-z0-9_]+)"(\s*\+)?/g)) (m[2] ? prefixes : usedUi).add(m[1]);
  for (const m of s.matchAll(/\bkwOf\(lang, "([a-z0-9_]+)"/g)) usedKw.add(m[1]);
}
for (const k of usedUi) if (!(k in en.ui)) fail(`template uses ui key "${k}" which is missing from en.json (renders as the raw key)`);
for (const p of prefixes) if (!Object.keys(en.ui).some((k) => k.startsWith(p))) fail(`template builds ui keys with prefix "${p}" but en.json has no such key family`);
for (const k of usedKw) if (!(k in en.kw)) fail(`template uses kw key "${k}" which is missing from en.json`);

console.log(bad ? `check-wiring: ${bad} problem(s)` : `check-wiring: OK (${countries.length} countries, ${langCodes.length} languages, ${kwFiles.length} keyword files, ${usedUi.size} ui keys)`);
process.exit(bad ? 1 : 0);
