// Phase 8 slice A harvester — strongest 20 assets x all 97 languages.
// Sources: Google autocomplete, Bing osjson autocomplete, YouTube autocomplete
// (ds=yt). Real phrases only; every phrase source-tagged by its array key in
// web/src/data/keywords-top/<lang>.json { asset: { google:[], bing:[], youtube:[] } }.
// Extend-only: merging unions into existing files, never replaces/removes.
// Rate-limited (per-worker delay + jitter, bounded concurrency), cached on
// disk (resumable, cache hits make zero network requests), 429/403 circuit-
// breaks that source for the run. A source returning empty for the first 5
// assets of a language is skipped for the rest of that language (recorded).
// Usage (from web/): node scripts/harvest-top-assets.mjs [--langs=ar,en] [--assets=gold]
//   [--sources=google,bing,youtube] [--delay=200] [--concurrency=3]
//   [--max-requests=N] [--cache-dir=.cache/kw-top] [--out-dir=src/data/keywords-top]
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { TOP_ASSETS, SOURCES, seedsFor, relevant, parseSuggest, mergeCorpus, coverage } from "./kw-top-lib.mjs";

const root = new URL("..", import.meta.url).pathname;
const args = Object.fromEntries(process.argv.slice(2).map((a) => {
  const m = a.match(/^--([^=]+)(?:=(.*))?$/); return m ? [m[1], m[2] ?? "1"] : [a, "1"];
}));
const list = (v, dflt) => (v ? v.split(",").map((s) => s.trim()).filter(Boolean) : dflt);
const assets = list(args.assets, TOP_ASSETS);
const sources = list(args.sources, SOURCES).filter((s) => SOURCES.includes(s));
const delay = Number(args.delay ?? 200);
const concurrency = Math.max(1, Number(args.concurrency ?? 3));
const maxRequests = Number(args["max-requests"] ?? Infinity);
const cacheDir = path.resolve(root, args["cache-dir"] || ".cache/kw-top");
const outDir = path.resolve(root, args["out-dir"] || "src/data/keywords-top");
fs.mkdirSync(cacheDir, { recursive: true });
fs.mkdirSync(outDir, { recursive: true });

// Languages: 47 main (i18n/lang) + 50 world (i18n/lang-world) = 97.
const langDirs = [["lang", "main"], ["lang-world", "world"]];
const allLangs = [];
for (const [dir, set] of langDirs) {
  for (const f of fs.readdirSync(path.join(root, "src/i18n", dir)).filter((f) => f.endsWith(".json")).sort()) {
    allLangs.push({ code: f.replace(".json", ""), set, dictPath: path.join(root, "src/i18n", dir, f) });
  }
}
const langs = list(args.langs, allLangs.map((l) => l.code));
const langMeta = allLangs.filter((l) => langs.includes(l.code));
// BCP + primary country from existing data (languages.ts / countries.ts).
const langSrc = fs.readFileSync(path.join(root, "src/data/languages.ts"), "utf8");
const bcpOf = {};
for (const m of langSrc.matchAll(/code: "([^"]+)"[^}]*bcp: "([^"]+)"/g)) bcpOf[m[1]] ??= m[2];
const countriesSrc = fs.readFileSync(path.join(root, "src/data/countries.ts"), "utf8");
const primaryCountry = { en: "US" };
for (const m of countriesSrc.matchAll(/\{ code: "(\w+)", cur: "\w+", langs: \[([^\]]*)\]/g)) {
  for (const l of m[2].matchAll(/"([^"]+)"/g)) primaryCountry[l[1]] ??= m[1];
}

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";
// Bing osjson returns 204-empty without a bing.com Referer (verified
// 2026-12-31); Google/YouTube accept the same header set.
const HEADERS = { "User-Agent": UA, Accept: "*/*", Referer: "https://www.bing.com/" };
function urlFor(source, q, hl, gl) {
  const e = encodeURIComponent(q);
  if (source === "bing") return `https://api.bing.com/osjson.aspx?query=${e}&market=${gl ? `${hl}-${gl}` : hl}`;
  const ds = source === "youtube" ? "&ds=yt" : "";
  return `https://suggestqueries.google.com/complete/search?client=firefox${ds}&q=${e}&hl=${hl}${gl ? `&gl=${gl.toLowerCase()}` : ""}`;
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const stats = { requests: 0, cacheHits: 0, errors: {}, empty: {}, skippedLangSource: [], circuitBroken: [] };
const broken = new Set();
let budget = maxRequests;

async function fetchSuggest(source, q, hl, gl) {
  const url = urlFor(source, q, hl, gl);
  const key = crypto.createHash("sha256").update(url).digest("hex");
  const cacheFile = path.join(cacheDir, `${source}-${key}.json`);
  if (fs.existsSync(cacheFile)) { stats.cacheHits++; return JSON.parse(fs.readFileSync(cacheFile, "utf8")); }
  if (broken.has(source) || budget <= 0) return null; // null = not attempted
  budget--; stats.requests++;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const r = await fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(15000) });
      if (r.status === 204) { fs.writeFileSync(cacheFile, "[]"); return []; }
      if (r.status === 429 || r.status === 403) {
        if (!broken.has(source)) { broken.add(source); stats.circuitBroken.push(source); console.log(`CIRCUIT BREAK ${source}: HTTP ${r.status}`); }
        stats.errors[source] = (stats.errors[source] || 0) + 1;
        return null;
      }
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const phrases = parseSuggest(source, await r.json());
      fs.writeFileSync(cacheFile, JSON.stringify(phrases));
      await sleep(delay + Math.random() * delay * 0.5);
      return phrases;
    } catch (err) {
      if (attempt === 2) { stats.errors[source] = (stats.errors[source] || 0) + 1; return null; }
      await sleep(800 * (attempt + 1));
    }
  }
  return null;
}

async function runLang({ code, set, dictPath }) {
  const dict = JSON.parse(fs.readFileSync(dictPath, "utf8"));
  const hl = bcpOf[code] || code;
  const gl = primaryCountry[code] || null; // world langs: hl-only, no invented country
  const outFile = path.join(outDir, `${code}.json`);
  const existing = fs.existsSync(outFile) ? JSON.parse(fs.readFileSync(outFile, "utf8")) : {};
  const incoming = {};
  const emptyStreak = Object.fromEntries(sources.map((s) => [s, 0]));
  const skipped = new Set();
  for (const slug of assets) {
    incoming[slug] = {};
    for (const source of sources) {
      if (skipped.has(source)) continue;
      const got = [];
      let attempted = false;
      for (const seed of seedsFor(dict, slug)) {
        const phrases = await fetchSuggest(source, seed, hl, gl);
        if (phrases === null) continue;
        attempted = true;
        got.push(...relevant(phrases, dict, slug, seed));
      }
      incoming[slug][source] = got;
      if (attempted && !got.length) {
        stats.empty[source] = (stats.empty[source] || 0) + 1;
        if (++emptyStreak[source] >= 5 && assets.indexOf(slug) < 5) {
          skipped.add(source);
          stats.skippedLangSource.push(`${code}:${source}`);
        }
      } else if (got.length) emptyStreak[source] = 0;
    }
  }
  const merged = mergeCorpus(existing, incoming);
  // Only write when something was actually harvested or file already exists:
  // an all-empty run (network down) must not create/overwrite corpus files.
  const any = Object.values(merged).some((by) => Object.values(by).some((a) => a.length));
  if (any) fs.writeFileSync(outFile, JSON.stringify(merged, null, 1) + "\n");
  else console.log(`SKIP ${code}: no phrases harvested, existing file kept`);
  return merged;
}

const corpusByLang = {};
const queue = [...langMeta];
let done = 0;
await Promise.all(Array.from({ length: concurrency }, async () => {
  while (queue.length) {
    const meta = queue.shift();
    corpusByLang[meta.code] = await runLang(meta);
    if (++done % 10 === 0 || done === langMeta.length) console.log(`${done}/${langMeta.length} langs, requests=${stats.requests} cacheHits=${stats.cacheHits}`);
  }
}));
const cov = coverage(corpusByLang, langMeta.map((l) => l.code), assets);
const report = { generatedAt: new Date().toISOString(), sources, assets, stats, coverage: cov };
fs.writeFileSync(path.join(outDir, "_coverage.json"), JSON.stringify(report, null, 1) + "\n");
console.log(`done: filled ${cov.filled}/${cov.cells} asset-lang cells; requests=${stats.requests} cacheHits=${stats.cacheHits} errors=${JSON.stringify(stats.errors)} circuitBroken=${stats.circuitBroken.join(",") || "none"}`);
for (const s of sources) console.log(`  ${s}: filled ${cov.perSource[s].filled}/${cov.perSource[s].total} cells, ${cov.perSource[s].phrases} phrases`);
