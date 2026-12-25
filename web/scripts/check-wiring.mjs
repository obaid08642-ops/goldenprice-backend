// Wiring consistency checks the other checkers miss:
//  1. languages.ts codes == dict files (both directions, per build set:
//     MAIN_LANGS ↔ i18n/lang/*.json, WORLD_LANGS ↔ i18n/lang-world/*.json)
//  2. every registered language is wired into at least one country (base
//     country langs, the WORLD_HOME_LANGS overlay, or WORLD_FULL_LANGS)
//  3. every keywords/*.json is valid JSON and its (lang, country) is a real matrix combo;
//     every matrix combo has a keyword file
//  4. every i18n key used in templates (t(lang, "…") / kwOf(lang, "…")) exists in en.json
//
// Two-set model: the registry in languages.ts is the union of the main set
// (radarprice.org) and the world set (world.radarprice.org). This checker
// validates the union against BOTH dictionary directories by parsing the
// registry source, so it is correct on the world branch whatever BUILD_SET
// the caller runs with (CI runs it unset). Check 3 stays scoped to the base
// country languages on purpose: the harvested keyword layer is a main-set
// artefact and world combos consume none of it.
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
const langSrc = read("src/data/languages.ts");
const mainPart = langSrc.split("const WORLD_LANGS")[0];
const worldPart = langSrc.split("const WORLD_LANGS")[1] ?? "";
const codesOf = (s) => [...s.matchAll(/\{ code: "([a-z-]+)"/g)].map((m) => m[1]);
const mainCodes = codesOf(mainPart);
const worldCodes = codesOf(worldPart);
const worldOnlyCodes = worldCodes.filter((c) => !mainCodes.includes(c));
const langCodes = [...new Set([...mainCodes, ...worldCodes])];
if (mainCodes.length < 40 || worldOnlyCodes.length < 30) fail(`languages.ts parse looks wrong (main ${mainCodes.length}, world-only ${worldOnlyCodes.length})`);
const fullLangs = [...(langSrc.match(/WORLD_FULL_LANGS[^=]*=\s*\[([^\]]*)\]/)?.[1].matchAll(/"([a-z-]+)"/g) ?? [])].map((x) => x[1]);
const homeBlock = countriesSrc.match(/WORLD_HOME_LANGS[^=]*=\s*\{([\s\S]*?)\n\};/)?.[1] ?? "";
const homeLangs = [...homeBlock.matchAll(/"([a-z-]+)"/g)].map((x) => x[1]);

// --- 1. dict files == registered languages, per set directory ---
const dictFilesIn = (dir) => { try { return fs.readdirSync(path.join(root, dir)).filter((f) => f.endsWith(".json")).map((f) => f.slice(0, -5)); } catch { return []; } };
const dictFiles = dictFilesIn("src/i18n/lang");
const worldDictFiles = dictFilesIn("src/i18n/lang-world");
for (const c of mainCodes) if (!dictFiles.includes(c)) fail(`language ${c} registered in MAIN_LANGS but src/i18n/lang/${c}.json is missing`);
for (const f of dictFiles) if (!mainCodes.includes(f)) fail(`dictionary ${f}.json exists in src/i18n/lang but ${f} is not registered in MAIN_LANGS`);
for (const c of worldOnlyCodes) if (!worldDictFiles.includes(c)) fail(`language ${c} registered in WORLD_LANGS but src/i18n/lang-world/${c}.json is missing`);
for (const f of worldDictFiles) if (!worldCodes.includes(f)) fail(`dictionary ${f}.json exists in src/i18n/lang-world but ${f} is not registered in WORLD_LANGS`);
for (const f of worldDictFiles) { try { JSON.parse(fs.readFileSync(path.join(root, "src/i18n/lang-world", f + ".json"), "utf8")); } catch (e) { fail(`lang-world/${f}.json is not valid JSON: ${e.message}`); } }
// Main-set dicts get the same validity check (previously only lang-world was
// parsed, so a corrupt main dictionary passed this gate).
for (const f of dictFiles) { try { JSON.parse(fs.readFileSync(path.join(root, "src/i18n/lang", f + ".json"), "utf8")); } catch (e) { fail(`lang/${f}.json is not valid JSON: ${e.message}`); } }

// --- 2. wiring both directions ---
// A language is wired when a country lists it in its base langs, the world
// home-language overlay publishes it on its home country, or it belongs to
// the world full set (published for every country on the world build).
const wired = new Set([...countries.flatMap((c) => c.langs), ...homeLangs, ...fullLangs]);
for (const c of langCodes) if (c !== "en" && !wired.has(c)) fail(`language ${c} is registered but no country lists it in langs, the world overlay, or the world full set`);
for (const l of wired) if (!langCodes.includes(l)) fail(`a country (or the world overlay/full set) lists language ${l} which is not registered in languages.ts`);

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
if (!en.ui || typeof en.ui !== "object") fail("en.json has no ui object");
if (!en.kw || typeof en.kw !== "object") fail("en.json has no kw object");
en.ui ??= {}; en.kw ??= {};
const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]);
const usedUi = new Set(), usedKw = new Set(), prefixes = new Set();
for (const f of walk(path.join(root, "src")).filter((f) => /\.(astro|ts)$/.test(f))) {
  const s = fs.readFileSync(f, "utf8");
  // Any quote style and spacing: t(lang, 'key') / t( lang , `key` ) used to
  // escape the scan entirely, so a missing key rendered raw unchecked.
  for (const m of s.matchAll(/\bt\(\s*lang\s*,\s*["'`]([A-Za-z0-9_-]+)["'`](\s*\+)?/g)) (m[2] ? prefixes : usedUi).add(m[1]);
  for (const m of s.matchAll(/\bkwOf\(\s*lang\s*,\s*["'`]([A-Za-z0-9_-]+)["'`]/g)) usedKw.add(m[1]);
}
for (const k of usedUi) if (!(k in en.ui)) fail(`template uses ui key "${k}" which is missing from en.json (renders as the raw key)`);
for (const p of prefixes) if (!Object.keys(en.ui).some((k) => k.startsWith(p))) fail(`template builds ui keys with prefix "${p}" but en.json has no such key family`);
for (const k of usedKw) if (!(k in en.kw)) fail(`template uses kw key "${k}" which is missing from en.json`);

// --- 5. AI/search crawler discovery wiring (Phase 4, 2026-12-19) ---
// robots.txt names every documented search/AI crawler explicitly (a named
// group replaces "*", so the Disallow lines repeat per group in the
// generator). Losing a name silently drops that crawler back to "*"
// coverage and to host-level controls keying off the agent name — the
// exact gap Bytespider/Amazonbot/cohere-ai/Diffbot/FacebookBot had, and
// DuckAssistBot/MistralAI-*/YouBot/AI2Bot had until this phase. ai.txt
// (both copies) must keep advertising the same machine entry points.
const robotsSrc = read("src/pages/robots.txt.ts");
for (const ua of ["Googlebot", "Bingbot", "YandexBot", "Naverbot", "Seznambot",
  "GPTBot", "OAI-SearchBot", "ChatGPT-User", "ClaudeBot", "Claude-SearchBot",
  "PerplexityBot", "Google-Extended", "CCBot", "Meta-ExternalAgent",
  "Bytespider", "Amazonbot", "cohere-ai", "Diffbot", "FacebookBot",
  "DuckAssistBot", "MistralAI-Index", "MistralAI-User", "MistralAI-Training",
  "YouBot", "AI2Bot",
  // 2026-12-21 AI-access pass: operator-documented fetch/index/agent
  // tokens that were still covered only by "*".
  "OAI-AdsBot", "Amzn-SearchBot", "Amzn-User", "Meta-WebIndexer",
  "Google-Agent", "Google-GeminiNotebook", "Google-CloudVertexBot",
  "Claude-Agent"])
  if (!robotsSrc.includes(`"${ua}"`)) fail(`robots.txt.ts no longer names crawler ${ua}`);
for (const f of ["public/ai.txt", "public/.well-known/ai.txt"]) {
  const ai = read(f);
  for (const ep of ["/llms.txt", "/llms-full.txt", "/sitemap.xml", "/sitemap-langs.json", "/openapi.json", "/mcp"])
    if (!ai.includes(ep)) fail(`${f} no longer advertises ${ep}`);
  if (!ai.includes("x-api-key")) fail(`${f} no longer states the MCP x-api-key requirement`);
}

// --- 6. root redirect document-latency prefetch (2026-12-20) ---
// The root shell prefetches the region-predicted destination document via
// speculation rules while /cdn-cgi/trace decides the country (PageSpeed
// flagged 70-150ms of root document-request latency). Pin the safety
// contract so a later edit cannot silently break it:
//  - PREFETCH only, never prerender (prerender would run destination JS,
//    ads and analytics before a real navigation);
//  - the guess is gated on a browser region subtag naming a published
//    country, and skipped on save-data / 2G (no wasted fetch);
//  - guess and final redirect share pickLang, and the trace (250ms cap)
//    stays the authoritative country signal ahead of region and US.
const rootSrc = read("src/pages/index.astro");
for (const marker of [
  'HTMLScriptElement.supports("speculationrules")',
  'spec.type = "speculationrules"',
  "prefetch: [{ source: \"list\"",
  'eagerness: "immediate"',
  "var guess = region && map.find",
  "conn.saveData",
  "pickLang(guess)",
  "dest(pickLang(guess), guess.code)",
  "go(dest(pickLang(c), c.code))",
  'fetch("/cdn-cgi/trace"',
  "ctl.abort(); }, 1200)",
])
  if (!rootSrc.includes(marker)) fail(`index.astro root prefetch/redirect marker missing: ${marker}`);
if (/prerender\s*:/.test(rootSrc) || rootSrc.includes('"prerender"'))
  fail("index.astro must speculation-PREFETCH the root destination, never prerender it (ads/analytics would run pre-navigation)");

// --- 7. poll jitter + failure backoff (scale, 2026-12-21) ---
// Every poller must jitter its wait (+-15%, cap +-30 s) so clients that
// landed together do not poll in lockstep, and secondary pollers must
// back off x2 to 5 min on failure instead of hitting a down API at full
// cadence forever. Pin the mechanism per poller and ban the old fixed
// setInterval form on those pages.
const jitter = "pollDelay + (Math.random() * 2 - 1) * j";
const liveSrc = read("src/scripts/live.ts");
if (!liveSrc.includes(`pollTimer = setTimeout(tick, ${jitter})`))
  fail("live.ts poll schedule lost its jitter (lockstep polling fleet)");
if (!liveSrc.includes("Math.min(pollDelay * 0.15, 30_000)"))
  fail("live.ts poll jitter cap (+-15%, max +-30 s) missing");
for (const [file, base] of [
  ["src/pages/[lang]/crypto.astro", "30_000"],
  ["src/pages/[lang]/currencies.astro", "60_000"],
  ["src/pages/[lang]/status.astro", "60_000"],
  ["src/scripts/mygold.ts", "60_000"],
]) {
  const src = read(file);
  if (!src.includes(`pollTimer = setTimeout(tick, ${jitter})`))
    fail(`${file} poll schedule lost its jitter (lockstep polling fleet)`);
  if (!src.includes(`pollDelay = ok ? ${base} : Math.min(pollDelay * 2, 300_000)`))
    fail(`${file} poll failure backoff (x2 to 5 min, reset on success) missing`);
  if (new RegExp(`setInterval\\(\\(\\) => \\{ if \\(\\!document\\.hidden\\) load\\(\\); \\}, ${base}\\)`).test(src))
    fail(`${file} is back on the fixed setInterval poll (no jitter, no backoff)`);
}

console.log(bad ? `check-wiring: ${bad} problem(s)` : `check-wiring: OK (${countries.length} countries, ${langCodes.length} languages, ${kwFiles.length} keyword files, ${usedUi.size} ui keys)`);
process.exit(bad ? 1 : 0);
