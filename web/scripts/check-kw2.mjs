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
// 12. Surfaces manifest closure + Phase 3 install guard (staged 3,422
//     still uninstalled, publishable=false; _phase3 intent phrases are
//     validated positively: caps, denylist, citations, anchors, counts).
// 14. Keyword decisions 2026-12-20: nasdaq = Nasdaq Composite only
//     (_cond48, 10 of 48 conditional), parallel/black/free-market never
//     promoted (15 conditional excluded + 44 installed removed after the
//     linguistic audit, multilingual denylist), ru/uk/pl/cs/el blocked.
// 15. Linguistic guard 2026-12-20: every installed phrase (local-forms +
//     _phaseNN/_condNN) — 5 FAIL rules (multilingual denylist incl.
//     price-target, reversed pair direction, broken symbols, separator-
//     unified duplicates, foreign script) + 4 WARN rules, negative tests.
// 16. Suspects121 re-verification 2026-12-21: heading artifacts (trailing
//     colon, middle-dot separator, trailing repeated ticker), the
//     "price today + language-name" template, and entity collisions
//     (TSX Venture, Hindi train/snake, BNBR, LVMH fashion prize, Swedish
//     word in Danish) cannot return; manifest layer pinned, negative tests.
// 18. Audit fix 2026-12-22 (PR #738): evidence fields cross-checked
//     against the snippet verdict layers (cumulative verified/cannot-open
//     equations, installed evidence split), manifest cells/langs/remaining
//     consistency, cross-layer duplicate warning (printed, not failing).
// 17. Big4 review 2026-12-21: ledger delta 18 (-247 confirmed/not-found/
//     wrong-entity, +65 zh/hi extra, inside 64745, pending=0), _phase3b
//     install (214 clean + 29 snippet-round-2 + 35 snippet-round-3 + 244 snippet-final verified phrases, combined cap 3,
//     citations, anchors), denylist brands added + literal-context
//     exceptions for overbroad patterns, negative tests.
// 19. Native-review fix 2026-12-22: 564 confirmed installed phrases
//     deleted + 3 documented corrections; parallel-market/meta-leak/
//     pure-foreign/locale-mismatch/ar-غرام guards, negative tests.
// 21. kwdata forecast/template guard 2026-12-22: no confirmed
//     forecast-prediction or template-awkward row in keywords/*.json,
//     generator unit-table/forecast pins, injected-row negative tests.
// 22. Ledger close 2026-12-22 (Deferred 3): kw2/records confirmed pattern
//     occurrences deleted (19,722) + 41 sample rows; records equation
//     220,963 - 19,552 = 201,411 pinned, confirmed patterns absent,
//     suspected/quarantined rows kept, negative tests.
// 11. Install guards: cap 8/slug/combo, no normalized duplicates, slugs
//     exist in catalog.js, length bound, SKIP keys empty, counters.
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
const skipOf = (src) => { const m = src.match(/SKIP\s*=\s*new Set(?:<[^>]*>)?\(\[([^\]]*)\]\)/) || src.match(/KW2_SKIP\s*=\s*new Set(?:<[^>]*>)?\(\[([^\]]*)\]\)/); return m ? [...m[1].matchAll(/"([a-z-]+)"/g)].map((x) => x[1]).sort().join(",") : null; };
const skipA = skipOf(read("src/data/keywords.ts"));
const skipB = skipOf(read("src/data/kw2.ts"));
// Parity is the guard; an empty set on BOTH sides is a legitimate state
// (all languages opened 2026-12-08) — only a missing declaration or a
// mismatch fails.
if (skipA === null || skipB === null || skipA !== skipB) fail(`SKIP sets differ: keywords.ts=${skipA} kw2.ts=${skipB}`);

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
  ["Layer-C related fill", "composePhrases"], ["related row cap 12", "slice(0, PLANT_CAPS.relatedLinks)"],
  ["Popular Searches block", 'id="kw2-popular"'], ["keyword FAQ stems", "questionStemsFor"],
  ["Phase 3 intent phrases", "phase3For"],
  ["home _general composition", "composeGeneral"], ["placeholder rotation", "data-kwrot"],
  ["denylist at render", "isDenied"],
]) if (!page.includes(needle)) fail(`AssetPage.astro missing ${label} (${needle})`);
const kw2 = read("src/data/kw2.ts");
if (!kw2.includes("isDenied(lang, v, asset.slug)")) fail("kw2.ts composePhrases does not apply the denylist (asset-scoped)");
if (!kw2.includes("limit ?? 12")) fail("kw2.ts composePhrases default limit is not 12 (per-page phrase-block budget)");
const llms = read("src/pages/llms-full.txt.ts");
if (!llms.includes("composePhrases") || !llms.includes("Common questions")) fail("llms-full.txt.ts missing the Layer-C common-questions digest");


// --- 7. Lane-1 keyword safety guard (2026-12-06) ---
// (a) The universal denylist must keep the audited harmful classes: competitor
//     brands, prediction/forecast/price-target promises, "near me" intent,
//     entity-collision noise and download bait. Removing one re-opens the class.
// (b) Surfaces that render WITHOUT denylist filtering (dict kw phrases and the
//     title/description templates) must not contain denylisted patterns, and
//     title templates must not repeat a word 3+ times (keyword stuffing).
// (c) kw2 local-forms/questions render as FAQ questions: they must be clean
//     outright, not merely filterable.
// (d) Layer A: counts how many harvested top phrases the denylist drops at
//     render (AssetPage drops them; Layer C fills the row) — reported, not
//     failed, because the drop IS the fix.
const REQUIRED_STAR = ["bloomberg", "tradingview", "prediction", "forecast", "price target", "near me", "today show", "pdf download"];
for (const pat of REQUIRED_STAR) if (!(deny["*"] ?? []).includes(pat)) fail(`denylist["*"] missing required safety pattern: ${pat}`);
// Normalization is IDENTICAL to kw2.ts norm() (lowercase, collapse \s+, trim)
// on BOTH the phrase and the pattern side — guard and engine must never
// diverge (Phase 2: the old lowercase-only form here missed phrase-initial
// matches the engine caught, e.g. the leading-space year patterns).
const normS = (s) => String(s).toLowerCase().replace(/\s+/g, " ").trim();
// Literal-context exceptions (denylist "_exceptions", 2026-12-21): mirror
// kw2.ts isDenied exactly — remove listed contexts before the pattern
// check so innocent matches pass and second real occurrences still deny.
const denyExceptions = deny["_exceptions"] ?? {};
const deniedInKey = (key, p, skip) => (deny[key] ?? []).some((pat) => {
  if (!pat) return false;
  const np = normS(pat);
  if (skip && skip.has(np)) return false;
  let rest = p;
  for (const ctx of denyExceptions[key]?.[np] ?? []) rest = rest.split(normS(ctx)).join(" ");
  return rest.includes(np);
});
const deniedHit = (lang, s) => { const p = normS(s); return deniedInKey("*", p) || deniedInKey(lang, p); };
// A kw atom that IS the vocabulary word itself (e.g. ur kw.forecast = the Urdu
// word for forecast) is vocabulary, not a phrase: composed phrases built from
// it are still filtered at compose/render time by isDenied in kw2.ts.
const deniedPhraseHit = (lang, s) => { const p = normS(s); return ["*", lang].some((key) => (deny[key] ?? []).some((pat) => pat && normS(pat) !== p && deniedInKey(key, p, new Set((deny[key] ?? []).filter((x) => normS(x) === p).map(normS))))); };
const titleKeys = ["title", "desc", "title_idx", "desc_idx", "tail_title", "tail_desc", "list_title", "list_desc"];
// 0325: missing/emptied dict dirs, keyword dir or records dir used to
// skip their sections silently (vacuous pass). Censuses below fail loud;
// the 97-dict count matches check-copy-truth/check-source-names.
let kw2DictCount = 0;
for (const dir of ["src/i18n/lang", "src/i18n/lang-world"]) {
  const abs = path.join(root, dir);
  if (!fs.existsSync(abs)) { fail(`${dir}: dict dir missing — gate not exercised`); continue; }
  for (const f of fs.readdirSync(abs).filter((x) => x.endsWith(".json"))) {
    kw2DictCount++;
    const lang = f.replace(/\.json$/, "");
    let d; try { d = JSON.parse(read(`${dir}/${f}`)); } catch { continue; }
    for (const [k, v] of Object.entries(d.kw ?? {})) if (typeof v === "string" && v.includes(" ") && deniedPhraseHit(lang, v)) fail(`dict ${lang} kw.${k} contains a denylisted pattern: ${v}`);
    for (const k of titleKeys) {
      const v = d.ui?.[k]; if (typeof v !== "string") continue;
      if (deniedHit(lang, v)) fail(`dict ${lang} ui.${k} contains a denylisted pattern: ${v}`);
      if (!["title", "title_idx", "tail_title", "list_title"].includes(k)) continue;
      const words = v.toLowerCase().replace(/[{}|]/g, " ").split(/\s+/).filter((w) => w.length > 3);
      const counts = {}; for (const w of words) counts[w] = (counts[w] ?? 0) + 1;
      if (Object.values(counts).some((c) => c >= 3)) fail(`dict ${lang} ui.${k} looks keyword-stuffed (a word repeats 3+ times): ${v}`);
    }
  }
}
for (const [combo, bySlug] of Object.entries(forms)) { if (combo.startsWith("_")) continue; const lang = combo.split("-")[0]; for (const arr of Object.values(bySlug)) for (const s of arr) if (deniedHit(lang, s)) fail(`local-forms ${combo}: denylisted phrase survives: ${s}`); }
for (const [lang, arr] of Object.entries(qs)) { if (lang.startsWith("_")) continue; for (const s of arr) if (deniedHit(lang, s)) fail(`questions ${lang}: denylisted stem: ${s}`); }
if (kw2DictCount !== 97) fail(`expected 97 dicts title-checked, found ${kw2DictCount} — gate not exercised`);
let deniedTops = 0, totalTops = 0;
const kwDir = path.join(root, "src/data/keywords");
if (!fs.existsSync(kwDir)) fail("src/data/keywords: dir missing — harvested-top census not exercised");
else for (const f of fs.readdirSync(kwDir).filter((x) => x.endsWith(".json"))) {
  const lang = f.split("-")[0];
  let d; try { d = JSON.parse(read(`src/data/keywords/${f}`)); } catch { continue; }
  for (const [k, arr] of Object.entries(d)) { if (k.endsWith("__structured") || k === "_general" || !Array.isArray(arr) || !arr[0]) continue; totalTops++; if (deniedHit(lang, arr[0])) deniedTops++; }
}
if (!totalTops) fail("no harvested top phrases counted — safety census not exercised");
console.log(`check-kw2 safety: ${deniedTops}/${totalTops} harvested top phrases are denylist-dropped at render`);

// --- 8/9. Keyword-mastery record guards (B0, standards section 3.5) ---
// 8. Every phrase a mastery record (kw2/records/*.json) marks DENIED must
//    actually be dropped by the denylist for its language — record and engine
//    can never silently disagree about a denial.
// 9. Every local-forms addition a record declares must carry a citation and
//    must be present in local-forms.json — no citation, no wiring.
const recDir = path.join(root, "src/data/kw2/records");
let recCount = 0;
if (!fs.existsSync(recDir)) fail("src/data/kw2/records: dir missing — record guards not exercised");
else for (const f of fs.readdirSync(recDir).filter((x) => x.endsWith(".json"))) {
  recCount++;
  let rec; try { rec = JSON.parse(read(`src/data/kw2/records/${f}`)); } catch { fail(`records/${f} is not valid JSON`); continue; }
  for (const p of rec.phrases ?? []) {
    if (typeof p.satisfiable_by === "string" && p.satisfiable_by.startsWith("DENIED") && !deniedHit(p.lang, p.text)) fail(`records/${f}: phrase marked DENIED is not denylist-dropped (${p.lang}): ${p.text}`);
  }
  for (const lf of rec.local_forms ?? []) {
    if (!lf.citation) fail(`records/${f}: local form without citation (${lf.combo}): ${lf.form}`);
    const wired = forms[lf.combo]?.[rec.slug] ?? [];
    if (!wired.includes(lf.form)) fail(`records/${f}: local form declared but not wired in local-forms.json (${lf.combo}): ${lf.form}`);
  }
}

if (!recCount) fail("src/data/kw2/records: no records checked — record guards not exercised");
for (const [name, table] of [["local-forms", forms], ["cities", cities], ["questions", qs]])
  if (!Object.keys(table).filter((k) => !k.startsWith("_")).length)
    fail(`kw2/${name}.json: no entries — table gate not exercised`);

// --- 10. Phase-2 engine guards (2026-12-06) ---
// (a) Every denylist pattern is stored in normalized form (normS): a pattern
//     that differs from its normalization is a silent semantics drift between
//     the data file, this checker and the runtime engine.
// (b) The "_f7f" forecast-class index is integral: its keys are "*" or
//     registered languages, and every pattern it lists exists verbatim in the
//     corresponding deny list (the index may only narrow, never invent).
// (c) The gold-scoped exception behaves exactly as kw2.ts specifies: gold's
//     recorded F7f phrases are NOT denied when scoped to gold, and the scoped
//     result for any other asset equals the unscoped result (no leakage).
// (d) The uranium F6-scrap composition exclusion stays wired in kw2.ts and
//     anchored to the uranium record's disposition.
for (const [k, pats] of Object.entries(deny)) {
  if (k.startsWith("_")) continue;
  for (const pat of pats) if (normS(pat) !== pat) fail(`denylist[${k}]: pattern not in normalized form: ${JSON.stringify(pat)}`);
}
const f7fIdx = deny["_f7f"] ?? {};
if (!deny["_f7f"]) fail(`denylist: "_f7f" forecast-class index missing`);
for (const [k, pats] of Object.entries(f7fIdx)) {
  if (k !== "*" && !langCodes.includes(k)) fail(`denylist _f7f: unregistered language key: ${k}`);
  for (const pat of pats) if (!(deny[k] ?? []).includes(pat)) fail(`denylist _f7f[${k}]: pattern not present in deny[${k}]: ${pat}`);
}
const deniedHitScoped = (lang, s, slug) => {
  const p = normS(s);
  const skip = slug === "gold" ? new Set([...(f7fIdx["*"] ?? []), ...(f7fIdx[lang] ?? [])].map(normS)) : null;
  return deniedInKey("*", p, skip) || deniedInKey(lang, p, skip);
};
{
  let goldRec; try { goldRec = JSON.parse(read("src/data/kw2/records/gold.json")); } catch { goldRec = null; }
  const f7fPhrases = (goldRec?.phrases ?? []).filter((p) => p.intent === "F7f");
  if (!f7fPhrases.length) fail("records/gold.json: no F7f phrases found (guard anchor lost)");
  for (const p of f7fPhrases) {
    if (deniedHitScoped(p.lang, p.text, "gold")) fail(`records/gold.json: F7f phrase denied even under gold scope (${p.lang}): ${p.text}`);
    if (deniedHitScoped(p.lang, p.text, "silver") !== deniedHit(p.lang, p.text)) fail(`records/gold.json: gold exception leaks to other assets (${p.lang}): ${p.text}`);
  }
  const kw2Src = read("src/data/kw2.ts");
  if (!kw2Src.includes('uranium: ["F6:price,asset,scrap"]')) fail("kw2.ts: uranium F6-scrap composition exclusion missing");
  let urRec; try { urRec = JSON.parse(read("src/data/kw2/records/uranium.json")); } catch { urRec = null; }
  if (!String(urRec?.intents?.F6 ?? "").includes("never")) fail("records/uranium.json: F6 disposition no longer records the never-render policy (guard anchor lost)");
}


// --- 11. Install guards (kw tier-A install, 2026-12-15) ---
// Cap 8 phrases per slug/combo (total, not per-batch), no normalized
// duplicates, every slug must exist in catalog.js (a non-catalog key such
// as "lpg"/"barley" passes table checks but can never render — composePhrases
// is only called with catalog slugs), phrase length bound, SKIP keys carry
// no local forms, and counters so install diffs are auditable from CI logs.
{
  const catalogSrc = fs.readFileSync(path.join(root, "../catalog.js"), "utf8");
  const catalogSlugs = new Set([...catalogSrc.matchAll(/(?:^|\s)(?:a|crypto|index|stock|fx)\("[^"]+",\s*"([^"]+)"/g)].map((m) => m[1]));
  if (!catalogSlugs.size) fail("catalog.js: no slugs parsed (guard anchor lost)");
  const skipSet = new Set(skipA ? skipA.split(",").filter(Boolean) : []);
  let lfTotal = 0, lfCombos = 0;
  for (const [combo, bySlug] of Object.entries(forms)) {
    if (combo.startsWith("_")) continue;
    lfCombos++;
    const lang = combo.split("-")[0];
    if (skipSet.has(lang)) fail(`local-forms key ${combo}: SKIP language must have no local forms`);
    for (const [slug, phrases] of Object.entries(bySlug)) {
      if (!catalogSlugs.has(slug)) fail(`local-forms ${combo}/${slug}: slug not in catalog (can never render)`);
      if (!Array.isArray(phrases)) { fail(`local-forms ${combo}/${slug}: not an array`); continue; }
      if (phrases.length > 8) fail(`local-forms ${combo}/${slug}: ${phrases.length} phrases > cap 8`);
      const seen = new Set();
      for (const p of phrases) {
        lfTotal++;
        const n = normS(p);
        if (seen.has(n)) fail(`local-forms ${combo}/${slug}: duplicate "${p}"`);
        seen.add(n);
        if (p.length > 90 || p.split(/\s+/).length > 12) fail(`local-forms ${combo}/${slug}: phrase too long: "${p}"`);
      }
    }
  }
  const denyTotal = Object.entries(deny).filter(([k]) => !k.startsWith("_")).reduce((n, [, v]) => n + v.length, 0);
  console.log(`kw2 counters: local-forms phrases=${lfTotal} combos=${lfCombos} denylist patterns=${denyTotal} question langs=${Object.keys(qs).filter((k) => !k.startsWith("_")).length}`);
}


// --- 12. Surfaces coverage manifest closure guard (2026-12-16) ---
// 3,422 evidenced phrases are staged for new surfaces (faq/calculator/
// alerts/internal-search/comparison/related) but NOT installed: opening
// surfaces needs an owner decision + native review of display languages
// (0/97) + a measured dist file count. This section pins the manifest
// counts and fails on any premature install, so staged data cannot slip
// in unguarded (a `_surfaces` key would otherwise be skipped by sections
// 3/7/11) and publishable cannot flip silently. Opening surfaces must
// update the manifest and this guard together in the opening PR.
{
  let man = null;
  try { man = JSON.parse(fs.readFileSync(path.join(root, "../docs/seo/phase-8/surfaces-coverage-manifest.json"), "utf8")); }
  catch (e) { fail(`surfaces manifest: missing or invalid JSON (${e.message})`); }
  if (man) {
    if (man.publishable !== false) fail("surfaces manifest: publishable must stay false until the opening PR");
    if (man.installable_today_without_owner_native_dist_decision !== 0) fail("surfaces manifest: installable_today must stay 0 until owner+native+dist gates clear");
    const st = man.layers?.surfaces_staged ?? {};
    const bySurface = Object.values(st.by_surface ?? {}).reduce((n, v) => n + v, 0);
    const byRisk = Object.values(st.risk_split ?? {}).reduce((n, v) => n + v, 0);
    if (st.total !== 3422 || bySurface !== 3422) fail(`surfaces manifest: staged total/by_surface must be 3422 (got ${st.total}/${bySurface})`);
    if (byRisk !== 3422) fail(`surfaces manifest: risk_split must sum to 3422 (got ${byRisk})`);
    if (st.risk_split?.low_risk_calculator_related !== (st.by_surface?.calculator ?? 0) + (st.by_surface?.related ?? 0)) fail("surfaces manifest: low_risk must equal calculator+related");
    const ledger = man.layers?.evidence_ledger_2026_12_18 ?? {};
    const inside = ledger.catalogue_inside ?? {};
    const insideParts = (inside.ready_at_gates ?? 0) + (inside.conditional ?? 0) + (inside.blocked ?? 0) + (inside.already_in_existing_layers ?? 0) + (inside.weak_classified ?? 0);
    if (inside.unique_phrases !== 64183 || insideParts !== 64183) fail(`surfaces manifest: catalogue-inside ledger must reconcile to 64183 (got ${inside.unique_phrases}/${insideParts})`);
    // Owner decision 2026-12-18: weak is fully classified, never pending.
    if ((inside.pending_classification_excluded ?? 0) !== 0) fail("surfaces manifest: weak must be fully classified (pending inside must stay 0)");
    if ((inside.ready_existing_local_forms ?? 0) + (inside.ready_new_surface_low_risk ?? 0) !== inside.ready_at_gates) fail("surfaces manifest: ready split must equal ready_at_gates");
    if (inside.net_new_upper_bound !== inside.unique_phrases - inside.already_in_existing_layers) fail("surfaces manifest: ledger net_new_upper_bound must equal unique minus already");
    if (inside.displayable_today !== 0) fail("surfaces manifest: ledger displayable_today must stay 0 until owner+native+dist gates clear");
    if ((inside.total_rows ?? 0) !== inside.unique_phrases) fail("surfaces manifest: inside total must equal classified (weak included, pending=0)");
    const outside = ledger.outside_catalogue ?? {};
    if ((outside.conditional ?? 0) + (outside.blocked ?? 0) + (outside.weak_classified ?? 0) !== outside.classified) fail("surfaces manifest: outside classified must equal conditional plus blocked plus weak_classified");
    if ((outside.pending_classification_excluded ?? 0) !== 0) fail("surfaces manifest: weak must be fully classified (pending outside must stay 0)");
    if ((outside.total_rows ?? 0) !== (outside.classified ?? 0)) fail("surfaces manifest: outside total must equal classified (weak included, pending=0)");
    if (ledger.ledger_total_rows !== (inside.total_rows ?? 0) + (outside.total_rows ?? 0)) fail("surfaces manifest: ledger total must equal inside plus outside");
    const phase2 = man.layers?.phase2_top20_2026_12_18 ?? {};
    if (phase2.phrases_before + phase2.phrases_new - phase2.gate_deleted_dated_or_sourceless !== phase2.phrases_after_gate) fail("surfaces manifest: Phase 2 gate equation must reconcile (before + new - gate-deleted = after)");
    if ((phase2.after_strong ?? 0) + (phase2.after_weak ?? 0) !== phase2.phrases_after_gate) fail("surfaces manifest: Phase 2 after-gate strong+weak must equal phrases_after_gate");
    const phase4 = man.layers?.phase4_remaining137_2026_12_19 ?? {};
    if (phase4.phrases_before_gap_completion + phase4.phrases_gap_new !== phase4.phrases_after_gate) fail("surfaces manifest: Phase 4 gate equation must reconcile (before + gap-new = after)");
    if ((phase4.after_strong ?? 0) + (phase4.after_weak ?? 0) !== phase4.phrases_after_gate) fail("surfaces manifest: Phase 4 after-gate strong+weak must equal phrases_after_gate");
    if (phase4.quota_unsearched_cells_remaining !== 0) fail("surfaces manifest: Phase 4 quota/unsearched cells must stay 0 at gate");
    const wave6 = man.layers?.wave6_expansion_2026_12_19 ?? {};
    if (wave6.twenty_prior18_phrases + wave6.twenty_wave_phrases !== wave6.twenty_after_phrases) fail("surfaces manifest: wave6 twenty equation must reconcile (prior18 + wave = after)");
    if (wave6.tier117_prior18_phrases + wave6.tier117_wave_phrases !== wave6.tier117_after_phrases) fail("surfaces manifest: wave6 tier117 equation must reconcile (prior18 + wave = after)");
    if ((wave6.twenty_wave_strong ?? 0) + (wave6.twenty_wave_weak ?? 0) !== wave6.twenty_wave_phrases) fail("surfaces manifest: wave6 twenty strong+weak must equal wave phrases");
    if ((wave6.tier117_wave_strong ?? 0) + (wave6.tier117_wave_weak ?? 0) !== wave6.tier117_wave_phrases) fail("surfaces manifest: wave6 tier117 strong+weak must equal wave phrases");
    if (wave6.pending !== 0) fail("surfaces manifest: wave6 pending must stay 0 at gate");
    // Wave8 honesty pins: partial deepen scope must stay declared.
    if (ledger.wave8_deepen_cells_researched !== 48 || ledger.wave8_deepen_cells_unresearched !== 2183 || ledger.wave8_deepen_cells_scope !== 2231) fail("surfaces manifest: wave8 partial deepen must stay pinned at 48 researched / 2183 unresearched of 2231");
    if (ledger.wave8_snippet_upgraded_strong !== 47 || ledger.wave8_snippet_deleted !== 10 || ledger.wave8_snippet_corrected !== 5) fail("surfaces manifest: wave8 snippet verdicts must stay pinned at 47 upgrades / 10 deletions / 5 corrections");
    if (ledger.catalogue_assets_complete !== "157/157") fail("surfaces manifest: catalogue assets must stay pinned at 157/157 complete");
    if ((ledger.currency_records_complete ?? "").split("/")[0] * 1 + (ledger.currency_records_remaining ?? 0) !== 166) fail("surfaces manifest: currency complete plus remaining must equal 166");
    const waves = man.layers?.evidence_waves_2026_12_16 ?? {};
    const waveParts = (waves.already_installed_same_combo ?? 0) + (waves.blocked_lang_ru ?? 0) + (waves.combo_not_published ?? 0) + (waves.capped_at_8 ?? 0) + (waves.safe_delta_within_caps ?? 0);
    if ((waves.wave1_rows ?? 0) + (waves.wave2_rows ?? 0) !== waveParts) fail(`surfaces manifest: evidence waves must reconcile (rows=${(waves.wave1_rows ?? 0) + (waves.wave2_rows ?? 0)} parts=${waveParts})`);
    // Installed counters must match the manifest, so any future install
    // diff is forced to update the manifest in the same PR.
    let lfTotal = 0, lfCombos = 0;
    for (const [combo, bySlug] of Object.entries(forms)) {
      if (combo.startsWith("_")) continue;
      lfCombos++;
      for (const phrases of Object.values(bySlug)) if (Array.isArray(phrases)) lfTotal += phrases.length;
    }
    const inst = man.layers?.installed_local_forms ?? {};
    if (inst.phrases !== lfTotal || inst.combos !== lfCombos) fail(`surfaces manifest: installed local-forms drift (manifest ${inst.phrases}/${inst.combos} vs actual ${lfTotal}/${lfCombos}) — update the manifest in the same PR`);
    console.log(`kw2 surfaces manifest: staged=${st.total} low=${st.risk_split?.low_risk_calculator_related} conditional=${st.risk_split?.conditional_faq_comparison} nonprominent=${st.risk_split?.non_prominent_only_alerts_internal_search} waves_safe_delta=${waves.safe_delta_within_caps} ledger_inside=${inside.unique_phrases} ledger_outside=${outside.total_rows} displayable_today=${inside.displayable_today} publishable=false installable_today=0`);
    // --- Phase 3 install: positive validation of local-forms "_phase3" ---
    // Language-level evidenced intent phrases (top-20 assets, answerable
    // intents only). Every phrase must carry a citation in its asset record
    // (kw2/records/<slug>.json "phase3"), link to the block that answers its
    // intent, respect the caps, and reconcile with the manifest counts.
    // Blocked languages stay dark until native review; conditional and
    // snippet-only candidates were not installed and must not appear here.
    const p3man = man.layers?.phase3_install ?? {};
    if (p3man.publishable !== false) fail("phase3 manifest: publishable must stay false until the Phase 5 publish");
    if (p3man.displayable_today !== 0) fail("phase3 manifest: displayable_today must stay 0 until live markers verify");
    if (p3man.snippet_only_installed !== 0) fail("phase3 manifest: snippet-only phrases must not be installed");
    if (p3man.candidates_total !== 1235 || p3man.answerable_candidates !== 999 || p3man.conditional_not_installed !== 236) fail("phase3 manifest: candidate split must stay 1235 = 999 answerable + 236 conditional");
    const p3 = forms["_phase3"];
    if (!p3 || typeof p3 !== "object" || !Object.keys(p3).length) fail("local-forms: _phase3 missing or empty (Phase 3 install guard not exercised)");
    else {
      const blocked = new Set(man.blocked_langs_until_native_for_surfaces ?? []);
      for (const l of ["ru", "uk", "pl", "cs", "el"]) if (!blocked.has(l)) fail(`phase3: blocked language ${l} missing from manifest blocked list`);
      const catalogSrc = fs.readFileSync(path.join(root, "../catalog.js"), "utf8");
      const catalogSlugs = new Set([...catalogSrc.matchAll(/(?:^|\s)(?:a|crypto|index|stock|fx)\("[^"]+",\s*"([^"]+)"/g)].map((m) => m[1]));
      const ANSWERABLE = new Set(["price-today", "country-local-currency", "unit-karat-weight", "chart-history", "converter-calculator"]);
      const PRECIOUS4 = new Set(["gold", "silver", "platinum", "palladium"]);
      const anchorFor = (slug, intent) =>
        intent === "price-today" || intent === "country-local-currency" ? "hero"
        : intent === "chart-history" ? "chartbox"
        : intent === "unit-karat-weight" ? (PRECIOUS4.has(slug) ? "weights" : "side")
        : intent === "converter-calculator" ? (slug === "gold" ? "gold-calc" : slug === "silver" ? "weights" : slug === "eur-usd" || slug === "usd-egp" ? "rates-converter" : "side")
        : null;
      // Citations from asset records, both directions.
      const cited = new Map(); // slug -> Map(lang|norm(form) -> entry)
      for (const f of fs.readdirSync(recDir).filter((x) => x.endsWith(".json"))) {
        let rec; try { rec = JSON.parse(read(`src/data/kw2/records/${f}`)); } catch { continue; }
        for (const e of rec.phase3 ?? []) {
          if (!e.citation || !/^https?:\/\//.test(e.citation)) fail(`records/${f}: phase3 phrase without citation (${e.lang}): ${e.form}`);
          const key = `${e.lang}|${normS(e.form ?? "")}`;
          if (!cited.has(rec.slug)) cited.set(rec.slug, new Map());
          if (cited.get(rec.slug).has(key)) fail(`records/${f}: duplicate phase3 citation (${e.lang}): ${e.form}`);
          cited.get(rec.slug).set(key, e);
        }
      }
      const existingForms = new Map(); // lang|slug -> Set(norm)
      for (const [combo, bySlug] of Object.entries(forms)) {
        if (combo.startsWith("_")) continue;
        const lang = combo.split("-")[0];
        for (const [slug, arr] of Object.entries(bySlug)) {
          const k = `${lang}|${slug}`;
          if (!existingForms.has(k)) existingForms.set(k, new Set());
          for (const ph of arr) existingForms.get(k).add(normS(ph));
        }
      }
      let p3Total = 0; const byIntent = {}, byLang = {}, bySlug = {};
      const wired = new Set();
      for (const [lang, bySlugP] of Object.entries(p3)) {
        if (!langCodes.includes(lang)) fail(`_phase3: language ${lang} not registered`);
        if (blocked.has(lang)) fail(`_phase3: blocked language ${lang} installed before native review`);
        for (const [slug, rows] of Object.entries(bySlugP)) {
          if (!catalogSlugs.has(slug)) fail(`_phase3 ${lang}/${slug}: slug not in catalog (can never render)`);
          if (!Array.isArray(rows) || !rows.length || rows.length > 3) { fail(`_phase3 ${lang}/${slug}: ${rows?.length} phrases, cap is 3 per asset/language`); continue; }
          const seen = new Set();
          for (const row of rows) {
            if (!Array.isArray(row) || row.length !== 3 || row.some((x) => typeof x !== "string" || !x)) { fail(`_phase3 ${lang}/${slug}: row is not [phrase, intent, anchor]: ${JSON.stringify(row)}`); continue; }
            const [phrase, intent, anchor] = row;
            p3Total++; byIntent[intent] = (byIntent[intent] ?? 0) + 1; byLang[lang] = (byLang[lang] ?? 0) + 1; bySlug[slug] = (bySlug[slug] ?? 0) + 1;
            if (!ANSWERABLE.has(intent)) fail(`_phase3 ${lang}/${slug}: intent ${intent} is conditional/unanswerable and must not be installed: ${phrase}`);
            if (anchor !== anchorFor(slug, intent)) fail(`_phase3 ${lang}/${slug}: anchor ${anchor} does not answer intent ${intent} on this asset (expected ${anchorFor(slug, intent)}): ${phrase}`);
            if (deniedHitScoped(lang, phrase, slug)) fail(`_phase3 ${lang}/${slug}: denylisted phrase installed: ${phrase}`);
            if (phrase.length > 90 || phrase.split(/\s+/).length > 12 || phrase.includes("|")) fail(`_phase3 ${lang}/${slug}: phrase too long or title fragment: ${phrase}`);
            const n = normS(phrase);
            if (seen.has(n)) fail(`_phase3 ${lang}/${slug}: duplicate "${phrase}"`);
            seen.add(n);
            if (existingForms.get(`${lang}|${slug}`)?.has(n)) fail(`_phase3 ${lang}/${slug}: duplicates an installed local form: ${phrase}`);
            const cit = cited.get(slug)?.get(`${lang}|${n}`);
            if (!cit) fail(`_phase3 ${lang}/${slug}: no citation in records/${slug}.json phase3: ${phrase}`);
            else {
              if (cit.intent !== intent || cit.anchor !== anchor) fail(`_phase3 ${lang}/${slug}: record citation intent/anchor mismatch for: ${phrase}`);
              wired.add(`${slug}|${lang}|${n}`);
            }
          }
        }
      }
      for (const [slug, m] of cited) for (const [key, e] of m)
        if (!wired.has(`${slug}|${key}`)) fail(`records/${slug}.json: phase3 citation declared but not wired in _phase3 (${e.lang}): ${e.form}`);
      const eqCounts = (label, actual, expected) => {
        const keys = new Set([...Object.keys(actual), ...Object.keys(expected ?? {})]);
        for (const k of keys) if ((actual[k] ?? 0) !== (expected?.[k] ?? 0)) fail(`phase3 manifest: ${label}[${k}] drift (manifest ${expected?.[k] ?? 0} vs actual ${actual[k] ?? 0}) — update the manifest in the same PR`);
      };
      if (p3man.phrases !== p3Total) fail(`phase3 manifest: phrases drift (manifest ${p3man.phrases} vs actual ${p3Total})`);
      if (p3man.langs !== Object.keys(byLang).length) fail(`phase3 manifest: langs drift (manifest ${p3man.langs} vs actual ${Object.keys(byLang).length})`);
      if (p3man.slugs !== Object.keys(bySlug).length) fail(`phase3 manifest: slugs drift (manifest ${p3man.slugs} vs actual ${Object.keys(bySlug).length})`);
      eqCounts("by_intent", byIntent, p3man.by_intent);
      eqCounts("by_lang", byLang, p3man.by_lang);
      eqCounts("by_slug", bySlug, p3man.by_slug);
      if (p3man.excluded_from_answerable !== 999 - p3Total) fail("phase3 manifest: excluded_from_answerable must equal 999 - installed");
      const exclSum = Object.values(p3man.excluded_breakdown ?? {}).reduce((n, v) => n + v, 0);
      if (exclSum !== p3man.excluded_from_answerable) fail(`phase3 manifest: excluded_breakdown sums to ${exclSum}, not ${p3man.excluded_from_answerable}`);
      const grandTotal12 = (inst.phrases ?? 0) + p3Total
        + Object.values(forms["_cond43"] ?? {}).reduce((n, by) => n + Object.values(by).reduce((m, r) => m + r.length, 0), 0)
        + Object.values(forms["_cond48"] ?? {}).reduce((n, by) => n + Object.values(by).reduce((m, r) => m + r.length, 0), 0)
        + Object.values(forms["_phase3b"] ?? {}).reduce((n, by) => n + Object.values(by).reduce((m, r) => m + r.length, 0), 0);
      if (p3man.total_installed_evidenced_in_code !== grandTotal12) fail(`phase3 manifest: total_installed_evidenced_in_code must equal the grand installed total across all layers (${grandTotal12}), not a stale subtotal`);
      if (p3man.local_forms_plus_phase3 !== (inst.phrases ?? 0) + p3Total) fail("phase3 manifest: local_forms_plus_phase3 subtotal drift");
      if (!kw2.includes('forms["_phase3"]') || !kw2.includes("phase3For")) fail("kw2.ts: phase3For accessor missing");
      console.log(`kw2 phase3 install: phrases=${p3Total} langs=${Object.keys(byLang).length} slugs=${Object.keys(bySlug).length} intents=${Object.entries(byIntent).map(([k, v]) => `${k}:${v}`).join(",")} publishable=false displayable_today=0`);
    }
  }

    // --- Conditional-43 install guard (2026-12-19, owner-approved) ---
    // Evidenced conditional phrases released by existing-data info blocks.
    // Russian 44th stays out (ru blocked). 43 installed, 3 broken-symbol
    // phrases removed by the 2026-12-20 linguistic audit, leaving 40.
    // Combined phase3+cond43 cap 3
    // per asset/language, zero displacement, citations both directions.
    const c43man = man.layers?.cond43_install ?? {};
    if (c43man.publishable !== false) fail("cond43 manifest: publishable must stay false until publish");
    if (c43man.displayable_today !== 0) fail("cond43 manifest: displayable_today must stay 0 until live markers verify");
    if (c43man.snippet_only_installed !== 0) fail("cond43 manifest: snippet-only phrases must not be installed");
    if (c43man.phrases !== 37) fail(`cond43 manifest: phrases must be 37 after linguistic-audit + native-review removals (got ${c43man.phrases})`);
    const c43 = forms["_cond43"];
    if (!c43 || typeof c43 !== "object" || !Object.keys(c43).length) fail("local-forms: _cond43 missing or empty (cond43 guard not exercised)");
    else {
      const blocked43 = new Set(man.blocked_langs_until_native_for_surfaces ?? []);
      const ANCHOR43 = (slug, intent) =>
        intent === "buy-sell" ? (slug === "usd-egp" ? "rates-converter" : "bars")
        : intent === "futures-derivatives" || intent === "arabica-robusta" ? "specs"
        : intent === "household-tariff" ? "household-gas"
        : intent === "zakat" ? (slug === "gold" ? "zakat" : "calculators-zakat")
        : intent === "scrap" ? "calculators-scrap" : null;
      const cited43 = new Map();
      for (const f of fs.readdirSync(recDir).filter((x) => x.endsWith(".json"))) {
        let rec; try { rec = JSON.parse(read(`src/data/kw2/records/${f}`)); } catch { continue; }
        for (const e of rec.cond43 ?? []) {
          if (!e.citation || !/^https?:\/\//.test(e.citation)) fail(`records/${f}: cond43 phrase without citation (${e.lang}): ${e.form}`);
          const key = `${e.lang}|${normS(e.form ?? "")}`;
          if (!cited43.has(rec.slug)) cited43.set(rec.slug, new Map());
          if (cited43.get(rec.slug).has(key)) fail(`records/${f}: duplicate cond43 citation (${e.lang}): ${e.form}`);
          cited43.get(rec.slug).set(key, e);
        }
      }
      let c43Total = 0; const byIntent43 = {}, byLang43 = {}, bySlug43 = {};
      const wired43 = new Set();
      for (const [lang, bySlugC] of Object.entries(c43)) {
        if (!langCodes.includes(lang)) fail(`_cond43: language ${lang} not registered`);
        if (blocked43.has(lang)) fail(`_cond43: blocked language ${lang} installed before native review`);
        for (const [slug, rows] of Object.entries(bySlugC)) {
          const phase3Rows = forms["_phase3"]?.[lang]?.[slug]?.length ?? 0;
          if (!Array.isArray(rows) || !rows.length || rows.length + phase3Rows > 3) { fail(`_cond43 ${lang}/${slug}: ${rows?.length} phrases + ${phase3Rows} phase3 exceeds combined cap 3`); continue; }
          const seen43 = new Set((forms["_phase3"]?.[lang]?.[slug] ?? []).map((r) => normS(r[0])));
          for (const row of rows) {
            if (!Array.isArray(row) || row.length !== 3 || row.some((x) => typeof x !== "string" || !x)) { fail(`_cond43 ${lang}/${slug}: row is not [phrase, intent, anchor]: ${JSON.stringify(row)}`); continue; }
            const [phrase, intent, anchor] = row;
            c43Total++; byIntent43[intent] = (byIntent43[intent] ?? 0) + 1; byLang43[lang] = (byLang43[lang] ?? 0) + 1; bySlug43[slug] = (bySlug43[slug] ?? 0) + 1;
            if (anchor !== ANCHOR43(slug, intent)) fail(`_cond43 ${lang}/${slug}: anchor ${anchor} does not answer intent ${intent} (expected ${ANCHOR43(slug, intent)}): ${phrase}`);
            if (deniedHitScoped(lang, phrase, slug)) fail(`_cond43 ${lang}/${slug}: denylisted phrase installed: ${phrase}`);
            if (phrase.length > 90 || phrase.split(/\s+/).length > 14 || phrase.includes("|")) fail(`_cond43 ${lang}/${slug}: phrase too long or title fragment: ${phrase}`);
            const n = normS(phrase);
            if (seen43.has(n)) fail(`_cond43 ${lang}/${slug}: duplicate vs phase3/cond43 "${phrase}"`);
            seen43.add(n);
            const cit = cited43.get(slug)?.get(`${lang}|${n}`);
            if (!cit) fail(`_cond43 ${lang}/${slug}: no citation in records/${slug}.json cond43: ${phrase}`);
            else {
              if (cit.intent !== intent || cit.anchor !== anchor) fail(`_cond43 ${lang}/${slug}: record citation intent/anchor mismatch for: ${phrase}`);
              wired43.add(`${slug}|${lang}|${n}`);
            }
          }
        }
      }
      for (const [slug, m] of cited43) for (const [key, e] of m)
        if (!wired43.has(`${slug}|${key}`)) fail(`records/${slug}.json: cond43 citation declared but not wired in _cond43 (${e.lang}): ${e.form}`);
      const eq43 = (label, actual, expected) => { for (const k of new Set([...Object.keys(actual), ...Object.keys(expected ?? {})])) if ((actual[k] ?? 0) !== (expected?.[k] ?? 0)) fail(`cond43 manifest: ${label}[${k}] drift (manifest ${expected?.[k] ?? 0} vs actual ${actual[k] ?? 0})`); };
      if (c43Total !== 37) fail(`cond43: installed phrases ${c43Total}, expected 37 after linguistic-audit + native-review removals`);
      eq43("cond43 by_intent", byIntent43, c43man.by_intent);
      eq43("cond43 by_lang", byLang43, c43man.by_lang);
      eq43("cond43 by_slug", bySlug43, c43man.by_slug);
      if (!kw2.includes('forms["_cond43"]') || !kw2.includes("cond43For")) fail("kw2.ts: cond43For accessor missing");
      if (!page.includes("cond43For") || !page.includes('id="household-gas"')) fail("AssetPage.astro: cond43 wiring or household-gas block missing");
      console.log(`kw2 cond43 install: phrases=${c43Total} langs=${Object.keys(byLang43).length} slugs=${Object.keys(bySlug43).length} publishable=false displayable_today=0`);
    }
  // --- Keyword decisions 2026-12-20 guard (section 14) ---
  // Nayf: Muse takes the best decision on the three keyword questions.
  // (1) nasdaq identity = Nasdaq Composite (^IXIC) per catalog.js: only the
  //     10 Composite phrases of the 48 conditional identity candidates are
  //     installed ("_cond48"); 37 Nasdaq-100 + 1 both stay out (a separate
  //     nasdaq-100 slug is a future proposal, not implemented). The two
  //     pre-existing en-us Nasdaq-100 local forms were removed.
  // (2) Parallel/black/free market: never promoted (the page shows no
  //     parallel price; misleading + Egypt compliance risk outweighs
  //     demand). The 15 conditional phrases stay out, no info block
  //     targets them, and the patterns are denylisted in every language
  //     they were found in so harvested tops drop at render. The
  //     2026-12-20 linguistic audit found 44 such phrases already
  //     installed as local forms (43 parallel/free family + 1 en
  //     free-market); all were removed in the same PR that added
  //     section 15, so "none installed" is now literally true.
  // (3) ru/uk/pl/cs/el stay blocked until native review (0/97); the one
  //     Russian conditional phrase stays out.
  // Negative tests below feed synthetic bad rows through the same predicate
  // that validates the installed tables: an installed Nasdaq-100 phrase, an
  // installed parallel-market phrase, or an installed ru phrase must fail.
  {
    const dman = man.layers?.kw_decisions_2026_12_20 ?? {};
    if (dman.publishable !== false) fail("kw-decisions manifest: publishable must stay false until publish");
    if (dman.displayable_today !== 0) fail("kw-decisions manifest: displayable_today must stay 0 until live markers verify");
    if (dman.snippet_only_installed !== 0) fail("kw-decisions manifest: snippet-only phrases must not be installed");
    if (dman.conditional_candidates !== 48 || dman.nasdaq_composite_installed !== 8 || dman.nasdaq_100_excluded !== 38)
      fail("kw-decisions manifest: candidate split must stay 48 = 10 Composite candidates (8 installed after native-review + full-review deletions) + 38 Nasdaq-100/both excluded");
    if (dman.parallel_market_excluded !== 15 || dman.parallel_market_installed !== 0 || dman.parallel_market_removed_installed_2026_12_20 !== 44)
      fail("kw-decisions manifest: parallel-market must stay 15 excluded / 0 installed / 44 removed by linguistic audit");
    if (dman.ru_conditional_excluded !== 1 || dman.blocked_langs_installed !== 0)
      fail("kw-decisions manifest: the Russian conditional phrase must stay excluded and blocked langs uninstalled");
    const catalogSrcD = fs.readFileSync(path.join(root, "../catalog.js"), "utf8");
    if (!catalogSrcD.includes('index("NASDAQ", "nasdaq", "IXIC", "Nasdaq Composite", "^IXIC")'))
      fail("catalog.js: nasdaq identity is no longer Nasdaq Composite ^IXIC — revisit the 2026-12-20 decision before installing phrases");
    for (const pat of ["black market", "parallel market", "free market"])
      if (!(deny["*"] ?? []).includes(pat)) fail(`denylist["*"] missing parallel-market pattern: ${pat}`);
    for (const pat of ["السوق السوداء", "سوق سوداء", "السوق الحر", "سوق حر", "السوق الموازي", "سوق موازي"])
      if (!(deny["ar"] ?? []).includes(pat)) fail(`denylist["ar"] missing parallel-market pattern: ${pat}`);
    // Audit fix 2026-12-22: parallel/black/free patterns plugged in every
    // installed language that lacked them (ar free-market and hi parallel
    // phrases were installed; ur/fa/bn/ja template phrases likewise).
    const PARALLEL_REQUIRED14 = {
      hi: ["समानांतर बाजार", "काला बाजार", "मुक्त बाजार"],
      ur: ["متوازی مارکیٹ", "کالا بازار", "آزاد مارکیٹ"],
      fa: ["بازار موازی", "بازار سیاه", "بازار آزاد"],
      bn: ["সমান্তরাল বাজার", "কালোবাজার", "মুক্ত বাজার"],
      ja: ["並行市場", "闇市場", "自由市場"],
      ko: ["병행시장", "암시장", "자유시장"],
      zh: ["自由市场"], tr: ["paralel piyasa", "kara borsa"],
      id: ["pasar bebas"], ms: ["pasaran selari", "pasaran gelap", "pasaran bebas"],
      vi: ["thị trường song song", "chợ đen", "thị trường tự do"],
      th: ["ตลาดคู่ขนาน", "ตลาดมืด", "ตลาดเสรี"],
      de: ["parallelmarkt", "schwarzmarkt", "freier markt"],
      it: ["mercato parallelo", "mercato nero", "mercato libero"],
      nl: ["parallelle markt", "zwarte markt", "vrije markt"],
      es: ["mercado libre"], fr: ["marché libre"], pt: ["mercado livre"],
    };
    for (const [lang, pats] of Object.entries(PARALLEL_REQUIRED14))
      for (const pat of pats)
        if (!(deny[lang] ?? []).includes(pat)) fail(`denylist[${lang}] missing parallel-market pattern: ${pat}`);
    const blockedD = new Set(man.blocked_langs_until_native_for_surfaces ?? []);
    const N100 = /nasdaq[-\s]?100|ناسداك\s*100|\bndx\b|\bnq\s*100\b/i;
    const PARALLEL = /السوق السوداء|سوق سوداء|السوق الموازية|سوق موازية|السوق الموازي|سوق موازي|السوق الحر|سوق حر|الموازي|black market|parallel market|free market|mercado paralelo|mercado negro|mercado libre|marché parallèle|marché noir|marché libre|mercado livre|pasar paralel|pasar gelap|pasar bebas|serbest piyasa|karaborsa|kara borsa|paralel piyasa|平行市场|黑市|自由市场|párhuzamos piac|fekete piac|პარალელური ბაზრის|შავი ბაზარი|piață paralelă|piață neagră|rinnakkaismarkkina|musta pörssi|paralelni tržišni|crno tržište|tregu paralel|tregu i zi|समानांतर बाजार|समानांतर बाज़ार|काला बाजार|काला बाज़ार|मुक्त बाजार|متوازی مارکیٹ|کالا بازار|آزاد مارکیٹ|بازار موازی|بازار سیاه|بازار آزاد|সমান্তরাল বাজার|কালোবাজার|মুক্ত বাজার|並行市場|闇市場|自由市場|병행시장|암시장|자유시장|pasaran selari|pasaran gelap|pasaran bebas|thị trường song song|chợ đen|thị trường tự do|ตลาดคู่ขนาน|ตลาดมืด|ตลาดเสรี|parallelmarkt|schwarzmarkt|freier markt|mercato parallelo|mercato nero|mercato libero|parallelle markt|zwarte markt|vrije markt/i;
    // Returns a violation reason or null. Used for installed rows AND the
    // synthetic negative tests, so the tests exercise the real predicate.
    const kwDecisionViolation = (lang, slug, phrase, intent) => {
      if (blockedD.has(lang)) return `blocked language ${lang} installed before native review`;
      if (intent === "parallel-market" || PARALLEL.test(phrase)) return `parallel-market phrase installed: ${phrase}`;
      if (slug === "nasdaq" && (intent === "nasdaq-100" || intent === "nasdaq-both" || N100.test(phrase)))
        return `Nasdaq-100 phrase installed on the Composite page: ${phrase}`;
      return null;
    };
    // Negative tests (synthetic): each must be rejected.
    for (const [label, lang, slug, phrase, intent] of [
      ["nasdaq-100 intent", "en", "nasdaq", "Nasdaq-100 price today", "nasdaq-100"],
      ["nasdaq-100 phrase under a benign intent", "ar", "nasdaq", "مؤشر ناسداك 100 اليوم", "price-today"],
      ["parallel-market intent", "ar", "usd-egp", "سعر الدولار في السوق السوداء اليوم", "parallel-market"],
      ["parallel-market phrase under a benign intent", "en", "usd-egp", "dollar black market price today", "price-today"],
      ["parallel-market phrase in Spanish", "es", "aud-usd", "AUD/USD mercado paralelo", "price-today"],
      ["free-market phrase in Turkish", "tr", "usd-try", "USD/TRY serbest piyasa kuru", "price-today"],
      ["free-market phrase in Arabic", "ar", "urea", "سعر طن اليوريا في السوق الحر مقابل شيكارة الجمعية المدعمة في مصر", "price-today"],
      ["parallel-market phrase in Hindi", "hi", "usd-try", "भारत में USD/TRY आधिकारिक बनाम बैंक और समानांतर बाजार दर तुर्की लीरा", "price-today"],
      ["black-market phrase in Hindi", "hi", "usd-inr", "डॉलर काला बाजार दर आज", "price-today"],
      ["parallel-market phrase in Urdu", "ur", "usd-try", "پاکستان میں USD/TRY سرکاری بمقابلہ بینک اور متوازی مارکیٹ ریٹ", "price-today"],
      ["free-market phrase in Persian", "fa", "eur-usd", "نرخ EUR/USD در ایران رسمی در برابر بانک و بازار آزاد", "price-today"],
      ["parallel-market phrase in Bengali", "bn", "aud-usd", "বাংলাদেশে AUD/USD সরকারি বনাম ব্যাংক ও সমান্তরাল বাজার হার", "price-today"],
      ["parallel-market phrase in Japanese", "ja", "usd-jpy", "日本の USD/JPY 公式と銀行と並行市場レート", "price-today"],
      ["ru blocked language", "ru", "nasdaq", "Nasdaq Composite", "nasdaq-composite"],
      ["uk blocked language", "uk", "gold", "ціна золота", "price-today"],
    ]) if (!kwDecisionViolation(lang, slug, phrase, intent))
      fail(`kw-decisions negative test not rejected (${label}): ${phrase}`);
    // Scan every installed table with the same predicate.
    for (const [combo, bySlug] of Object.entries(forms)) {
      if (combo.startsWith("_")) continue;
      const lang = combo.split("-")[0];
      for (const [slug, arr] of Object.entries(bySlug)) for (const phrase of arr) {
        // Combo local forms predate the blocked-lang install rule (SKIP is
        // empty); the three decisions still bind their phrases.
        const v = kwDecisionViolation(lang, slug, phrase, null);
        if (v && !v.startsWith("blocked language")) fail(`local-forms ${combo}/${slug}: ${v}`);
      }
    }
    for (const table of ["_phase3", "_phase3b", "_cond43", "_cond48"])
      for (const [lang, bySlugT] of Object.entries(forms[table] ?? {}))
        for (const [slug, rows] of Object.entries(bySlugT)) for (const row of rows) {
          const v = kwDecisionViolation(lang, slug, row[0], row[1]);
          if (v) fail(`${table} ${lang}/${slug}: ${v}`);
        }
    // Positive validation of _cond48, mirroring cond43.
    const c48 = forms["_cond48"];
    if (!c48 || typeof c48 !== "object" || !Object.keys(c48).length) fail("local-forms: _cond48 missing or empty (kw-decisions guard not exercised)");
    else {
      const cited48 = new Map();
      for (const f of fs.readdirSync(recDir).filter((x) => x.endsWith(".json"))) {
        let rec; try { rec = JSON.parse(read(`src/data/kw2/records/${f}`)); } catch { continue; }
        for (const e of rec.cond48 ?? []) {
          if (!e.citation || !/^https?:\/\//.test(e.citation)) fail(`records/${f}: cond48 phrase without citation (${e.lang}): ${e.form}`);
          const key = `${e.lang}|${normS(e.form ?? "")}`;
          if (!cited48.has(rec.slug)) cited48.set(rec.slug, new Map());
          if (cited48.get(rec.slug).has(key)) fail(`records/${f}: duplicate cond48 citation (${e.lang}): ${e.form}`);
          cited48.get(rec.slug).set(key, e);
        }
      }
      let c48Total = 0; const byLang48 = {}, bySlug48 = {}, byIntent48 = {};
      const wired48 = new Set();
      for (const [lang, bySlugC] of Object.entries(c48)) {
        if (!langCodes.includes(lang)) fail(`_cond48: language ${lang} not registered`);
        for (const [slug, rows] of Object.entries(bySlugC)) {
          if (slug !== "nasdaq") fail(`_cond48 ${lang}/${slug}: only nasdaq Composite phrases belong to this decision`);
          const prior = (forms["_phase3"]?.[lang]?.[slug]?.length ?? 0) + (forms["_cond43"]?.[lang]?.[slug]?.length ?? 0);
          if (!Array.isArray(rows) || !rows.length || rows.length + prior > 3) { fail(`_cond48 ${lang}/${slug}: ${rows?.length} phrases + ${prior} phase3/cond43 exceeds combined cap 3`); continue; }
          const seen48 = new Set([
            ...(forms["_phase3"]?.[lang]?.[slug] ?? []), ...(forms["_cond43"]?.[lang]?.[slug] ?? []),
          ].map((r) => normS(r[0])));
          for (const [combo, bySlugF] of Object.entries(forms)) {
            if (combo.startsWith("_") || combo.split("-")[0] !== lang) continue;
            for (const ph of bySlugF[slug] ?? []) seen48.add(normS(ph));
          }
          const expectedAnchor = lang === "ar" || lang === "en" ? "nasdaq-identity" : "specs";
          for (const row of rows) {
            if (!Array.isArray(row) || row.length !== 3 || row.some((x) => typeof x !== "string" || !x)) { fail(`_cond48 ${lang}/${slug}: row is not [phrase, intent, anchor]: ${JSON.stringify(row)}`); continue; }
            const [phrase, intent, anchor] = row;
            c48Total++; byLang48[lang] = (byLang48[lang] ?? 0) + 1; bySlug48[slug] = (bySlug48[slug] ?? 0) + 1; byIntent48[intent] = (byIntent48[intent] ?? 0) + 1;
            if (intent !== "nasdaq-composite") fail(`_cond48 ${lang}/${slug}: intent ${intent} is not nasdaq-composite: ${phrase}`);
            if (anchor !== expectedAnchor) fail(`_cond48 ${lang}/${slug}: anchor ${anchor} does not answer the identity intent (expected ${expectedAnchor}): ${phrase}`);
            if (deniedHitScoped(lang, phrase, slug)) fail(`_cond48 ${lang}/${slug}: denylisted phrase installed: ${phrase}`);
            if (phrase.length > 90 || phrase.split(/\s+/).length > 12 || phrase.includes("|")) fail(`_cond48 ${lang}/${slug}: phrase too long or title fragment: ${phrase}`);
            const n = normS(phrase);
            if (seen48.has(n)) fail(`_cond48 ${lang}/${slug}: duplicate vs phase3/cond43/local-forms "${phrase}"`);
            seen48.add(n);
            const cit = cited48.get(slug)?.get(`${lang}|${n}`);
            if (!cit) fail(`_cond48 ${lang}/${slug}: no citation in records/${slug}.json cond48: ${phrase}`);
            else {
              if (cit.intent !== intent || cit.anchor !== anchor) fail(`_cond48 ${lang}/${slug}: record citation intent/anchor mismatch for: ${phrase}`);
              wired48.add(`${slug}|${lang}|${n}`);
            }
          }
        }
      }
      for (const [slug, m] of cited48) for (const [key, e] of m)
        if (!wired48.has(`${slug}|${key}`)) fail(`records/${slug}.json: cond48 citation declared but not wired in _cond48 (${e.lang}): ${e.form}`);
      const eq48 = (label, actual, expected) => { for (const k of new Set([...Object.keys(actual), ...Object.keys(expected ?? {})])) if ((actual[k] ?? 0) !== (expected?.[k] ?? 0)) fail(`kw-decisions manifest: ${label}[${k}] drift (manifest ${expected?.[k] ?? 0} vs actual ${actual[k] ?? 0})`); };
      if (c48Total !== 8) fail(`_cond48: installed phrases ${c48Total}, expected 8 after native-review + full-review deletions`);
      if (dman.phrases !== c48Total) fail(`kw-decisions manifest: phrases drift (manifest ${dman.phrases} vs actual ${c48Total})`);
      eq48("by_lang", byLang48, dman.by_lang);
      eq48("by_slug", bySlug48, dman.by_slug);
      eq48("by_intent", byIntent48, dman.by_intent);
      if (!kw2.includes('forms["_cond48"]') || !kw2.includes("cond48For")) fail("kw2.ts: cond48For accessor missing");
      if (!page.includes("cond48For") || !page.includes('id="nasdaq-identity"')) fail("AssetPage.astro: cond48 wiring or nasdaq-identity block missing");
      console.log(`kw2 kw-decisions 2026-12-20: cond48 phrases=${c48Total} langs=${Object.keys(byLang48).length} nasdaq100_excluded=38 parallel_excluded=15 ru_excluded=1 negative_tests=15 publishable=false displayable_today=0`);
    }
  }
  // --- Linguistic guard (section 15, 2026-12-20) ---
  // Automated audit of every installed evidenced phrase (local-forms +
  // _phase3 + _cond43 + _cond48 + any future _phaseNN/_condNN table,
  // discovered by key prefix so a new install cannot slip past). No
  // native-speaker claim (native review stays 0/97): script, lexicon and
  // structure heuristics only. 5 FAIL rules re-prove the 60 confirmed
  // defects removed in this PR cannot return; 4 WARN rules print the
  // suspected classes (121 at audit time) without failing, pending
  // human/native review. Negative tests feed synthetic rows through the
  // same predicate that validates the installed tables.
  {
    const REQUIRED15 = {
      "*": ["black market", "parallel market", "free market"],
      ar: ["السوق السوداء", "سوق سوداء", "الموازي", "سعر مستهدف", "السوق الحر", "سوق حر", "السوق الموازي"],
      hi: ["समानांतर बाजार", "काला बाजार", "मुक्त बाजार"],
      ur: ["متوازی مارکیٹ", "کالا بازار", "آزاد مارکیٹ"],
      fa: ["بازار موازی", "بازار سیاه", "بازار آزاد"],
      bn: ["সমান্তরাল বাজার", "কালোবাজার", "মুক্ত বাজার"],
      ja: ["並行市場", "闇市場", "自由市場"],
      ko: ["병행시장", "암시장", "자유시장"],
      ms: ["pasaran selari", "pasaran gelap", "pasaran bebas"],
      vi: ["thị trường song song", "chợ đen", "thị trường tự do"],
      th: ["ตลาดคู่ขนาน", "ตลาดมืด", "ตลาดเสรี"],
      de: ["parallelmarkt", "schwarzmarkt", "freier markt"],
      it: ["mercato parallelo", "mercato nero", "mercato libero"],
      nl: ["parallelle markt", "zwarte markt", "vrije markt"],
      es: ["mercado paralelo", "mercado negro", "precio objetivo"],
      fr: ["marché parallèle", "marché noir", "prix cible"],
      pt: ["mercado paralelo", "mercado negro", "preço alvo"],
      id: ["pasar paralel", "pasar gelap"],
      tr: ["serbest piyasa", "karaborsa", "hedef fiyat"],
      zh: ["平行市场", "黑市", "目标价"],
      hu: ["párhuzamos piac", "fekete piac"],
      ka: ["პარალელური ბაზრის", "შავი ბაზარი"],
      ro: ["piață paralelă", "piață neagră"],
      fi: ["rinnakkaismarkkina", "musta pörssi"],
      hr: ["paralelni tržišni", "crno tržište"],
      sq: ["tregu paralel", "tregu i zi"],
      de: ["zielkurs"], ja: ["目標株価"], ko: ["목표주가"],
    };
    for (const [lang, pats] of Object.entries(REQUIRED15))
      for (const pat of pats)
        if (!(deny[lang] ?? []).includes(pat)) fail(`linguistic guard: denylist[${lang}] missing required pattern: ${pat}`);
    const PAIRS15 = { "eur-usd": ["EUR", "USD"], "usd-egp": ["USD", "EGP"], "aud-usd": ["AUD", "USD"], "gbp-usd": ["GBP", "USD"], "usd-cad": ["USD", "CAD"], "usd-chf": ["USD", "CHF"], "usd-cny": ["USD", "CNY"], "usd-inr": ["USD", "INR"], "usd-jpy": ["USD", "JPY"], "usd-sar": ["USD", "SAR"], "usd-try": ["USD", "TRY"], "eur-gbp": ["EUR", "GBP"], "eur-jpy": ["EUR", "JPY"], "nzd-usd": ["NZD", "USD"] };
    const CUR_NAMES15 = {
      USD: ["dollar", "dólar", "dolar", "الدولار", "دولار", "달러", "ドル", "डॉलर", "ডলার", "ดอลลาร์", "đô la", "dalar", "دلار", "ڈالر"],
      EUR: ["euro", "اليورو", "يورو", "यूरो", "ইউরো", "ユーロ", "유로", "ยูโร"],
      GBP: ["pound sterling", "libra esterlina", "livre sterling", "الجنيه الإسترليني", "إسترليني", "sterling"],
      JPY: ["yen", "iene", "الين الياباني", "ين ياباني", "येन", "ইয়েন", "円", "엔", "เยน", "yên nhật"],
      EGP: ["egyptian pound", "الجنيه المصري", "جنيه مصري"],
      SAR: ["saudi riyal", "الريال السعودي", "ريال سعودي", "riyal na saudiyya"],
      TRY: ["turkish lira", "lira turca", "livre turque", "lira turki", "türk lirası", "الليرة التركية", "ليرة تركية", "لیر ترکیه"],
      INR: ["rupee", "rupia", "الروبية الهندية", "روبية", "रुपया", "রুপি"],
      CNY: ["yuan", "renminbi", "اليوان الصيني", "يوان", "یوآن", "人民币", "위안"],
      CAD: ["canadian dollar", "dólar canadiense", "dólar canadense", "dollar canadien", "الدولار الكندي", "đô la canada", "dolar kanada"],
      CHF: ["swiss franc", "franco suizo", "franco suíço", "franc suisse", "الفرنك السويسري", "franc thụy"],
      AUD: ["australian dollar", "dólar australiano", "الدولار الأسترالي"],
      NZD: ["new zealand dollar", "dólar neozelandés", "الدولار النيوزيلندي"],
    };
    const EXPECTED15 = {
      ar: ["Arabic"], ur: ["Arabic"], fa: ["Arabic"], ps: ["Arabic"], ckb: ["Arabic"], bal: ["Arabic"], sd: ["Arabic"],
      hi: ["Devanagari"], mr: ["Devanagari"], ne: ["Devanagari"], bn: ["Bengali"], as: ["Bengali"], pa: ["Gurmukhi"],
      gu: ["Gujarati"], or: ["Odia"], ta: ["Tamil"], te: ["Telugu"], kn: ["Kannada"], ml: ["Malayalam"], si: ["Sinhala"],
      th: ["Thai"], lo: ["Lao"], km: ["Khmer"], my: ["Myanmar"], am: ["Ethiopic"], ti: ["Ethiopic"], he: ["Hebrew"],
      hy: ["Armenian"], ka: ["Georgian"], el: ["Greek"], zh: ["Han"], ja: ["Han", "Hiragana", "Katakana"], ko: ["Hangul"],
      ru: ["Cyrillic"], uk: ["Cyrillic"], bg: ["Cyrillic"], mk: ["Cyrillic"], kk: ["Cyrillic"], ky: ["Cyrillic"],
      tg: ["Cyrillic"], mn: ["Cyrillic"], tt: ["Cyrillic"], sr: ["Latin", "Cyrillic"],
    };
    const DISTINCTIVE15 = { ar: "ٹڈڑےھگچپژڤ", fa: "ٹڈڑےھة", bn: "ৰৱ", uk: "ыэъё", ru: "іїєґ", bg: "ыэёіїєґђћџ", sr: "ыэёіїєґ", mn: "іїєґђћџ", tg: "ыэъёіїєґ", zh: "ぁぃぅぇぉっゃゅょゎァィゥェォッャュョヮ" };
    const scriptOf15 = (ch) => {
      const o = ch.codePointAt(0);
      if (o < 0x250 && /\p{L}/u.test(ch)) return "Latin";
      const ranges = [[0x400, 0x4ff, "Cyrillic"], [0x370, 0x3ff, "Greek"], [0x590, 0x5ff, "Hebrew"], [0x600, 0x6ff, "Arabic"], [0x750, 0x77f, "Arabic"], [0x8a0, 0x8ff, "Arabic"], [0xfb50, 0xfdff, "Arabic"], [0xfe70, 0xfeff, "Arabic"], [0x900, 0x97f, "Devanagari"], [0x980, 0x9ff, "Bengali"], [0xa00, 0xa7f, "Gurmukhi"], [0xa80, 0xaff, "Gujarati"], [0xb00, 0xb7f, "Odia"], [0xb80, 0xbff, "Tamil"], [0xc00, 0xc7f, "Telugu"], [0xc80, 0xcff, "Kannada"], [0xd00, 0xd7f, "Malayalam"], [0xd80, 0xdff, "Sinhala"], [0xe00, 0xe7f, "Thai"], [0xe80, 0xeff, "Lao"], [0x1000, 0x109f, "Myanmar"], [0x10a0, 0x10ff, "Georgian"], [0x1100, 0x11ff, "Hangul"], [0x1200, 0x137f, "Ethiopic"], [0x1780, 0x17ff, "Khmer"], [0x3040, 0x309f, "Hiragana"], [0x30a0, 0x30ff, "Katakana"], [0x4e00, 0x9fff, "Han"], [0x3400, 0x4dbf, "Han"], [0xac00, 0xd7af, "Hangul"], [0x531, 0x58f, "Armenian"], [0x1e00, 0x1eff, "Latin"]];
      for (const [a, b, s] of ranges) if (a <= o && o <= b) return s;
      return /\p{L}/u.test(ch) ? "Other" : null;
    };
    // Separator-unifying normalization that KEEPS combining marks, so
    // आज/आजा stay distinct while xrp/vnd == xrp vnd == xrp-vnd.
    const norm15 = (s) => String(s).toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, " ").replace(/\s+/g, " ").trim();
    const BROKEN15 = /[■□●◆▶_~^`<>\\]|�|^\[[^\]]{1,12}\]|\{[^}]*\}|%[sd]|https?:\/\/|www\.|<[a-z/]/;
    // Returns a FAIL rule id or null. cellPhrases = other phrases in the
    // same (layer, combo/lang, slug) cell, for the duplicate rule.
    const linguisticViolation = (lang, slug, phrase, cellPhrases = []) => {
      if (deniedHitScoped(lang, phrase, slug)) return "rule1-denylist";
      const pair = PAIRS15[slug];
      if (pair) {
        const [a, b] = pair, low = phrase.toLowerCase();
        if (new RegExp(`\\b${b}\\s*[/\\-–]\\s*${a}\\b`, "i").test(phrase) || new RegExp(`\\b${b}\\s+(to|vs\\.?|against)\\s+${a}\\b`, "i").test(phrase)) return "rule2-pair-code";
        const pos = (code) => { const ps = (CUR_NAMES15[code] ?? []).filter((n) => low.includes(n)).map((n) => low.indexOf(n)); return ps.length ? Math.min(...ps) : null; };
        const pa = pos(a), pb = pos(b);
        if (pa !== null && pb !== null && pb < pa) {
          const between = low.slice(pb, pa);
          if (["مقابل", "بمقابلہ", " to ", " vs", "against", "contra", "versus", "karşı", " a ", " en ", " para ", " ke ", " zu ", " naar ", " sang ", "إلى", " به ", " zuwa ", "兑", "対", "frente a", "dönüş"].some((m) => between.includes(m))) return "rule2-pair-name";
        }
      }
      if (BROKEN15.test(phrase)) return "rule3-broken";
      const n = norm15(phrase);
      if (cellPhrases.some((p) => norm15(p) === n)) return "rule4-duplicate";
      const exp = EXPECTED15[lang];
      for (const ch of phrase) {
        const s = scriptOf15(ch);
        if (!s || s === "Other") continue;
        if (exp ? (s !== "Latin" && !exp.includes(s)) : s !== "Latin") return "rule5-script";
      }
      if ([...phrase].some((ch) => (DISTINCTIVE15[lang] ?? "").includes(ch))) return "rule5-distinctive";
      return null;
    };
    // Negative tests: reintroducing any removed defect class must FAIL;
    // the gold forecast exception and mark/currency distinctions must pass.
    const NEG15 = [
      ["N1 parallel es", "es", "aud-usd", "AUD/USD mercado paralelo", [], true],
      ["N1b free tr", "tr", "usd-try", "Türkiye'de USD/TRY serbest piyasa kuru", [], true],
      ["N1c free en", "en", "usd-try", "USD TRY free market rate", [], true],
      ["N1d free ar", "ar", "urea", "سعر طن اليوريا في السوق الحر في مصر", [], true],
      ["N1e parallel hi", "hi", "usd-try", "भारत में समानांतर बाजार दर", [], true],
      ["N1f black hi", "hi", "usd-inr", "डॉलर काला बाजार दर", [], true],
      ["N1g parallel ur", "ur", "aud-usd", "متوازی مارکیٹ ریٹ", [], true],
      ["N1h free fa", "fa", "aud-usd", "نرخ در بازار آزاد", [], true],
      ["N1i parallel bn", "bn", "aud-usd", "সমান্তরাল বাজার হার", [], true],
      ["N1j parallel ja", "ja", "usd-jpy", "並行市場レート", [], true],
      ["N2 target pt", "pt", "bovespa", "ibovespa preço alvo 2027", [], true],
      ["N2b target ar", "ar", "bovespa", "سعر مستهدف للمؤشر", [], true],
      ["N3 pair code hi", "hi", "eur-usd", "USD/EUR का चार्ट", [], true],
      ["N4 pair name en", "en", "usd-try", "Turkish Lira to US dollar USD/TRY", [], true],
      ["N5 broken ja", "ja", "silver", "■ 銀 買取価格", [], true],
      ["N5b bracket ko", "ko", "corn", "[자료 2] 옥수수 선물 가격 추이", [], true],
      ["N6 underscore zh", "zh", "bitcoin", "价格_多少钱", [], true],
      ["N7 duplicate vi", "vi", "xrp", "giá xrp vnd", ["giá xrp/vnd"], true],
      ["N8 script ar", "ar", "gold", "цена золота", [], true],
      ["N9 gold forecast exception", "en", "gold", "gold price prediction", [], false],
      ["N9b gold target exception", "pt", "gold", "ouro preço alvo", [], false],
      ["N10 sound ar", "ar", "gold", "سعر الذهب اليوم بالمصنعية", [], false],
      ["N11 marks kept hi", "hi", "tron", "ट्रॉन आजा", ["ट्रॉन आज"], false],
      ["N12 currency differs en", "en", "cardano", "cardano price usd", ["cardano price aud"], false],
    ];
    for (const [label, lang, slug, phrase, cell, mustFail] of NEG15) {
      const v = linguisticViolation(lang, slug, phrase, cell);
      if (mustFail && !v) fail(`linguistic guard negative test not rejected (${label}): ${phrase}`);
      if (!mustFail && v) fail(`linguistic guard negative test wrongly rejected (${label}, ${v}): ${phrase}`);
    }
    // Collect every installed row, future tables included.
    const rows15 = [];
    for (const [combo, bySlug] of Object.entries(forms)) {
      if (combo.startsWith("_")) continue;
      for (const [slug, arr] of Object.entries(bySlug)) if (Array.isArray(arr)) for (const phrase of arr) rows15.push({ layer: "local-forms", cell: combo, lang: combo.split("-")[0], slug, phrase });
    }
    for (const key of Object.keys(forms).filter((k) => /^_(phase|cond)/.test(k)))
      for (const [lang, bySlug] of Object.entries(forms[key] ?? {}))
        for (const [slug, arr] of Object.entries(bySlug)) if (Array.isArray(arr)) for (const row of arr) if (Array.isArray(row) && typeof row[0] === "string") rows15.push({ layer: key, cell: lang, lang, slug, phrase: row[0] });
    if (!rows15.length) fail("linguistic guard: no installed phrases examined (guard not exercised)");
    const cells15 = new Map();
    for (const r of rows15) {
      const k = `${r.layer}|${r.cell}|${r.slug}`;
      if (!cells15.has(k)) cells15.set(k, []);
      cells15.get(k).push(r);
    }
    let fail15 = 0;
    for (const cellRows of cells15.values())
      cellRows.forEach((r, i) => {
        const v = linguisticViolation(r.lang, r.slug, r.phrase, cellRows.slice(0, i).map((x) => x.phrase));
        if (v) { fail15++; fail(`linguistic guard ${v} ${r.layer} ${r.cell}/${r.slug}: ${r.phrase}`); }
      });
    // WARN rules (printed, never failing): suspected classes awaiting
    // human/native review; an allowlist entry needs a documented source.
    const warn15 = { latinOnlyNonLatin: 0, nearDuplicate: 0, englishLeak: 0, staleOrTitle: 0 };
    const EN_LEAK15 = ["today", "price", "prices", "exchange rate", "calculator", "how much", "buy", "sell", "history", "news", "rate", "rates", "market", "near me", "stock", "share price", "gold rate"];
    const LATIN_OK15 = { tr: "çğışöüâîû", az: "çəğışöü", vi: "àáâãèéêìíòóôõùúýăđơưạảấầẩẫậắằẳẵặẹẻẽếềểễệỉịọỏốồổỗộớờởỡợụủứừửữựỳỵỷỹ", ro: "ăâîșțşţ", pl: "ąćęłńóśźż", cs: "áčďéěíňóřšťúůýž", sk: "áäčďéíĺľňóôŕšťúýž", hr: "čćđšž", sl: "čšž", hu: "áéíóöőúüű", lt: "ąčęėįšųūž", lv: "āčēģīķļņūžš", et: "äöüõšž", fi: "äöå", sv: "äöåé", da: "æøåé", no: "æøåé", de: "äöüßé", fr: "àâçéèêëîïôùûüÿæœ", es: "áéíóúüñ", pt: "áàâãçéêíóôõú", it: "àèéìòù", nl: "ëïéè", ca: "àçèéíïòóúü·", sq: "çë", fil: "ñ", ht: "àèò", ku: "çêîşû", tk: "äňöşüýž", en: "éè" };
    const FOREIGN_LATIN15 = "ıəșțłżźřůőűþðæøåäöüßñçşğâêîôûàèùăđơưąćęłńśźżčďěňšťžľĺŕäôőűąęėįųūāēģīķļņõàáâãéêíóôõúýÿæœëï";
    const year15 = new Date().getFullYear();
    for (const r of rows15) {
      const exp = EXPECTED15[r.lang];
      if (exp && ![...r.phrase].some((ch) => exp.includes(scriptOf15(ch))) && (r.phrase.match(/[A-Za-z]{2,}/g) ?? []).length >= 2) warn15.latinOnlyNonLatin++;
      if (r.lang !== "en" && r.lang !== "fil" && EN_LEAK15.some((w) => new RegExp(`\\b${w.replace(/ /g, "\\s+")}\\b`, "i").test(r.phrase))) warn15.englishLeak++;
      const stale = [...r.phrase.matchAll(/\b(20\d{2})\b/g)].some((m) => Number(m[1]) < year15);
      const foreignLatin = LATIN_OK15[r.lang] !== undefined && [...r.phrase.toLowerCase()].some((ch) => FOREIGN_LATIN15.includes(ch) && !LATIN_OK15[r.lang].includes(ch));
      if (stale || /[:·•|]\s*$/.test(r.phrase) || /[·•|]/.test(r.phrase) || foreignLatin) warn15.staleOrTitle++;
    }
    for (const cellRows of cells15.values())
      for (let i = 0; i < cellRows.length; i++) for (let j = i + 1; j < cellRows.length; j++) {
        const A = new Set(norm15(cellRows[i].phrase).split(" ").filter(Boolean));
        const B = new Set(norm15(cellRows[j].phrase).split(" ").filter(Boolean));
        const inter = [...A].filter((t) => B.has(t)).length;
        const jac = inter / (A.size + B.size - inter || 1);
        if (jac < 0.85) continue;
        const nums = (s) => (s.match(/\d+(?:\.\d+)?/g) ?? []).join(",");
        const curs = (s) => (s.toUpperCase().match(/\b[A-Z]{3}\b/g) ?? []).sort().join(",");
        if (nums(cellRows[i].phrase) !== nums(cellRows[j].phrase) || curs(cellRows[i].phrase) !== curs(cellRows[j].phrase)) continue;
        warn15.nearDuplicate++;
      }
    const warnTotal15 = Object.values(warn15).reduce((n, v) => n + v, 0);
    console.log(`kw2 linguistic guard: examined=${rows15.length} fail=${fail15} warn=${warnTotal15} (latinOnly=${warn15.latinOnlyNonLatin} nearDup=${warn15.nearDuplicate} enLeak=${warn15.englishLeak} staleTitle=${warn15.staleOrTitle}) negative_tests=${NEG15.length}`);
  }
  // Negative guard: staged surfaces data/accessor still banned — Phase 3
  // installed intent phrases into the existing Popular block, it did not
  // open the staged faq/calculator/alerts surfaces.
  if ("surfaces" in forms || "_surfaces" in forms) fail("local-forms: surfaces/_surfaces key present before the surfaces-opening PR (unguarded staged data)");
  if (kw2.includes("surfacesFor")) fail("kw2.ts: surfacesFor accessor present before the surfaces-opening PR");
  if (page.includes("surfacesFor")) fail("AssetPage.astro: surfacesFor present before the surfaces-opening PR");
}

// --- Suspects121 re-verification guard (section 16, 2026-12-21) ---
// Deeper re-verification of the 121 suspected rows section 15 left as
// WARN: 78 sound documented, 21 unresolved (both untouched), 22 confirmed
// defects — 9 already removed 2026-12-20 (verified absent), 13 new:
// 5 heading artifacts fixed in place (trailing colon x3, "· Live",
// trailing repeated ticker), 8 removed ("price today + language-name"
// template x2, Swedish prissänkning in Danish, TSX Venture entity
// collision, Hindi train/snake collisions, BNBR stock under bnb), plus
// 7 same-cell collisions outside the 121 (hi tron train x4 extra,
// hi xrp snake x1 extra, fr lvmh fashion-prize x2). Examined
// 4,337 -> 4,322. No native-speaker claim (native review stays 0/97).
// The predicate below is slug/lang-scoped where a broad pattern would
// break sound phrases: mid-phrase colons and mid-phrase repeated
// tickers (es/nl/tr xrp titles, outside the confirmed 13) stay WARN
// territory, only the trailing heading forms FAIL.
{
  const REQUIRED16 = {
    da: ["prissänkning"], en: ["tsx venture"], hi: ["ट्रेन", "सांप"],
    id: ["bnbr"], fr: ["lvmh gagnant", "jeunes créateurs"],
    de: ["price today deutsch", "· live"], zh: ["price today 中文"],
  };
  for (const [lang, pats] of Object.entries(REQUIRED16))
    for (const pat of pats)
      if (!(deny[lang] ?? []).includes(pat)) fail(`suspects121 guard: denylist[${lang}] missing required pattern: ${pat}`);
  const LANG_NAME16 = /(?:^|\s)price today\s+(deutsch|中文|english|español|français|português|italiano|nederlands|polski|русский|日本語|한국어|العربية|हिन्दी|bahasa(?:\s+indonesia)?|türkçe|svenska|dansk|norsk|suomi|čeština|magyar|română|ελληνικά|українська|tiếng việt|ไทย)\s*$/i;
  const suspectsViolation = (lang, slug, phrase) => {
    if (/:\s*$/.test(phrase)) return "rule1-trailing-colon-heading";
    if (phrase.includes("·")) return "rule2-middot-heading";
    if (/\b([A-Za-z]{2,6})\s*\(\1\)\s*$/.test(phrase)) return "rule3-trailing-repeated-ticker";
    if (LANG_NAME16.test(phrase)) return "rule4-price-today-language-template";
    if (slug === "tsx" && /\btsx venture\b/i.test(phrase)) return "rule5-entity-tsx-venture";
    if ((slug === "tron" || slug === "xrp") && (phrase.includes("ट्रेन") || phrase.includes("सांप"))) return "rule6-entity-hindi-train-snake";
    if (slug === "bnb" && /\bbnbr\b/i.test(phrase)) return "rule7-entity-bnbr";
    if (slug === "lvmh" && lang === "fr" && (/lvmh gagnant/i.test(phrase) || /jeunes créateurs/i.test(phrase))) return "rule8-entity-lvmh-fashion-prize";
    if (lang === "da" && phrase.toLowerCase().includes("prissänkning")) return "rule9-swedish-in-danish";
    return null;
  };
  const NEG16 = [
    ["S1 trailing colon nl", "nl", "gold", "Goudprijzen per karaat vergelijken:", true],
    ["S1b trailing colon pt", "pt", "silver", "Gráfico ao vivo do preço da prata:", true],
    ["S2 middot de", "de", "platinum", "Platin-Spotpreis · Live", true],
    ["S3 trailing ticker vi", "vi", "xrp", "Lịch sử giá XRP (XRP)", true],
    ["S4 template de", "de", "beef", "Rindfleisch price today deutsch", true],
    ["S4b template zh", "zh", "chicken", "鸡肉 price today 中文", true],
    ["S5 tsx venture", "en", "tsx", "s&p tsx venture composite index price", true],
    ["S6 train hi tron", "hi", "tron", "ट्रेन आजा", true],
    ["S6b snake hi xrp", "hi", "xrp", "सांप आज", true],
    ["S7 bnbr id", "id", "bnb", "harga bnbr hari ini", true],
    ["S8 lvmh prize fr", "fr", "lvmh", "prix lvmh jeunes créateurs", true],
    ["S9 swedish da", "da", "novo-nordisk", "novo nordisk prissänkning", true],
    ["S10 fixed colon nl", "nl", "gold", "Goudprijzen per karaat vergelijken", false],
    ["S11 fixed middot de", "de", "platinum", "Platin-Spotpreis", false],
    ["S12 fixed ticker vi", "vi", "xrp", "Lịch sử giá XRP", false],
    ["S13 sound tsx composite", "en", "tsx", "s&p tsx composite index price", false],
    ["S14 sound bnb id", "id", "bnb", "harga bnb hari ini", false],
    ["S15 sound tron hi", "hi", "tron", "ट्रॉन की कीमत", false],
    ["S16 sound xrp hi", "hi", "xrp", "xrp price inr आज", false],
    ["S17 sound lvmh fr", "fr", "lvmh", "prix lvmh action", false],
    ["S18 sound danish æ", "da", "novo-nordisk", "novo nordisk prissætning", false],
    ["S19 sound price today en", "en", "gold", "gold price today 22 carat", false],
    ["S20 mid colon sound", "nl", "coffee", "koffie: kwaliteit en ICE arabica- en robusta-contract", false],
    ["S21 mid ticker outside confirmed scope", "es", "xrp", "Precio de XRP (XRP) — Gráfico en vivo", false],
  ];
  for (const [label, lang, slug, phrase, mustFail] of NEG16) {
    const v = suspectsViolation(lang, slug, phrase);
    if (mustFail && !v) fail(`suspects121 negative test not rejected (${label}): ${phrase}`);
    if (!mustFail && v) fail(`suspects121 negative test wrongly rejected (${label}, ${v}): ${phrase}`);
  }
  const rows16 = [];
  for (const [combo, bySlug] of Object.entries(forms)) {
    if (combo.startsWith("_")) continue;
    for (const [slug, arr] of Object.entries(bySlug)) if (Array.isArray(arr)) for (const phrase of arr) rows16.push({ layer: "local-forms", cell: combo, lang: combo.split("-")[0], slug, phrase });
  }
  for (const key of Object.keys(forms).filter((k) => /^_(phase|cond)/.test(k)))
    for (const [lang, bySlug] of Object.entries(forms[key] ?? {}))
      for (const [slug, arr] of Object.entries(bySlug)) if (Array.isArray(arr)) for (const row of arr) if (Array.isArray(row) && typeof row[0] === "string") rows16.push({ layer: key, cell: lang, lang, slug, phrase: row[0] });
  if (!rows16.length) fail("suspects121 guard: no installed phrases examined (guard not exercised)");
  let fail16 = 0;
  for (const r of rows16) {
    const v = suspectsViolation(r.lang, r.slug, r.phrase);
    if (v) { fail16++; fail(`suspects121 guard ${v} ${r.layer} ${r.cell}/${r.slug}: ${r.phrase}`); }
  }
  // Manifest layer closure: equations reconcile and match the tables.
  let man16 = null;
  try { man16 = JSON.parse(fs.readFileSync(path.join(root, "../docs/seo/phase-8/surfaces-coverage-manifest.json"), "utf8")); }
  catch (e) { fail(`suspects121 manifest: missing or invalid JSON (${e.message})`); }
  const s16 = man16?.layers?.suspects121_reverification_2026_12_21 ?? {};
  if (s16.suspected_rows !== 121 || s16.sound_documented + s16.unresolved_not_removed + s16.confirmed_defects !== 121)
    fail("suspects121 manifest: 121 must equal sound + unresolved + confirmed");
  if (s16.confirmed_already_removed_2026_12_20 + s16.confirmed_new !== s16.confirmed_defects)
    fail("suspects121 manifest: confirmed must equal already-removed + new");
  if (s16.fixed_in_place + s16.removed_from_13 !== s16.confirmed_new)
    fail("suspects121 manifest: confirmed-new must equal fixed + removed");
  if (s16.removed_from_13 + s16.removed_outside_121_same_cells !== s16.removed_total)
    fail("suspects121 manifest: removed_total must equal removed-from-13 + outside-121");
  if (s16.examined_before - s16.removed_total !== s16.examined_after)
    fail("suspects121 manifest: examined equation must reconcile (before - removed = after)");
  if (s16.local_forms_before - s16.removed_total !== s16.local_forms_after)
    fail("suspects121 manifest: local-forms equation must reconcile (before - removed = after)");
  const nativeDel16 = man16?.layers?.native_review_fix_2026_12_22?.deleted_total ?? 0;
  const fullDel16 = man16?.layers?.full_review_fix_2026_12_22?.deleted_total ?? 0;
  if (s16.examined_after - nativeDel16 - fullDel16 !== rows16.length)
    fail(`suspects121 manifest: examined_after ${s16.examined_after} - native-review deletions ${nativeDel16} vs actual installed ${rows16.length} — update the manifest layer in the same PR`);
  if (s16.publishable !== false || s16.displayable_today !== 0)
    fail("suspects121 manifest: publishable/displayable_today must stay false/0 until publish + live markers");
  console.log(`kw2 suspects121 guard: examined=${rows16.length} fail=${fail16} fixed=5 removed=15 sound_untouched=78 unresolved_untouched=21 negative_tests=${NEG16.length}`);
}


// --- Big4 review guard (section 17, 2026-12-21) ---
// Ledger delta 18 + _phase3b install + denylist repair, from the audit of
// the 4,837 big4+big4b phrases: 242 audit-confirmed + 2 snippet not_found
// + 3 wrong_entity deleted, 65 zh/hi extra added (12 snippet-only stay
// weak), inside 64927 -> 64745, pending=0. 214 clean phrases installed
// (non-snippet or verified_literal only; ~3,045 unopened snippet phrases
// stay weak, documented, uninstalled). Denylist: 32 missing competitor
// brands added to "*", and 7 overbroad patterns (hi वाले/वाला/सब,
// zh 价格表/a今, apple pay, binance) fixed with literal-context
// exceptions — the 66 innocent audit matches must pass, real brand /
// standalone occurrences must still deny. Negative tests feed synthetic
// bad rows through the same predicates that validate the installed table.
{
  const man17 = JSON.parse(fs.readFileSync(path.join(root, "../docs/seo/phase-8/surfaces-coverage-manifest.json"), "utf8"));
  const b17 = man17.layers?.big4_review_2026_12_21 ?? {};
  if (b17.deleted_total !== 247 || b17.audit_confirmed_deleted + b17.snippet_not_found_deleted + b17.snippet_wrong_entity_deleted !== 247)
    fail("big4-review manifest: deletions must be 247 = 242 confirmed + 2 not_found + 3 wrong_entity");
  if (b17.zh_hi_extra_added !== 65 || b17.added_weak + b17.added_strong !== 65 || b17.added_snippet_only_weak !== 12)
    fail("big4-review manifest: zh/hi additions must be 65 = 60 weak + 5 strong, 12 snippet-only weak");
  if (b17.ledger_inside_before - b17.deleted_total + b17.zh_hi_extra_added !== b17.ledger_inside_after || b17.ledger_inside_after !== 64745)
    fail("big4-review manifest: ledger equation 64927 - 247 + 65 = 64745 must reconcile");
  if (b17.pending !== 0 || b17.publishable !== false || b17.displayable_today !== 0)
    fail("big4-review manifest: pending/publishable/displayable_today must stay 0/false/0");
  if (b17.snippet_unopened_documented_weak !== 0)
    fail("big4-review manifest: cannot-open phrases must stay documented at 0 weak/uninstalled (7/7 literal-verified, big4 close 2026-12-22)");
  const sn4 = man17.layers?.big4_snippet4_2026_12_22 ?? {};
  if (sn4.snippet_before !== 2552 || sn4.verified_literal + sn4.not_found_deleted + sn4.wrong_entity_deleted + sn4.cannot_open_remaining_weak_uninstalled !== 2552)
    fail("big4-snippet4 manifest: verdicts must reconcile 2394 + 119 + 17 + 22 = 2552");
  if (sn4.deleted_total !== 136 || sn4.ledger_inside_before - sn4.deleted_total !== sn4.ledger_inside_after || sn4.ledger_inside_after !== 64384)
    fail("big4-snippet4 manifest: ledger equation 64520 - 136 = 64384 must reconcile");
  if (sn4.installed_new_phase3b !== 244 || sn4.pending !== 0 || sn4.publishable !== false || sn4.displayable_today !== 0)
    fail("big4-snippet4 manifest: installed_new/pending/publishable/displayable_today drift");
  const fin17 = man17.layers?.big4_final_2026_12_22 ?? {};
  if (fin17.cannot_open_verified_literal + fin17.cannot_open_deleted_proven + fin17.cannot_open_remaining_weak_uninstalled !== fin17.cannot_open_before || fin17.cannot_open_before !== 22)
    fail("big4-final manifest: cannot-open must reconcile 6 + 9 + 7 = 22");
  if (fin17.suspected_confirmed_deleted !== 174 || fin17.unresolved_deleted_proven + fin17.unresolved_installed_new + fin17.unresolved_remaining_weak_documented !== fin17.unresolved_before || fin17.unresolved_before !== 294)
    fail("big4-final manifest: suspected/unresolved equations must reconcile (174; 10 + 1 + 283 = 294)");
  if (fin17.suspected_sound_installed_new + fin17.suspected_sound_remaining_ledger !== fin17.suspected_sound_before || fin17.suspected_sound_before !== 165)
    fail("big4-final manifest: sound equation 8 + 157 = 165 must reconcile");
  if (fin17.deleted_total !== 193 || fin17.ledger_inside_before - fin17.deleted_total !== fin17.ledger_inside_after || fin17.ledger_inside_after !== 64191)
    fail("big4-final manifest: ledger equation 64384 - 193 = 64191 must reconcile");
  if (fin17.installed_new_phase3b !== 18 || fin17.phase3b_before + 18 !== fin17.phase3b_after || fin17.total_installed_before + 18 !== fin17.total_installed_after || fin17.pending !== 0 || fin17.publishable !== false || fin17.displayable_today !== 0)
    fail("big4-final manifest: installed/pending/publishable/displayable_today drift");
  const inst17 = b17.install ?? {};
  if (inst17.snippet_only_installed !== 0 || inst17.blocked_langs_installed !== 0)
    fail("big4-review manifest: snippet-only and blocked-language installs must stay 0");
  // Denylist brands + exceptions structure.
  const BRANDS17 = ["bitget","bybit","okx","欧易","coincodex","indmoney","liveworldmarket","morningstar","coinotag","coinglass","barchart","tradingkey","capticker","thinkmarkets","曲合网","大宗行情中心","groww","newstak","lesprom","tyrian trade","fxempire","testfolio","ifcm","dealplexus","easy sahm","paribu","candlegram","de belegger","استثمار دي بي","gate.io","| gate","fmp","kucoin","upbit","huobi","htx","mexc","bitfinex","gemini","bitstamp","exchanges.com","zerodha","etoro","plus500","oanda","xe.com"];
  for (const b of BRANDS17) if (!(deny["*"] ?? []).includes(b)) fail(`big4-review guard: denylist["*"] missing competitor brand: ${b}`);
  const exc17 = deny["_exceptions"] ?? {};
  let excPatterns = 0;
  for (const [k, byPat] of Object.entries(exc17)) {
    if (k !== "*" && !langCodes.includes(k)) fail(`denylist _exceptions: unregistered language key: ${k}`);
    for (const [pat, ctxs] of Object.entries(byPat)) {
      excPatterns++;
      if (!(deny[k] ?? []).includes(pat)) fail(`denylist _exceptions[${k}]: pattern not in deny[${k}]: ${pat}`);
      if (!Array.isArray(ctxs) || !ctxs.length) fail(`denylist _exceptions[${k}][${pat}]: no contexts`);
      for (const ctx of ctxs ?? []) {
        if (normS(ctx) !== ctx) fail(`denylist _exceptions[${k}][${pat}]: context not normalized: ${ctx}`);
        if (!ctx.includes(pat)) fail(`denylist _exceptions[${k}][${pat}]: context does not contain the pattern: ${ctx}`);
      }
    }
  }
  if (excPatterns !== 8 || b17.denylist_exception_patterns !== 8) // 7 big4 + aldi/maldives full-review 2026-12-22
    fail(`big4-review guard: exception patterns must stay 8 (got ${excPatterns})`);
  if (b17.denylist_brands_added !== BRANDS17.length)
    fail("big4-review manifest: denylist_brands_added drift");
  // _phase3b positive validation, mirroring Phase 3 (section 12).
  const blocked17 = new Set(man17.blocked_langs_until_native_for_surfaces ?? []);
  const catalogSrc17 = fs.readFileSync(path.join(root, "../catalog.js"), "utf8");
  const catalogSlugs17 = new Set([...catalogSrc17.matchAll(/(?:^|\s)(?:a|crypto|index|stock|fx)\("[^"]+",\s*"([^"]+)"/g)].map((m) => m[1]));
  const ANSWERABLE17 = new Set(["price-today", "country-local-currency", "unit-karat-weight", "chart-history", "converter-calculator"]);
  const PRECIOUS17 = new Set(["gold", "silver", "platinum", "palladium"]);
  const anchor17 = (slug, intent) =>
    intent === "price-today" || intent === "country-local-currency" ? "hero"
    : intent === "chart-history" ? "chartbox"
    : intent === "unit-karat-weight" ? (PRECIOUS17.has(slug) ? "weights" : "side")
    : intent === "converter-calculator" ? (slug === "gold" ? "gold-calc" : slug === "silver" ? "weights" : slug === "eur-usd" || slug === "usd-egp" ? "rates-converter" : "side")
    : null;
  // One predicate for installed rows AND negative tests. priorRows =
  // phase3+cond43+cond48 rows already in the cell (cap + intent diversity
  // + duplicates are judged against them).
  const big4Violation = (lang, slug, phrase, intent, anchor, evidence, priorRows = []) => {
    if (!["ar", "en", "zh", "hi"].includes(lang)) return `language ${lang} outside the big4 install scope`;
    if (blocked17.has(lang)) return `blocked language ${lang} installed before native review`;
    if (!ANSWERABLE17.has(intent)) return `intent ${intent} is conditional/unanswerable: ${phrase}`;
    if (anchor !== anchor17(slug, intent)) return `anchor ${anchor} does not answer intent ${intent} (expected ${anchor17(slug, intent)}): ${phrase}`;
    if (evidence !== "opened_non_snippet" && evidence !== "verified_literal")
      return `evidence ${evidence} is not opened/verified (unopened snippet must stay uninstalled): ${phrase}`;
    if (deniedHitScoped(lang, phrase, slug)) return `denylisted phrase installed: ${phrase}`;
    if (/\b(AUS200|EURO50|US30|UK100|GER40|EUR50|NCDEX|CBOT|XNYS|USDT)\b/i.test(phrase) || phrase.includes("العقود الدائمة"))
      return `venue/CFD/perpetual marker installed: ${phrase}`;
    if (/\bdividend\b/i.test(phrase) || phrase.includes("常见问题") || /^Questions About [A-Z]$/.test(phrase) || /^0700\b/.test(phrase) || (lang === "hi" && phrase.includes("Indian Rupee")))
      return `dividend/FAQ-template/ambiguous-entity marker installed: ${phrase}`;
    if (phrase.length > 90 || phrase.split(/\s+/).length > 12 || phrase.includes("|") || phrase.includes("_"))
      return `phrase too long or title fragment: ${phrase}`;
    if (priorRows.length >= 3) return `combined cap 3 per asset/language exceeded at ${lang}/${slug}`;
    if (priorRows.some((r) => r[1] === intent)) return `intent ${intent} already installed in ${lang}/${slug} (max 1 per intent per cell): ${phrase}`;
    if (priorRows.some((r) => normS(r[0]) === normS(phrase))) return `duplicate vs phase3/cond43/cond48 in ${lang}/${slug}: ${phrase}`;
    return null;
  };
  const NEG17 = [
    ["B1 bitget zh", "zh", "bitcoin", "如何在 Bitget 查看比特币价格", "price-today", "hero", "opened_non_snippet", [], true],
    ["B2 bybit en", "en", "ethereum", "Ethereum price on Bybit", "price-today", "hero", "opened_non_snippet", [], true],
    ["B3 okx zh", "zh", "solana", "欧易 Solana 价格", "price-today", "hero", "opened_non_snippet", [], true],
    ["B4 gate title suffix", "en", "sp500", "S&P 500 live chart | Gate", "chart-history", "chartbox", "opened_non_snippet", [], true],
    ["B5 unopened snippet", "ar", "gold", "سعر الذهب اليوم", "price-today", "hero", "snippet_only", [], true],
    ["B6 blocked ru", "ru", "gold", "цена золота сегодня", "price-today", "hero", "opened_non_snippet", [], true],
    ["B7 wrong anchor", "en", "bitcoin", "Bitcoin price chart", "chart-history", "hero", "opened_non_snippet", [], true],
    ["B8 unanswerable intent", "en", "bitcoin", "Where to buy Bitcoin", "where-to-buy", "hero", "opened_non_snippet", [], true],
    ["B9 cap exceeded", "en", "gold", "Gold price today", "price-today", "hero", "opened_non_snippet",
      [["a", "chart-history", "chartbox"], ["b", "unit-karat-weight", "weights"], ["c", "converter-calculator", "gold-calc"]], true],
    ["B10 intent repeat", "en", "gold", "Gold price now", "price-today", "hero", "opened_non_snippet",
      [["Gold price today", "price-today", "hero"]], true],
    ["B11 duplicate", "en", "gold", "Gold price today", "chart-history", "chartbox", "opened_non_snippet",
      [["gold price today", "price-today", "hero"]], true],
    ["B12 hi FAQ exception sound", "hi", "gold", "सोने के बारे में अक्सर पूछे जाने वाले सवाल", "price-today", "hero", "opened_non_snippet", [], false],
    ["B13 hi standalone वाले denied", "hi", "gold", "सोना वाले दिन का भाव", "price-today", "hero", "opened_non_snippet", [], true],
    ["B14 hi Avalanche name sound", "hi", "avalanche", "अवालांच की कीमत आज", "price-today", "hero", "opened_non_snippet", [], false],
    ["B15 hi सबसे sound", "hi", "gold", "सबसे सस्ता सोना आज", "price-today", "hero", "opened_non_snippet", [], false],
    ["B16 hi सब्जी sound", "hi", "onion", "सब्जी मंडी में प्याज का भाव", "price-today", "hero", "opened_non_snippet", [], false],
    ["B17 zh 价格表现 sound", "zh", "gold", "黄金价格表现今日", "price-today", "hero", "opened_non_snippet", [], false],
    ["B18 zh 价格表 denied", "zh", "gold", "黄金价格表今日", "price-today", "hero", "opened_non_snippet", [], true],
    ["B19 zh ADA今日 sound", "zh", "cardano", "ADA今日价格是多少", "price-today", "hero", "opened_non_snippet", [], false],
    ["B20 apple pay verb sound", "en", "apple", "Does Apple pay dividends?", "price-today", "hero", "opened_non_snippet", [], false],
    ["B21 apple pay wallet denied", "en", "apple", "Apple Pay wallet price", "price-today", "hero", "opened_non_snippet", [], true],
    ["B22 binance coin sound", "en", "bnb", "Binance Coin price today", "price-today", "hero", "opened_non_snippet", [], false],
    ["B23 binance second occurrence denied", "en", "bnb", "Binance Coin price on Binance", "price-today", "hero", "opened_non_snippet", [], true],
    ["B24 verified snippet sound", "ar", "apple", "ما هو سعر سهم Apple اليوم؟", "price-today", "hero", "verified_literal", [], false],
    ["B25 CFD index name", "ar", "asx-200", "سعر مؤشر أستراليا 200 اليوم (AUS200)", "price-today", "hero", "verified_literal", [], true],
    ["B26 venue marker", "en", "sunflower-oil", "NCDEX spot price sunflower oil", "price-today", "hero", "verified_literal", [], true],
    ["B27 perpetual contract", "ar", "reliance-industries", "العقود الدائمة على Reliance", "price-today", "hero", "verified_literal", [], true],
    ["B28 blocked uk", "uk", "gold", "ціна золота сьогодні", "price-today", "hero", "verified_literal", [], true],
    ["B29 cannot_open evidence", "zh", "gold", "黄金今日价格", "price-today", "hero", "cannot_open", [], true],
    ["B30 kucoin brand", "en", "bitcoin", "Bitcoin price on KuCoin", "price-today", "hero", "verified_literal", [], true],
    ["B31 etoro brand", "en", "gold", "Gold price on eToro", "price-today", "hero", "verified_literal", [], true],
    ["B32 xe.com brand", "en", "eur-usd", "EUR USD rate xe.com", "price-today", "hero", "verified_literal", [], true],
    ["B33 zerodha brand", "en", "nifty-50", "Nifty price zerodha", "price-today", "hero", "verified_literal", [], true],
    ["B34 dividend intent", "en", "tencent", "Tencent Holdings dividend", "price-today", "hero", "verified_literal", [], true],
    ["B35 zh FAQ template", "zh", "decentraland", "MANA (Decentraland) 常见问题", "price-today", "hero", "verified_literal", [], true],
    ["B36 ambiguous V", "en", "visa", "Questions About V", "price-today", "hero", "verified_literal", [], true],
    ["B37 bare 0700", "en", "tencent", "0700 price trend", "chart-history", "chartbox", "verified_literal", [], true],
    ["B38 Indian Rupee in hi", "hi", "pepe", "Pepe से Indian Rupee वाले आम सवाल", "price-today", "hero", "verified_literal", [], true],
  ];
  for (const [label, lang, slug, phrase, intent, anchor, evidence, prior, mustFail] of NEG17) {
    const v = big4Violation(lang, slug, phrase, intent, anchor, evidence, prior);
    if (mustFail && !v) fail(`big4-review negative test not rejected (${label}): ${phrase}`);
    if (!mustFail && v) fail(`big4-review negative test wrongly rejected (${label}, ${v}): ${phrase}`);
  }
  const p3b = forms["_phase3b"];
  if (!p3b || typeof p3b !== "object" || !Object.keys(p3b).length)
    fail("local-forms: _phase3b missing or empty (big4-review guard not exercised)");
  else {
    const cited17 = new Map();
    for (const f of fs.readdirSync(recDir).filter((x) => x.endsWith(".json"))) {
      let rec; try { rec = JSON.parse(read(`src/data/kw2/records/${f}`)); } catch { continue; }
      for (const e of rec.phase3b ?? []) {
        if (!e.citation || !/^https?:\/\//.test(e.citation)) fail(`records/${f}: phase3b phrase without citation (${e.lang}): ${e.form}`);
        if (e.snippet_only !== false) fail(`records/${f}: phase3b phrase must declare snippet_only=false (${e.lang}): ${e.form}`);
        const key = `${e.lang}|${normS(e.form ?? "")}`;
        if (!cited17.has(rec.slug)) cited17.set(rec.slug, new Map());
        if (cited17.get(rec.slug).has(key)) fail(`records/${f}: duplicate phase3b citation (${e.lang}): ${e.form}`);
        cited17.get(rec.slug).set(key, e);
      }
    }
    const existing17 = new Map();
    for (const [combo, bySlug] of Object.entries(forms)) {
      if (combo.startsWith("_")) continue;
      const lang = combo.split("-")[0];
      for (const [slug, arr] of Object.entries(bySlug)) {
        const k = `${lang}|${slug}`;
        if (!existing17.has(k)) existing17.set(k, new Set());
        for (const ph of arr) existing17.get(k).add(normS(ph));
      }
    }
    let total17 = 0; const byLang17 = {}, byIntent17 = {}, bySlug17 = {}, byStrength17 = {};
    let verified17 = 0; const wired17 = new Set();
    for (const [lang, bySlugB] of Object.entries(p3b)) {
      if (!langCodes.includes(lang)) fail(`_phase3b: language ${lang} not registered`);
      for (const [slug, rows] of Object.entries(bySlugB)) {
        if (!catalogSlugs17.has(slug)) fail(`_phase3b ${lang}/${slug}: slug not in catalog (can never render)`);
        if (!Array.isArray(rows) || !rows.length) { fail(`_phase3b ${lang}/${slug}: empty cell`); continue; }
        const prior = [
          ...(forms["_phase3"]?.[lang]?.[slug] ?? []),
          ...(forms["_cond43"]?.[lang]?.[slug] ?? []),
          ...(forms["_cond48"]?.[lang]?.[slug] ?? []),
        ];
        if (rows.length + prior.length > 3)
          fail(`_phase3b ${lang}/${slug}: ${rows.length} phrases + ${prior.length} phase3/cond exceeds combined cap 3`);
        const cellRows = [...prior];
        for (const row of rows) {
          if (!Array.isArray(row) || row.length !== 3 || row.some((x) => typeof x !== "string" || !x)) {
            fail(`_phase3b ${lang}/${slug}: row is not [phrase, intent, anchor]: ${JSON.stringify(row)}`); continue;
          }
          const [phrase, intent, anchor] = row;
          const cit = cited17.get(slug)?.get(`${lang}|${normS(phrase)}`);
          const v = big4Violation(lang, slug, phrase, intent, anchor, cit?.evidence, cellRows);
          if (v) fail(`_phase3b ${lang}/${slug}: ${v}`);
          if (existing17.get(`${lang}|${slug}`)?.has(normS(phrase)))
            fail(`_phase3b ${lang}/${slug}: duplicates an installed local form: ${phrase}`);
          if (!cit) fail(`_phase3b ${lang}/${slug}: no citation in records/${slug}.json phase3b: ${phrase}`);
          else {
            if (cit.intent !== intent || cit.anchor !== anchor)
              fail(`_phase3b ${lang}/${slug}: record citation intent/anchor mismatch for: ${phrase}`);
            wired17.add(`${slug}|${lang}|${normS(phrase)}`);
            byStrength17[cit.strength] = (byStrength17[cit.strength] ?? 0) + 1;
            if (cit.evidence === "verified_literal") verified17++;
          }
          cellRows.push(row);
          total17++; byLang17[lang] = (byLang17[lang] ?? 0) + 1;
          byIntent17[intent] = (byIntent17[intent] ?? 0) + 1;
          bySlug17[slug] = (bySlug17[slug] ?? 0) + 1;
        }
      }
    }
    for (const [slug, m] of cited17) for (const [key, e] of m)
      if (!wired17.has(`${slug}|${key}`)) fail(`records/${slug}.json: phase3b citation declared but not wired in _phase3b (${e.lang}): ${e.form}`);
    const eq17 = (label, actual, expected) => {
      const keys = new Set([...Object.keys(actual), ...Object.keys(expected ?? {})]);
      for (const k of keys) if ((actual[k] ?? 0) !== (expected?.[k] ?? 0))
        fail(`big4-review manifest: ${label}[${k}] drift (manifest ${expected?.[k] ?? 0} vs actual ${actual[k] ?? 0})`);
    };
    if (inst17.phrases !== total17) fail(`big4-review manifest: phrases drift (manifest ${inst17.phrases} vs actual ${total17})`);
    eq17("by_lang", byLang17, inst17.by_lang);
    eq17("by_intent", byIntent17, inst17.by_intent);
    eq17("by_slug", bySlug17, inst17.by_slug);
    eq17("strength", byStrength17, inst17.strength);
    if (inst17.verified_literal_installed !== verified17)
      fail(`big4-review manifest: verified_literal_installed drift (manifest ${inst17.verified_literal_installed} vs actual ${verified17})`);
    if (inst17.slugs !== Object.keys(bySlug17).length) fail("big4-review manifest: slugs drift");
    const lf17 = man17.layers?.installed_local_forms?.phrases ?? 0;
    const p3Total17 = Object.values(forms["_phase3"] ?? {}).reduce((n, by) => n + Object.values(by).reduce((m, r) => m + r.length, 0), 0);
    const c43Total17 = Object.values(forms["_cond43"] ?? {}).reduce((n, by) => n + Object.values(by).reduce((m, r) => m + r.length, 0), 0);
    const c48Total17 = Object.values(forms["_cond48"] ?? {}).reduce((n, by) => n + Object.values(by).reduce((m, r) => m + r.length, 0), 0);
    if (inst17.total_installed_evidenced_in_code !== lf17 + p3Total17 + total17 + c43Total17 + c48Total17)
      fail("big4-review manifest: total_installed_evidenced_in_code must equal local-forms + phase3 + phase3b + cond43 + cond48");
    if (!kw2.includes('forms["_phase3b"]') || !kw2.includes("phase3bFor")) fail("kw2.ts: phase3bFor accessor missing");
    if (!page.includes("phase3bFor")) fail("AssetPage.astro: phase3bFor wiring missing");
    console.log(`kw2 big4-review install: phrases=${total17} by_lang=${Object.entries(byLang17).map(([k, v]) => `${k}:${v}`).join(",")} slugs=${Object.keys(bySlug17).length} verified_literal=${verified17} snippet_unopened_weak=0 negative_tests=${NEG17.length} publishable=false displayable_today=0`);
  }
}

// --- Audit-fix cross-checks (section 18, 2026-12-22, PR #738) ---
// (a) Evidence vs snippet verdicts: every _phase3b record entry must carry
//     an installable evidence class (verified_literal / opened_non_snippet;
//     cannot_open/not_found/wrong_entity/snippet-only can never be
//     installed), and the installed evidence split must match the manifest.
//     The snippet verdict layers must reconcile cumulatively:
//     verified 143 (big4+big4b) + 245 (round 2) + 197 (round 3) + 2394
//     (final) = 2979; cannot_open remaining 22.
// (b) Manifest consistency: cells == cells_including_pending (pending=0),
//     remaining cells = denominator - cells, langs_as_written == 97.
// (c) Cross-layer duplicates (same lang+slug+normalized phrase in two
//     different layers: base local-forms vs _phase/_cond tables, or among
//     those tables) are a printed WARNING, not a failure — same-language
//     phrases in different country combos of the base layer are legitimate
//     and excluded. A synthetic duplicate proves the detector fires.
{
  const man18 = JSON.parse(fs.readFileSync(path.join(root, "../docs/seo/phase-8/surfaces-coverage-manifest.json"), "utf8"));
  const b18 = man18.layers?.big4_review_2026_12_21 ?? {};
  const sn2 = man18.layers?.big4_snippet2_2026_12_21 ?? {};
  const sn3 = man18.layers?.big4_remaining_2026_12_22 ?? {};
  const sn4 = man18.layers?.big4_snippet4_2026_12_22 ?? {};
  const af = man18.layers?.audit_fix_2026_12_22 ?? {};
  if (b18.snippet_verified_literal !== 143 + sn2.verified_literal + sn3.verified_literal + sn4.verified_literal)
    fail(`audit-fix manifest: cumulative snippet_verified_literal must be 143+245+197+2394=2979 (got ${b18.snippet_verified_literal})`);
  const fin18 = man18.layers?.big4_final_2026_12_22 ?? {};
  const close18 = man18.layers?.big4_close_2026_12_22 ?? {};
  if (b18.snippet_opened_cannot_open !== close18.cannot7_still_cannot_open || b18.snippet_unopened_documented_weak !== close18.cannot7_still_cannot_open || fin18.cannot_open_remaining_weak_uninstalled !== 7 || sn4.cannot_open_remaining_weak_uninstalled !== 22)
    fail("audit-fix manifest: cannot_open remaining must stay 0 after big4 close (historical final 7, snippet4 22)");
  if (close18.cannot7_verified_literal !== 7 || close18.cannot7_installed_new + close18.cannot7_kept_ledger_verified_uninstalled !== 7 || close18.cannot7_still_cannot_open !== 0)
    fail("big4-close manifest: cannot7 must reconcile 7 verified = 1 installed + 6 kept ledger, 0 still cannot_open");
  if (close18.unresolved283_deleted_proven + close18.unresolved283_kept_ledger_documented + close18.unresolved283_installed_new !== close18.unresolved283_before || close18.unresolved283_before !== 283)
    fail("big4-close manifest: unresolved283 must reconcile 8 + 275 + 0 = 283");
  if (close18.sound157_installed_new + close18.sound157_kept_ledger_documented !== close18.sound157_before || close18.sound157_before !== 157)
    fail("big4-close manifest: sound157 must reconcile 4 + 153 = 157");
  if (close18.deleted_total !== 8 || close18.ledger_inside_before - close18.deleted_total !== close18.ledger_inside_after || close18.ledger_inside_after !== 64183)
    fail("big4-close manifest: ledger equation 64191 - 8 = 64183 must reconcile");
  if (close18.installed_new_phase3b !== 5 || close18.phase3b_before + 5 !== close18.phase3b_after || close18.total_installed_before + 5 !== close18.total_installed_after || close18.pending !== 0 || close18.publishable !== false || close18.displayable_today !== 0)
    fail("big4-close manifest: installed/pending/publishable/displayable_today drift");
  if (af.installed_before - af.parallel_free_market_local_forms_removed - af.phase3b_deleted_entityless_or_unanswerable !== af.installed_after)
    fail("audit-fix manifest: installed equation 4843 - 26 - 6 = 4811 must reconcile");
  const inside18 = man18.layers?.evidence_ledger_2026_12_18?.catalogue_inside ?? {};
  if (inside18.cells !== inside18.cells_including_pending)
    fail(`audit-fix manifest: cells ${inside18.cells} != cells_including_pending ${inside18.cells_including_pending} while pending=0`);
  const cellsNum18 = Number(String(inside18.cells ?? "").split("/")[0]);
  if (man18.remaining?.language_cells_without_any_evidenced !== (man18.denominator?.language_cells ?? 0) - cellsNum18)
    fail("audit-fix manifest: language_cells_without must equal denominator - cells");
  if (inside18.langs_as_written !== man18.denominator?.languages)
    fail(`audit-fix manifest: langs_as_written ${inside18.langs_as_written} != denominator languages ${man18.denominator?.languages}`);
  // Evidence census from the records (the snippet judgment files in-repo).
  const ev18 = {};
  for (const f of fs.readdirSync(recDir).filter((x) => x.endsWith(".json"))) {
    let rec; try { rec = JSON.parse(read(`src/data/kw2/records/${f}`)); } catch { continue; }
    for (const e of rec.phase3b ?? []) {
      ev18[e.evidence] = (ev18[e.evidence] ?? 0) + 1;
      if (e.evidence !== "verified_literal" && e.evidence !== "opened_non_snippet")
        fail(`records/${f}: phase3b evidence ${e.evidence} is not installable (${e.lang}): ${e.form}`);
      if (e.snippet_only !== false) fail(`records/${f}: phase3b snippet_only must stay false (${e.lang}): ${e.form}`);
    }
  }
  const inst18 = b18.install ?? {};
  if ((ev18.verified_literal ?? 0) !== inst18.verified_literal_installed)
    fail(`audit-fix: records verified_literal ${ev18.verified_literal ?? 0} != manifest verified_literal_installed ${inst18.verified_literal_installed}`);
  if ((ev18.opened_non_snippet ?? 0) !== inst18.opened_non_snippet_installed)
    fail(`audit-fix: records opened_non_snippet ${ev18.opened_non_snippet ?? 0} != manifest opened_non_snippet_installed ${inst18.opened_non_snippet_installed}`);
  if ((ev18.verified_literal ?? 0) + (ev18.opened_non_snippet ?? 0) !== inst18.phrases)
    fail("audit-fix: installed evidence split must sum to _phase3b phrases");
  // Cross-layer duplicate warning.
  const layerRows18 = [];
  for (const [combo, bySlug] of Object.entries(forms)) {
    if (combo.startsWith("_")) continue;
    for (const [slug, arr] of Object.entries(bySlug)) if (Array.isArray(arr))
      for (const phrase of arr) layerRows18.push({ layer: "local-forms", lang: combo.split("-")[0], slug, phrase });
  }
  for (const key of Object.keys(forms).filter((k) => /^_(phase|cond)/.test(k)))
    for (const [lang, bySlug] of Object.entries(forms[key] ?? {}))
      for (const [slug, arr] of Object.entries(bySlug)) if (Array.isArray(arr))
        for (const row of arr) if (Array.isArray(row)) layerRows18.push({ layer: key, lang, slug, phrase: row[0] });
  const crossDup18 = (rows) => {
    const seen = new Map(); let dups = 0;
    for (const r of rows) {
      const k = `${r.lang}|${r.slug}|${normS(r.phrase)}`;
      if (!seen.has(k)) seen.set(k, new Set());
      const layers = seen.get(k);
      if (layers.size && !layers.has(r.layer)) dups++;
      layers.add(r.layer);
    }
    return dups;
  };
  const synthetic18 = crossDup18([
    { layer: "local-forms", lang: "en", slug: "gold", phrase: "Gold price today" },
    { layer: "_phase3b", lang: "en", slug: "gold", phrase: "gold price today" },
    { layer: "local-forms", lang: "en", slug: "gold", phrase: "Gold price today" },
  ]);
  if (synthetic18 !== 1) fail(`audit-fix: cross-layer duplicate detector negative test failed (got ${synthetic18}, want 1)`);
  const dupWarn18 = crossDup18(layerRows18);
  console.log(`kw2 audit-fix cross-check: evidence verified_literal=${ev18.verified_literal ?? 0} opened_non_snippet=${ev18.opened_non_snippet ?? 0} snippet_verified_cumulative=${b18.snippet_verified_literal} cannot_open=${b18.snippet_opened_cannot_open} cells=${inside18.cells} cross_layer_duplicate_warn=${dupWarn18} negative_tests=1`);
}

// --- Native-review fix guard (section 19, 2026-12-22) ---
// Four linguistic reviews (ar/en/other/zh-hi) confirmed 564 installed
// phrases defective + 3 documented corrections; suspected phrases were
// left untouched and native review stays 0/97 (automated/model review).
// This section re-proves the recurring defect families cannot return:
// (1) parallel/black/free-market family in EVERY language (the family
//     survived in he/sw/hy/my/ne/sr/bg/et/kn/tg after earlier plugs),
// (2) internal editorial-note leak (alternative-names tail, converted-
//     global-reference-not-local disclaimer) in every language found,
// (3) pure foreign-language phrase under a non-Latin language (bn-in /
//     hi-in English chart templates, fil English chart templates;
//     documented Hinglish "bhav" and Latin-script Serbian stay legal),
// (4) locale currency/place mismatch (en-inr-in-en-sa family, ar مصر
//     under ar-sa, hi-sa INR, specific-place/venue tokens),
// (5) ar غرام (documented spelling is جرام; غرام was 0 in installed ar
//     keywords and is denylisted for ar).
// Negative tests feed synthetic rows through the same predicate.
{
  const REQUIRED19 = {
    he: ["שוק מקביל"], sw: ["soko sambamba"], hy: ["զուգահեռ շուկա"],
    my: ["အပြိုင်ဈေးကွက်"], ne: ["समानान्तर बजार"], sr: ["паралелно тржиште"],
    bg: ["паралелен пазар"], et: ["paralleelturg"], kn: ["ಸಮಾನಾಂತರ ಮಾರುಕಟ್ಟೆ"],
    tg: ["бозори мувозӣ"], en: ["alternative names and spellings"],
    id: ["nama dan ejaan alternatif", "acuan global terkonversi"],
    tr: ["alternatif adları ve yazımları", "çevrilmiş küresel referans"],
    ur: ["متبادل نام اور ہجے"], hi: ["वैकल्पिक नाम और वर्तनी"],
    ar: ["أسماء وتهجئات بديلة", "غرام"], pt: ["nomes e grafias alternativas"],
    zh: ["无本地换算"], ja: ["換算なし"],
  };
  for (const [lang, pats] of Object.entries(REQUIRED19))
    for (const pat of pats)
      if (!(deny[lang] ?? []).includes(pat)) fail(`native-review guard: denylist[${lang}] missing required pattern: ${pat}`);
  const PARALLEL19 = /שוק מקביל|soko sambamba|զուգահեռ|အပြိုင်|समानान्तर बजार|паралелно тржиште|паралелен пазар|paralleeltur|ಸಮಾನಾಂತರ ಮಾರುಕಟ್ಟೆ|бозори мувозӣ|parallel market|black market|free market|mercado paralelo|mercado negro|mercado libre|marché parallèle|marché noir|marché libre|mercado livre|pasar paralel|pasar gelap|pasar bebas|serbest piyasa|karaborsa|kara borsa|paralel piyasa|平行市场|黑市|自由市场|pasaran selari|pasaran gelap|pasaran bebas|thị trường song song|chợ đen|thị trường tự do|ตลาดคู่ขนาน|ตลาดมืด|ตลาดเสรี|parallelmarkt|schwarzmarkt|freier markt|mercato parallelo|mercato nero|mercato libero|parallelle markt|zwarte markt|vrije markt|समानांतर बाजार|काला बाजार|मुक्त बाजार|متوازی مارکیٹ|کالا بازار|آزاد مارکیٹ|بازار موازی|بازار سیاه|بازار آزاد|সমান্তরাল বাজার|কালোবাজার|মুক্ত বাজার|並行市場|闇市場|自由市場|병행시장|암시장|자유시장|السوق السوداء|سوق سوداء|السوق الموازي|سوق موازي|السوق الموازية|سوق موازية|السوق الحر|سوق حر/i;
  const META19 = /alternative names and spellings|nama dan ejaan alternatif|alternatif adları ve yazımları|متبادل نام اور ہجے|वैकल्पिक नाम और वर्तनी|أسماء وتهجئات بديلة|nomes e grafias alternativas|acuan global terkonversi|berlabel bukan lokal|çevrilmiş küresel referans|etiketli yerel değil|مرجعي عالمي محوّل|موسوم لا سعر محلي|ليس سعرا رسميا محليا|बदला हुआ वैश्विक|स्थानीय नहीं|无本地换算|在岸与离岸分开|換算なし|売買スプレッド別/i;
  const SCRIPT19 = {
    ar: /[\u0600-\u06ff]/, ur: /[\u0600-\u06ff]/, fa: /[\u0600-\u06ff]/, ckb: /[\u0600-\u06ff]/,
    hi: /[\u0900-\u097f]/, mr: /[\u0900-\u097f]/, ne: /[\u0900-\u097f]/, bn: /[\u0980-\u09ff]/,
    zh: /[\u4e00-\u9fff]/, ja: /[\u3040-\u30ff\u4e00-\u9fff]/, ko: /[\uac00-\ud7af]/,
    th: /[\u0e00-\u0e7f]/, he: /[\u0590-\u05ff]/, my: /[\u1000-\u109f]/, ta: /[\u0b80-\u0bff]/,
    te: /[\u0c00-\u0c7f]/, kn: /[\u0c80-\u0cff]/, ml: /[\u0d00-\u0d7f]/, gu: /[\u0a80-\u0aff]/,
    pa: /[\u0a00-\u0a7f]/, or: /[\u0b00-\u0b7f]/, si: /[\u0d80-\u0dff]/, km: /[\u1780-\u17ff]/,
    am: /[\u1200-\u137f]/, hy: /[\u0530-\u058f]/, ka: /[\u10a0-\u10ff]/, bg: /[\u0400-\u04ff]/,
    tg: /[\u0400-\u04ff]/, mn: /[\u0400-\u04ff]/, kk: /[\u0400-\u04ff]/,
  };
  const LOCAL_CUR19 = [
    [/\b(inr|rupees?)\b/i, "IN"], [/\bphp\b/i, "PH"], [/\bpkr\b/i, "PK"],
    [/\baud\b/i, "AU"], [/\b(idr|rupiah)\b/i, "ID"], [/\b(sar|riyals?)\b/i, "SA"],
    [/\b(try|lira)\b/i, "TR"], [/\begp\b/i, "EG"], [/\b(mxn|pesos?)\b/i, "MX"],
    [/\b(brl|reais)\b/i, "BR"],
  ];
  const nativeViolation = (lang, cell, slug, phrase) => {
    if (PARALLEL19.test(phrase)) return "rule1-parallel-market";
    if (META19.test(phrase)) return "rule2-internal-note-leak";
    if (lang === "ar" && phrase.includes("غرام")) return "rule5-ar-ghram";
    const script = SCRIPT19[lang];
    if (script && !script.test(phrase) && (phrase.match(/[A-Za-z]{2,}/g) ?? []).length >= 2
        && !(lang === "hi" && /\bbhav\b/i.test(phrase)))
      return "rule3-pure-foreign-language";
    if (lang === "fil" && !/presyo|ngayon|bawat|ginto|manok|gasolina|pilipinas|\bng\b/i.test(phrase)
        && /\b(chart|price|today|live|history|analysis)\b/i.test(phrase))
      return "rule3-pure-foreign-language-fil";
    const cc = (cell.split("-")[1] ?? "").toUpperCase();
    if (cc && (lang === "en" || lang === "hi") && !/^[a-z]{3}-[a-z]{3}$/.test(slug))
      for (const [rx, home] of LOCAL_CUR19)
        if (rx.test(phrase) && cc !== home) return "rule4-locale-currency-mismatch";
    if (lang === "ar" && cc && cc !== "EG" && (phrase.includes("في مصر") || phrase.includes("الجنيه المصري")))
      return "rule4-locale-place-mismatch-ar-eg";
    if (lang === "ar" && cc === "EG" && phrase.includes("في السعودية"))
      return "rule4-locale-place-mismatch-ar-sa";
    if (/\b(san francisco|parakkodu|petron)\b/i.test(phrase)) return "rule4-specific-place-venue";
    if (slug === "zinc" && /\bmcx\b/i.test(phrase) && cc !== "IN") return "rule4-specific-venue-mcx";
    if (slug === "gasoline" && /\bin usa\b/i.test(phrase) && cc !== "US") return "rule4-locale-place-mismatch-usa";
    if (slug === "heating-oil" && /\buk\b/i.test(phrase) && cc !== "GB") return "rule4-locale-place-mismatch-uk";
    return null;
  };
  const NEG19 = [
    ["P1 parallel he", "he", "he-il", "usd-cad", "USD/CAD בישראל שער רשמי בנקאי ושוק מקביל מסומנים בנפרד", true],
    ["P2 parallel sw", "sw", "sw-tz", "aud-usd", "AUD/USD Tanzania kiwango rasmi benki na soko sambamba", true],
    ["P3 parallel sr", "sr", "sr-rs", "usd-cad", "USD/CAD у Србији званични банкарски и паралелно тржиште означени одвојено", true],
    ["P4 parallel tg", "tg", "tg-tj", "usd-cad", "USD/CAD дар Тоҷикистон қурби расмии бонк ва бозори мувозӣ алоҳида қайд шудааст", true],
    ["P5 meta en", "en", "en-us", "usd-jpy", "US dollar to Japanese Yen exchange rate USD/JPY alternative names and spellings", true],
    ["P6 meta id", "id", "id-id", "palm-oil", "harga minyak sawit di Indonesia: acuan global terkonversi berlabel bukan lokal", true],
    ["P7 meta ar", "ar", "ar-eg", "tea", "سعر الشاي في مصر: مرجعي عالمي محوّل وموسوم لا سعر محلي", true],
    ["P8 meta zh", "zh", "zh-cn", "usd-cny", "美元人民币 USD/CNY 中间价 无本地换算 在岸与离岸分开", true],
    ["P9 pure english bn", "bn", "bn-in", "bnb", "bnb chart usd", true],
    ["P10 pure english hi", "hi", "hi-in", "cardano", "cardano chart price", true],
    ["P11 pure english fil", "fil", "fil-us", "bnb", "bnb chart all time", true],
    ["P12 pure english ar", "ar", "ar-sa", "al-rajhi-bank", "al rajhi bank today rate india", true],
    ["P13 currency en-sa inr", "en", "en-sa", "bitcoin", "bitcoin price inr", true],
    ["P14 currency en-tr aud", "en", "en-tr", "cardano", "cardano price aud", true],
    ["P15 place ar-sa egypt", "ar", "ar-sa", "lead", "سعر الرصاص الخردة اليوم في مصر", true],
    ["P16 place en-mx sf", "en", "en-mx", "gasoline", "gasoline prices san francisco", true],
    ["P17 ar ghram", "ar", "ar", "silver", "كم سعر غرام الفضة اليوم؟", true],
    ["P18 sound hi hinglish bhav", "hi", "hi-in", "bitcoin", "bitcoin bhav today", false],
    ["P19 sound fil presyo", "fil", "fil-ph", "gold", "ginto presyo bawat onsa", false],
    ["P20 sound en-in inr", "en", "en-in", "bitcoin", "bitcoin price inr", false],
    ["P21 sound en-sa usd", "en", "en-sa", "bitcoin", "bitcoin price usd", false],
    ["P22 sound ar-eg egypt", "ar", "ar-eg", "gold", "سعر الذهب اليوم في مصر", false],
    ["P23 sound ar jram", "ar", "ar", "silver", "كم سعر جرام الفضة اليوم؟", false],
    ["P24 sound sr latin", "sr", "sr-rs", "gasoline", "Benzin cena", false],
  ];
  for (const [label, lang, cell, slug, phrase, mustFail] of NEG19) {
    const v = nativeViolation(lang, cell, slug, phrase);
    if (mustFail && !v) fail(`native-review guard negative test not rejected (${label}): ${phrase}`);
    if (!mustFail && v) fail(`native-review guard negative test wrongly rejected (${label}, ${v}): ${phrase}`);
  }
  const rows19 = [];
  for (const [combo, bySlug] of Object.entries(forms)) {
    if (combo.startsWith("_")) continue;
    for (const [slug, arr] of Object.entries(bySlug)) if (Array.isArray(arr))
      for (const phrase of arr) rows19.push({ layer: "local-forms", cell: combo, lang: combo.split("-")[0], slug, phrase });
  }
  for (const key of Object.keys(forms).filter((k) => /^_(phase|cond)/.test(k)))
    for (const [lang, bySlug] of Object.entries(forms[key] ?? {}))
      for (const [slug, arr] of Object.entries(bySlug)) if (Array.isArray(arr))
        for (const row of arr) if (Array.isArray(row)) rows19.push({ layer: key, cell: lang, lang, slug, phrase: row[0] });
  if (!rows19.length) fail("native-review guard: no installed phrases examined (guard not exercised)");
  let fail19 = 0;
  for (const r of rows19) {
    const v = nativeViolation(r.lang, r.cell, r.slug, r.phrase);
    if (v) { fail19++; fail(`native-review guard ${v} ${r.layer} ${r.cell}/${r.slug}: ${r.phrase}`); }
  }
  const man19 = JSON.parse(fs.readFileSync(path.join(root, "../docs/seo/phase-8/surfaces-coverage-manifest.json"), "utf8"));
  const n19 = man19.layers?.native_review_fix_2026_12_22 ?? {};
  const fullDel19 = man19.layers?.full_review_fix_2026_12_22?.deleted_total ?? 0;
  if (n19.installed_before - n19.deleted_total !== n19.installed_after || n19.installed_after - fullDel19 !== rows19.length)
    fail(`native-review manifest: installed equation 4834 - 564 - full-review ${fullDel19} = ${rows19.length} must reconcile (got ${n19.installed_before} - ${n19.deleted_total} = ${n19.installed_after})`);
  const delLang19 = Object.values(n19.deleted_by_lang ?? {}).reduce((n, v) => n + v, 0);
  const delLayer19 = Object.values(n19.deleted_by_layer ?? {}).reduce((n, v) => n + v, 0);
  if (delLang19 !== n19.deleted_total || delLayer19 !== n19.deleted_total)
    fail("native-review manifest: deleted_by_lang and deleted_by_layer must each sum to deleted_total");
  const after19 = Object.values(n19.layers_after ?? {}).reduce((n, v) => n + v, 0);
  if (after19 !== n19.installed_after) fail("native-review manifest: layers_after must sum to installed_after");
  if (n19.corrected_documented !== 3 || n19.suspected_untouched !== true
      || n19.publishable !== false || n19.displayable_today !== 0 || n19.native_review_langs !== "0/97")
    fail("native-review manifest: corrected/suspected/publishable/displayable/native-review pins drift");
  console.log(`kw2 native-review guard: examined=${rows19.length} fail=${fail19} deleted=564 corrected=3 negative_tests=${NEG19.length} publishable=false displayable_today=0`);
}

// --- Full-review fix guard (section 20, 2026-12-22) ---
// Comprehensive review (dict/installed/pages/ledger/kwdata) confirmed-safe
// fixes: 97 installed phrases deleted (96 confirmed + 1 investing), kwdata
// 49,309 confirmed rows deleted, denylist gaps plugged. This section pins
// the plugged gaps with negative tests through the same deniedHit predicate
// the engine mirrors, the installed equation, and the removed ko/th/bn
// question stems (exchange-rate/rate stems used for every asset).
{
  const REQUIRED20 = {
    "*": ["investing", "marketwatch", "shoprite", "walmart", "lidl", "aldi",
      "carrefour", "costco", "starbucks", "home depot", "lowe's", "tesco",
      "woolworths", "vanguard", "eurospin", "edeka", "flipkart", "jumia",
      "petron", "mcdonald's", "mcdonalds", "cnbc", "gold era", "جولد إيرا",
      "johnson matthey", "njuškalo", "matpriskollen", "phú quý"],
    ms: ["prediksi", "perkiraan harga"],
    ne: ["काला बाजार", "काला बाज़ार"],
    th: ["แม็คโคร"],
  };
  for (const [lang, pats] of Object.entries(REQUIRED20))
    for (const pat of pats)
      if (!(deny[lang] ?? []).includes(pat)) fail(`full-review guard: denylist[${lang}] missing required pattern: ${pat}`);
  if (!(deny._f7f?.ms ?? []).includes("prediksi") || !(deny._f7f?.ms ?? []).includes("perkiraan harga"))
    fail("full-review guard: _f7f[ms] must index prediksi/perkiraan harga (gold forecast exception parity with id)");
  const NEG20 = [
    ["investing bare", "en", "aluminum price investing", true],
    ["marketwatch", "en", "gold price marketwatch today", true],
    ["shoprite", "en", "oranges price at shoprite", true],
    ["walmart", "en", "bananas price walmart", true],
    ["lidl", "de", "reis preis lidl", true],
    ["aldi", "fr", "prix oranges aldi", true],
    ["aldi maldives sound", "en", "sawnwood price today maldives", false],
    ["aldi maldivian sound", "en", "gold price today maldivian rufiyaa", false],
    ["carrefour", "fr", "prix riz carrefour", true],
    ["costco", "es", "precio gasolina en costco hoy", true],
    ["prediksi ms", "ms", "prediksi polkadot hari ini", true],
    ["perkiraan ms", "ms", "perkiraan harga eur usd", true],
    ["kala bazaar ne", "ne", "usd से inr तक आज काला बाजार", true],
    ["makro th", "th", "ราคา แม็คโคร วันนี้", true],
    ["sound gold en", "en", "gold price today", false],
    ["sound emas ms", "ms", "harga emas hari ini", false],
  ];
  for (const [label, lang, phrase, mustFail] of NEG20) {
    const hit = deniedHit(lang, phrase);
    if (mustFail && !hit) fail(`full-review guard negative test not denied (${label}): ${phrase}`);
    if (!mustFail && hit) fail(`full-review guard negative test wrongly denied (${label}): ${phrase}`);
  }
  for (const lang of ["ko", "th", "bn"])
    if (qs[lang]) fail(`full-review guard: questions[${lang}] stem must stay removed until a documented stem exists`);
  const man20 = JSON.parse(fs.readFileSync(path.join(root, "../docs/seo/phase-8/surfaces-coverage-manifest.json"), "utf8"));
  const f20 = man20.layers?.full_review_fix_2026_12_22 ?? {};
  const rows20 = [];
  for (const [combo, bySlug] of Object.entries(forms)) {
    if (combo.startsWith("_")) continue;
    for (const arr of Object.values(bySlug)) if (Array.isArray(arr)) rows20.push(...arr);
  }
  for (const key of Object.keys(forms).filter((k) => /^_(phase|cond)/.test(k)))
    for (const bySlug of Object.values(forms[key] ?? {}))
      for (const arr of Object.values(bySlug)) if (Array.isArray(arr)) rows20.push(...arr);
  if (f20.installed_before - f20.deleted_total !== f20.installed_after || f20.installed_after !== rows20.length)
    fail(`full-review manifest: installed equation 4270 - 97 = ${rows20.length} must reconcile (got ${f20.installed_before} - ${f20.deleted_total} = ${f20.installed_after})`);
  const delLayer20 = Object.values(f20.deleted_by_layer ?? {}).reduce((n, v) => n + v, 0);
  const after20 = Object.values(f20.layers_after ?? {}).reduce((n, v) => n + v, 0);
  if (delLayer20 !== f20.deleted_total || after20 !== f20.installed_after)
    fail("full-review manifest: deleted_by_layer and layers_after must sum to deleted_total/installed_after");
  if (f20.suspected_untouched !== true || f20.publishable !== false || f20.displayable_today !== 0 || f20.native_review_langs !== "0/97")
    fail("full-review manifest: suspected/publishable/displayable/native-review pins drift");
  console.log(`kw2 full-review guard: examined=${rows20.length} deleted=97 kwdata_rows_deleted=${f20.kwdata_rows_deleted} negative_tests=${NEG20.length} publishable=false displayable_today=0`);
}

// --- kwdata forecast/template guard (section 21, 2026-12-22) ---
// Full-review Deferred 1+2 closure: 156,067 confirmed kwdata rows deleted
// (forecast-prediction 116,411 present of 117,175 findings rows, the rest
// already deleted in #754 overlap; template-awkward 39,656 of 39,713).
// This section scans every keywords/*.json row so neither class returns
// via harvest or regeneration, and pins the generator fix at the source
// (expand-keywords-v3 composes no forecast phrase for any asset and
// applies a per-asset unit table). The predicate is the FULL class
// definition (audit forecast lexicon + each dictionary's own kw.forecast
// word; per-language dictionary unit words, parenthetical qualifier
// stripped as the generator emits; gold forecast exempt — real forecast
// surface, suspected 412 rows kept; unit rules structured-layer only).
// The audit's confirmed rows are deleted; rows matching the full
// definition but outside the audit's lexicon/language/currency coverage
// were NOT deleted (no unconfirmed deletion) and are pinned below as a
// per-rule/per-language residual baseline (25,848 rows: forecast 7,263,
// template 18,585 — incl. native-currency index phrases the audit did
// not flag). Any growth past baseline fails; shrinking it is welcome
// and the baseline must then be lowered in the same change.
{
  const FORECAST21 = ["prediction", "forecast", "price target", "prévision",
    "توقع", "pronóstico", "прогноз", "पूर्वानुमान", "prognose", "previsão",
    "পূর্বাভাস", "پیش گوئی", "预测", "tahmin", "utabiri", "預測", "ramalan",
    "dự báo", "پیش‌بینی", "prediksi", "전망", "proqnoz", "พยากรณ์",
    "predicción", "भविष्यवाणी", "予測"];
  const BUSHEL_OK21 = new Set(["wheat", "corn", "soybeans", "oats"]);
  const CWT_OK21 = new Set(["wheat", "rice", "milk", "sugar", "live-cattle",
    "feeder-cattle", "lean-hogs", "soybean-oil"]);
  const QUINTAL_OK21 = CWT_OK21;
  const catalogSrc21 = read("../catalog.js");
  const kindOf21 = {};
  for (const m of catalogSrc21.matchAll(/\ba\("[^"]+",\s*"([^"]+)",\s*"([^"]+)"/g)) kindOf21[m[1]] = m[2];
  for (const [helper, kind] of [["crypto", "crypto"], ["index", "index"], ["stock", "stock"], ["fx", "forex"]])
    for (const m of catalogSrc21.matchAll(new RegExp(`\\b${helper}\\("[^"]+",\\s*"([^"]+)"`, "g"))) kindOf21[m[1]] = kind;
  if (Object.keys(kindOf21).length !== 157) fail(`kwdata guard: catalog kind parse found ${Object.keys(kindOf21).length} slugs, expected 157`);
  const curOf21 = {};
  for (const m of countriesSrc.matchAll(/\{\s*code:\s*"([A-Z]{2})",\s*cur:\s*"(\w+)"/g)) curOf21[m[1]] = m[2];
  const unitWords21 = {}; // lang -> {bushel, cwt, quintal, point, liquid[]}
  const forecastWord21 = {}; // lang -> dictionary kw.forecast word
  for (const dir of ["src/i18n/lang-world", "src/i18n/lang"])
    for (const f of fs.readdirSync(path.join(root, dir)).filter((x) => x.endsWith(".json"))) {
      const lang = f.replace(/\.json$/, "");
      let d; try { d = JSON.parse(read(`${dir}/${f}`)); } catch { continue; }
      const strip = (v) => normS(String(v ?? "").split("(")[0]);
      unitWords21[lang] = {
        bushel: strip(d.ui?.u_bushel), cwt: strip(d.ui?.u_cwt),
        quintal: strip(d.ui?.u_quintal), point: strip(d.ui?.u_point),
        liquid: [strip(d.ui?.u_barrel), strip(d.ui?.u_gallon), normS(d.ui?.per_litre ?? "")].filter(Boolean),
      };
      if (d.kw?.forecast) forecastWord21[lang] = normS(d.kw.forecast);
    }
  const curNameCache21 = {};
  const curName21 = (lang, cc) => {
    const key = `${lang}|${cc}`;
    if (!(key in curNameCache21)) {
      try { curNameCache21[key] = normS(new Intl.DisplayNames([lang === "zh" ? "zh-CN" : lang === "zh-tw" ? "zh-TW" : lang], { type: "currency" }).of(curOf21[cc]) ?? ""); }
      catch { curNameCache21[key] = ""; }
    }
    return curNameCache21[key];
  };
  const forecastRe21 = {};
  const forecastHit21 = (lang, p) => {
    if (!forecastRe21[lang]) {
      const words = [...FORECAST21, forecastWord21[lang]].filter(Boolean)
        .map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
      forecastRe21[lang] = new RegExp(words.join("|"));
    }
    return forecastRe21[lang].test(p);
  };
  // Returns the violated rule name, or null. Same predicate for the data
  // scan and the injected-row negative tests below.
  const kwdata21Hit = (lang, cc, slug, structured, phrase) => {
    const p = normS(phrase);
    if (slug !== "gold" && forecastHit21(lang, p)) return "forecast-prediction";
    if (!structured) return null;
    const u = unitWords21[lang] ?? {};
    if (u.bushel && p.includes(u.bushel) && !BUSHEL_OK21.has(slug)) return "bushel-unit";
    if (u.cwt && p.includes(u.cwt) && !CWT_OK21.has(slug)) return "hundredweight-unit";
    if (u.quintal && u.quintal !== u.cwt && p.includes(u.quintal) && !QUINTAL_OK21.has(slug)) return "hundredweight-unit";
    if (u.point && p.includes(u.point) && kindOf21[slug] === "stock") return "stock-points";
    if (slug === "natural-gas" && (u.liquid ?? []).some((w) => p.includes(w))) return "natgas-liquid-unit";
    if ((kindOf21[slug] === "index" || kindOf21[slug] === "forex")) {
      const cn = curName21(lang, cc);
      if (cn && p.endsWith(cn)) return "index-forex-in-local-currency";
    }
    if (lang === "hi" && slug === "gold" && /बार\s+[\d.]+\s+प्रति ग्राम/.test(phrase)) return "hi-bar-per-gram";
    return null;
  };
  const BASELINE21 = {"forecast-prediction|am":152,"natgas-liquid-unit|am":7,"hundredweight-unit|am":18,"bushel-unit|am":44,"index-forex-in-local-currency|am":33,"stock-points|am":27,"index-forex-in-local-currency|ar":370,"natgas-liquid-unit|az":7,"bushel-unit|az":44,"index-forex-in-local-currency|az":33,"stock-points|az":28,"natgas-liquid-unit|bg":7,"hundredweight-unit|bg":18,"bushel-unit|bg":44,"index-forex-in-local-currency|bg":34,"stock-points|bg":27,"natgas-liquid-unit|bn":63,"hundredweight-unit|bn":162,"bushel-unit|bn":396,"index-forex-in-local-currency|bn":297,"stock-points|bn":243,"forecast-prediction|cs":156,"natgas-liquid-unit|cs":7,"bushel-unit|cs":44,"index-forex-in-local-currency|cs":34,"stock-points|cs":28,"natgas-liquid-unit|da":18,"hundredweight-unit|da":54,"index-forex-in-local-currency|da":102,"forecast-prediction|de":190,"natgas-liquid-unit|de":15,"index-forex-in-local-currency|de":167,"stock-points|de":140,"forecast-prediction|el":302,"natgas-liquid-unit|el":14,"bushel-unit|el":88,"index-forex-in-local-currency|el":66,"stock-points|el":54,"index-forex-in-local-currency|en":4182,"natgas-liquid-unit|es":154,"index-forex-in-local-currency|es":746,"stock-points|es":616,"natgas-liquid-unit|fa":14,"hundredweight-unit|fa":36,"index-forex-in-local-currency|fa":68,"stock-points|fa":54,"forecast-prediction|fi":158,"natgas-liquid-unit|fi":6,"index-forex-in-local-currency|fi":33,"stock-points|fi":28,"forecast-prediction|fil":1248,"natgas-liquid-unit|fil":32,"index-forex-in-local-currency|fil":272,"stock-points|fil":224,"index-forex-in-local-currency|fr":1385,"forecast-prediction|he":156,"natgas-liquid-unit|he":7,"hundredweight-unit|he":18,"bushel-unit|he":44,"index-forex-in-local-currency|he":34,"stock-points|he":27,"natgas-liquid-unit|hi":33,"index-forex-in-local-currency|hi":374,"forecast-prediction|hr":156,"natgas-liquid-unit|hr":7,"hundredweight-unit|hr":18,"bushel-unit|hr":44,"index-forex-in-local-currency|hr":33,"stock-points|hr":28,"forecast-prediction|hu":168,"natgas-liquid-unit|hu":6,"hundredweight-unit|hu":18,"index-forex-in-local-currency|hu":34,"stock-points|hu":28,"forecast-prediction|hy":152,"natgas-liquid-unit|hy":7,"hundredweight-unit|hy":18,"bushel-unit|hy":44,"index-forex-in-local-currency|hy":34,"stock-points|hy":27,"natgas-liquid-unit|id":7,"index-forex-in-local-currency|id":34,"stock-points|id":28,"forecast-prediction|it":728,"natgas-liquid-unit|it":12,"index-forex-in-local-currency|it":133,"stock-points|it":112,"forecast-prediction|ja":170,"natgas-liquid-unit|ja":7,"bushel-unit|ja":44,"index-forex-in-local-currency|ja":31,"stock-points|ja":27,"forecast-prediction|ka":151,"natgas-liquid-unit|ka":7,"hundredweight-unit|ka":18,"bushel-unit|ka":44,"index-forex-in-local-currency|ka":33,"stock-points|ka":27,"forecast-prediction|km":153,"natgas-liquid-unit|km":7,"hundredweight-unit|km":18,"bushel-unit|km":44,"index-forex-in-local-currency|km":34,"stock-points|km":27,"natgas-liquid-unit|ko":7,"hundredweight-unit|ko":18,"bushel-unit|ko":44,"index-forex-in-local-currency|ko":33,"stock-points|ko":27,"forecast-prediction|ml":153,"natgas-liquid-unit|ml":7,"hundredweight-unit|ml":18,"bushel-unit|ml":44,"index-forex-in-local-currency|ml":34,"stock-points|ml":27,"natgas-liquid-unit|ms":21,"bushel-unit|ms":132,"index-forex-in-local-currency|ms":102,"stock-points|ms":84,"forecast-prediction|my":155,"natgas-liquid-unit|my":7,"hundredweight-unit|my":18,"bushel-unit|my":44,"index-forex-in-local-currency|my":34,"stock-points|my":27,"natgas-liquid-unit|ne":7,"hundredweight-unit|ne":18,"bushel-unit|ne":44,"index-forex-in-local-currency|ne":34,"forecast-prediction|nl":889,"natgas-liquid-unit|nl":30,"index-forex-in-local-currency|nl":167,"stock-points|nl":140,"natgas-liquid-unit|no":6,"hundredweight-unit|no":18,"index-forex-in-local-currency|no":34,"stock-points|no":28,"forecast-prediction|pl":318,"natgas-liquid-unit|pl":14,"bushel-unit|pl":88,"index-forex-in-local-currency|pl":68,"stock-points|pl":56,"forecast-prediction|ps":153,"natgas-liquid-unit|ps":7,"hundredweight-unit|ps":18,"index-forex-in-local-currency|ps":33,"stock-points|ps":27,"natgas-liquid-unit|pt":63,"index-forex-in-local-currency|pt":305,"stock-points|pt":252,"forecast-prediction|ro":468,"natgas-liquid-unit|ro":12,"hundredweight-unit|ro":54,"index-forex-in-local-currency|ro":101,"stock-points|ro":84,"natgas-liquid-unit|ru":91,"bushel-unit|ru":572,"index-forex-in-local-currency|ru":442,"stock-points|ru":351,"forecast-prediction|si":152,"natgas-liquid-unit|si":7,"hundredweight-unit|si":18,"bushel-unit|si":44,"index-forex-in-local-currency|si":33,"stock-points|si":27,"forecast-prediction|sk":156,"natgas-liquid-unit|sk":7,"hundredweight-unit|sk":18,"bushel-unit|sk":44,"index-forex-in-local-currency|sk":33,"stock-points|sk":28,"forecast-prediction|sr":312,"natgas-liquid-unit|sr":14,"hundredweight-unit|sr":36,"bushel-unit|sr":88,"index-forex-in-local-currency|sr":68,"stock-points|sr":56,"forecast-prediction|sv":157,"natgas-liquid-unit|sv":6,"index-forex-in-local-currency|sv":34,"stock-points|sv":28,"natgas-liquid-unit|sw":28,"index-forex-in-local-currency|sw":136,"stock-points|sw":112,"forecast-prediction|ta":154,"natgas-liquid-unit|ta":7,"hundredweight-unit|ta":18,"bushel-unit|ta":44,"index-forex-in-local-currency|ta":34,"stock-points|ta":27,"natgas-liquid-unit|th":7,"hundredweight-unit|th":18,"bushel-unit|th":44,"index-forex-in-local-currency|th":32,"stock-points|th":27,"natgas-liquid-unit|tr":28,"index-forex-in-local-currency|tr":133,"stock-points|tr":112,"natgas-liquid-unit|uk":7,"hundredweight-unit|uk":18,"bushel-unit|uk":44,"index-forex-in-local-currency|uk":34,"stock-points|uk":27,"natgas-liquid-unit|ur":27,"index-forex-in-local-currency|ur":302,"forecast-prediction|uz":156,"natgas-liquid-unit|uz":3,"hundredweight-unit|uz":18,"index-forex-in-local-currency|uz":34,"stock-points|uz":28,"natgas-liquid-unit|vi":12,"hundredweight-unit|vi":36,"index-forex-in-local-currency|vi":68,"stock-points|vi":56,"index-forex-in-local-currency|zh":231,"natgas-liquid-unit|zh-tw":12,"index-forex-in-local-currency|zh-tw":99,"stock-points|zh-tw":81};
  let rows21 = 0; const hits21 = {};
  const hitCache21 = new Map();
  const kwFiles21 = fs.readdirSync(kwDir).filter((x) => x.endsWith(".json"));
  for (const f of kwFiles21) {
    const combo = f.replace(/(?:\.x\d+)?\.json$/, "");
    const cc = combo.split("-").pop().toUpperCase();
    const lang = combo.slice(0, combo.length - 3);
    let d; try { d = JSON.parse(read(`src/data/keywords/${f}`)); } catch { fail(`kwdata guard: ${f} unparseable`); continue; }
    for (const [k, arr] of Object.entries(d)) {
      if (!Array.isArray(arr)) continue;
      const structured = k.endsWith("__structured");
      const slug = structured ? k.slice(0, -"__structured".length) : k;
      for (const phrase of arr) {
        rows21++;
        const cacheKey = `${lang}|${cc}|${slug}|${structured ? 1 : 0}|${phrase}`;
        let hit = hitCache21.get(cacheKey);
        if (hit === undefined) { hit = kwdata21Hit(lang, cc, slug, structured, phrase); hitCache21.set(cacheKey, hit); }
        if (hit) hits21[`${hit}|${lang}`] = (hits21[`${hit}|${lang}`] ?? 0) + 1;
      }
    }
  }
  if (kwFiles21.length !== 936 || rows21 < 1000000) fail(`kwdata guard census not exercised: ${kwFiles21.length} files, ${rows21} rows`);
  let residual21 = 0;
  for (const [key, n] of Object.entries(hits21)) {
    residual21 += n;
    if (n > (BASELINE21[key] ?? 0)) fail(`kwdata guard ${key}: ${n} rows exceed residual baseline ${BASELINE21[key] ?? 0} — confirmed class returning`);
  }
  const NEG21 = [
    ["forecast en harvested", "en", "EG", "ethereum", false, "ethereum price prediction", "forecast-prediction"],
    ["forecast ar structured", "ar", "EG", "cocoa", true, "توقعات الكاكاو اليوم", "forecast-prediction"],
    ["forecast ms harvested", "ms", "MY", "polkadot", false, "prediksi harga polkadot", "forecast-prediction"],
    ["forecast gold exempt", "en", "EG", "gold", true, "Gold price forecast", null],
    ["bushel rapeseed en", "en", "EG", "rapeseed-oil", true, "Rapeseed oil price today bushel", "bushel-unit"],
    ["bushel cattle ar", "ar", "EG", "live-cattle", true, "سعر الماشية الحية اليوم بوشل", "bushel-unit"],
    ["bushel wheat ok", "en", "EG", "wheat", true, "Wheat price today bushel", null],
    ["hundredweight corn en", "en", "EG", "corn", true, "Corn price today hundredweight", "hundredweight-unit"],
    ["hundredweight cattle ok", "en", "EG", "live-cattle", true, "Live cattle price today hundredweight", null],
    ["quintal sugar ar ok", "ar", "EG", "sugar", true, "سعر السكر اليوم قنطار", null],
    ["quintal coffee ar", "ar", "EG", "coffee", true, "سعر القهوة اليوم قنطار", "hundredweight-unit"],
    ["points apple en", "en", "EG", "apple", true, "Apple price today points", "stock-points"],
    ["points apple ar", "ar", "EG", "apple", true, "سعر Apple اليوم نقطة", "stock-points"],
    ["points index ok", "en", "EG", "sp500", true, "S&P 500 price today points", null],
    ["natgas barrel en", "en", "EG", "natural-gas", true, "Natural gas price today barrel", "natgas-liquid-unit"],
    ["natgas baril fr", "fr", "FR", "natural-gas", true, "prix Gaz naturel aujourd'hui baril", "natgas-liquid-unit"],
    ["barrel crude ok", "en", "EG", "brent-oil", true, "Brent oil price today barrel", null],
    ["index local currency", "en", "EG", "sp500", true, "S&P 500 price today Egyptian Pound", "index-forex-in-local-currency"],
    ["gold local currency ok", "en", "EG", "gold", true, "Gold price today Egyptian Pound", null],
    ["euro stoxx points ok", "fr", "FR", "euro-stoxx-50", true, "prix Euro Stoxx 50 aujourd'hui points", null],
    ["hi bar per-gram", "hi", "IN", "gold", true, "सोना भाव बार 0.25 प्रति ग्राम", "hi-bar-per-gram"],
    ["hi per-gram ok", "hi", "IN", "gold", true, "सोना भाव प्रति ग्राम", null],
  ];
  for (const [label, lang, cc, slug, structured, phrase, want] of NEG21) {
    const got = kwdata21Hit(lang, cc, slug, structured, phrase);
    if (got !== want) fail(`kwdata guard negative test (${label}): want ${want}, got ${got}: ${phrase}`);
  }
  const man21 = JSON.parse(fs.readFileSync(path.join(root, "../docs/seo/phase-8/surfaces-coverage-manifest.json"), "utf8"));
  const f21 = man21.layers?.kwdata_close_2026_12_22 ?? {};
  if (f21.deleted_union !== 156067 || f21.forecast_deleted_present + f21.template_deleted_present !== f21.deleted_union
      || f21.rows_before - f21.deleted_union !== f21.rows_after || f21.rows_after !== rows21
      || residual21 > f21.residual_full_definition_baseline /* ratchet: residual may only shrink */
      || f21.suspected_untouched !== true || f21.publishable !== false || f21.displayable_today !== 0)
    fail("kwdata guard manifest: kwdata_close_2026_12_22 equations/pins drift");
  const gen21 = read("scripts/expand-keywords-v3.mjs");
  if (gen21.includes("ord(a, kw.forecast)")) fail("kwdata guard: expand-keywords-v3 composes forecast phrases again");
  for (const pin of ["CWT_MARKET", 'hasUnit(a, "bushel")', 'hasUnit(a, "barrel")', 'a.kind === "index"', 'a.kind === "stock"'])
    if (!gen21.includes(pin)) fail(`kwdata guard: expand-keywords-v3 unit-table pin missing: ${pin}`);
  console.log(`kw2 kwdata guard: files=${kwFiles21.length} rows=${rows21} residual=${residual21} baseline=${Object.values(BASELINE21).reduce((a, b) => a + b, 0)} negative_tests=${NEG21.length}`);
}

// --- Ledger-close guard (section 22, 2026-12-22) ---
// Deferred 3 of the full review: confirmed ledger defects deleted from
// kw2/records phrases[] (language mismatch incl. the English "1 CUR to CUR"
// template labelled non-en — deleted, not relabelled, because an identical
// en row already exists for every one; competitor, dated, wrong entity,
// reversed direction, parallel market, template duplicates/self-pairs) plus
// the 41 sample-verified rows. Suspected rows (CUR CUR code-pair, year-2026,
// live=alive/fresh templates) and quarantined DENIED rows stay. This section
// pins the records equation against the manifest and the absence of the
// confirmed patterns, with negative tests on the same predicate.
{
  const COMPETITOR21 = ["investing", "marketwatch", "lidl", "carrefour",
    "eurospin", "edeka", "แม็คโคร", "نوبیتکس", "업비트", "빗썸",
    "boursorama", "pingo doce"];
  const ledgerViolation21 = (slug, lang, intent, text) => {
    const t = text.trim();
    if (lang !== "en" && slug !== "usd" && /^1 [A-Z]{3} to [A-Z]{3}$/.test(t))
      return "english-1cur-template-non-en";
    if (slug === "usd" && (text.includes("USD USD") || text.includes("1 USD to USD")))
      return "usd-self-pair";
    if (lang === "ar" && /^[A-Z]{3} سعر$/.test(t)) return "ar-cur-rate-order";
    if (intent !== "DENIED" && COMPETITOR21.some((b) => normS(text).includes(b)))
      return "competitor-brand";
    if (slug === "sap" && normS(text).includes("nestle")) return "nestle-in-sap";
    if (slug === "usd-egp" && (text.includes("سعر الريال السعودي") || text.includes("سعر اليورو")))
      return "wrong-currency-ar-head";
    return null;
  };
  const NEG21 = [
    ["1cur ar", "usd-aed", "ar", "F8", "1 USD to AED", true],
    ["1cur en sound", "usd-aed", "en", "F8", "1 USD to AED", false],
    ["curcur suspected kept", "usd-aed", "ar", "F8", "USD AED", false],
    ["usd self pair", "usd", "am", "F8", "USD USD", true],
    ["ar cur rate", "usd-aed", "ar", "F8", "AED سعر", true],
    ["competitor investing", "aluminum", "en", "F10", "aluminum price investing", true],
    ["competitor denied quarantined", "aluminum", "tr", "DENIED", "alüminyum fiyatları - investing.com", false],
    ["nestle in sap", "sap", "ru", "F10", "цена nestle сегодня Казахстан", true],
    ["sound gold ar", "gold", "ar", "F1", "سعر الذهب اليوم في مصر", false],
  ];
  for (const [label, slug, lang, intent, phrase, mustFail] of NEG21) {
    const v = ledgerViolation21(slug, lang, intent, phrase);
    if (mustFail && !v) fail(`ledger-close guard negative test not rejected (${label}): ${phrase}`);
    if (!mustFail && v) fail(`ledger-close guard negative test wrongly rejected (${label}, ${v}): ${phrase}`);
  }
  const SAMPLE21 = [
    ["banana", "ar", "سعر الموزاريلا"], ["tron", "fr", "prix tronçonneuse husqvarna"],
    ["dax", "th", "ราคา honda dax 125 ตาราง ผ่อน"], ["polkadot", "ms", "prediksi polkadot hari ini"],
    ["eur-usd", "ms", "perkiraan harga eur usd"],
  ];
  let phrases21 = 0, denied21 = 0, viol21 = 0, dupExtra21 = 0;
  const sampleHits21 = new Set();
  for (const f of fs.readdirSync(recDir).filter((x) => x.endsWith(".json"))) {
    let rec; try { rec = JSON.parse(read(`src/data/kw2/records/${f}`)); } catch { continue; }
    const slug = f.replace(/\.json$/, "");
    const seen21 = new Set();
    for (const p of rec.phrases ?? []) {
      phrases21++;
      if (p.intent === "DENIED") denied21++;
      const v = ledgerViolation21(slug, p.lang, p.intent, p.text);
      if (v) { viol21++; if (viol21 <= 5) fail(`ledger-close guard ${v} records/${f} (${p.lang}): ${p.text}`); }
      if (p.intent !== "DENIED") {
        const k = `${p.lang}\u0000${normS(p.text)}`;
        if (seen21.has(k)) dupExtra21++; else seen21.add(k);
      }
      for (const [ss, sl, st] of SAMPLE21)
        if (slug === ss && p.lang === sl && p.text === st) sampleHits21.add(`${ss}/${sl}`);
    }
  }
  if (viol21 > 5) fail(`ledger-close guard: ${viol21} confirmed-pattern violations remain in records`);
  if (dupExtra21) fail(`ledger-close guard: ${dupExtra21} exact duplicate extra copies remain in records`);
  if (sampleHits21.size) fail(`ledger-close guard: sample-verified rows returned: ${[...sampleHits21].join(", ")}`);
  const man21 = JSON.parse(fs.readFileSync(path.join(root, "../docs/seo/phase-8/surfaces-coverage-manifest.json"), "utf8"));
  const l21 = man21.layers?.ledger_close_2026_12_22 ?? {};
  if (l21.phrases_before - l21.rows_deleted_union !== l21.phrases_after || l21.phrases_after !== phrases21)
    fail(`ledger-close manifest: records equation 220963 - 19552 = ${phrases21} must reconcile (got ${l21.phrases_before} - ${l21.rows_deleted_union} = ${l21.phrases_after})`);
  const occ21 = Object.values(l21.occurrences_by_category ?? {}).reduce((n, v) => n + v, 0);
  if (occ21 !== l21.pattern_occurrences_deleted)
    fail("ledger-close manifest: occurrences_by_category must sum to pattern_occurrences_deleted");
  if (l21.quarantined_denied_untouched !== denied21)
    fail(`ledger-close manifest: quarantined DENIED rows must stay ${l21.quarantined_denied_untouched} (got ${denied21})`);
  if (l21.suspected_untouched !== true || l21.publishable !== false || l21.displayable_today !== 0 || l21.native_review_langs !== "0/97")
    fail("ledger-close manifest: suspected/publishable/displayable/native-review pins drift");
  console.log(`kw2 ledger-close guard: phrases=${phrases21} deleted_union=${l21.rows_deleted_union} occurrences=${occ21} violations=${viol21} dup_extra=${dupExtra21} denied_kept=${denied21} negative_tests=${NEG21.length} publishable=false displayable_today=0`);
}

console.log(bad ? `check-kw2: ${bad} problem(s)` : `check-kw2: OK (${kw2Files.length} kw2 tables, SKIP=${skipA || "(none)"}, ${Object.keys(qs).filter((k) => !k.startsWith("_")).length} question-stem languages)`);
process.exit(bad ? 1 : 0);
