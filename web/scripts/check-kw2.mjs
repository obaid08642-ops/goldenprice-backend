// Keyword Layer v2 guards (Phase-1 plan section 3.5). Run from web/.
//  1. kw2/ tables are combo-independent: no per-combo file names under kw2/.
//  2. The SKIP set in kw2.ts is identical to the one in keywords.ts
//     (inflected languages stay dark in BOTH layers until native review).
//  3. Every kw2 JSON table parses; local-forms/cities/questions/denylist
//     keys reference only registered languages and real countries.
//  4. intents.ts covers every asset kind in the catalog type.
//  5. Surfaces are wired in AssetPage.astro: Layer-C fill in the related row
//     (cap 12), the Popular Searches block, keyword-phrased FAQ stems,
//     the composed home _general block and placeholder rotation; the
//     llms-full digest uses composePhrases.
//  6. Denylist filtering is applied inside composePhrases and to the
//     harvested rows at render (isDenied imported by AssetPage).
import fs from "node:fs";
import path from "node:path";
const root = path.dirname(new URL(import.meta.url).pathname) + "/..";
const read = (p) => fs.readFileSync(path.join(root, p), "utf8");
let bad = 0;
const fail = (m) => { bad++; console.log("FAIL:", m); };

// --- registry data (parsed like check-wiring) ---
const langSrc = read("src/data/languages.ts");
const langCodes = [...new Set([...langSrc.matchAll(/\{ code: "([a-z-]+)"/g)].map((m) => m[1]))];
const countriesSrc = read("src/data/countries.ts");
const countryCodes = [...countriesSrc.matchAll(/\{ code: "([A-Z]{2})"/g)].map((m) => m[1]);

// --- 1. no per-combo files under kw2/ ---
const kw2Dir = path.join(root, "src/data/kw2");
const kw2Files = fs.readdirSync(kw2Dir);
for (const f of kw2Files) if (/^[a-z]{2,3}-[a-z]{2}\.(json|ts)$/.test(f)) fail(`kw2/${f} looks like a per-combo file; Layer C tables must stay combo-independent`);
for (const f of ["intents.ts", "local-forms.json", "cities.json", "denylist.json", "questions.json"]) if (!kw2Files.includes(f)) fail(`kw2/${f} missing`);

// --- 2. SKIP parity ---
const skipOf = (src) => { const m = src.match(/SKIP\s*=\s*new Set\(\[([^\]]*)\]\)/) || src.match(/KW2_SKIP\s*=\s*new Set\(\[([^\]]*)\]\)/); return m ? [...m[1].matchAll(/"([a-z-]+)"/g)].map((x) => x[1]).sort().join(",") : null; };
const skipA = skipOf(read("src/data/keywords.ts"));
const skipB = skipOf(read("src/data/kw2.ts"));
if (!skipA || skipA !== skipB) fail(`SKIP sets differ: keywords.ts=${skipA} kw2.ts=${skipB}`);

// --- 3. tables parse + keys are real ---
const load = (f) => { try { return JSON.parse(read(`src/data/kw2/${f}`)); } catch (e) { fail(`kw2/${f} is not valid JSON: ${e.message}`); return {}; } };
const forms = load("local-forms.json");
for (const k of Object.keys(forms)) { if (k.startsWith("_")) continue; const [l, cc] = k.split("-"); if (!langCodes.includes(l)) fail(`local-forms key ${k}: language ${l} not registered`); if (!countryCodes.includes(cc.toUpperCase())) fail(`local-forms key ${k}: country ${cc} not real`); }
const cities = load("cities.json");
for (const k of Object.keys(cities)) { if (k.startsWith("_")) continue; if (!countryCodes.includes(k)) fail(`cities key ${k}: not a real country`); for (const l of Object.keys(cities[k])) if (!langCodes.includes(l)) fail(`cities ${k}: language ${l} not registered`); }
const qs = load("questions.json");
for (const k of Object.keys(qs)) { if (k.startsWith("_")) continue; if (!langCodes.includes(k)) fail(`questions key ${k}: language not registered`); if (skipA.split(",").includes(k)) fail(`questions key ${k}: SKIP languages must not carry question stems`); for (const s of qs[k]) if (!s.includes("{a}")) fail(`questions ${k}: stem without {a}: ${s}`); }
const deny = load("denylist.json");
for (const k of Object.keys(deny)) { if (k.startsWith("_") || k === "*") continue; if (!langCodes.includes(k)) fail(`denylist key ${k}: language not registered`); }

// --- 4. intents cover every kind ---
const intents = read("src/data/kw2/intents.ts");
for (const kind of ["precious", "industrial", "energy", "agri", "crypto", "forex", "stock", "index"]) if (!new RegExp(`${kind}:\\s*\\[`).test(intents)) fail(`intents.ts: no intent set for kind ${kind}`);

// --- 5/6. surfaces wired ---
const page = read("src/components/AssetPage.astro");
for (const [label, needle] of [
  ["Layer-C related fill", "composePhrases"], ["related row cap 12", "slice(0, 12)"],
  ["Popular Searches block", 'id="kw2-popular"'], ["keyword FAQ stems", "questionStemsFor"],
  ["home _general composition", "composeGeneral"], ["placeholder rotation", "data-kwrot"],
  ["denylist at render", "isDenied"],
]) if (!page.includes(needle)) fail(`AssetPage.astro missing ${label} (${needle})`);
const kw2 = read("src/data/kw2.ts");
if (!kw2.includes("isDenied(lang, v)")) fail("kw2.ts composePhrases does not apply the denylist");
if (!kw2.includes("limit ?? 12")) fail("kw2.ts composePhrases default limit is not 12 (per-page phrase-block budget)");
const llms = read("src/pages/llms-full.txt.ts");
if (!llms.includes("composePhrases") || !llms.includes("Common questions")) fail("llms-full.txt.ts missing the Layer-C common-questions digest");

console.log(bad ? `check-kw2: ${bad} problem(s)` : `check-kw2: OK (${kw2Files.length} kw2 tables, SKIP=${skipA}, ${Object.keys(qs).filter((k) => !k.startsWith("_")).length} question-stem languages)`);
process.exit(bad ? 1 : 0);
