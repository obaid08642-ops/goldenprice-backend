// Phase 8 slice B: top languages x ALL instruments keyword harvest.
// OWNER RULE (2026-12-31): REAL searched phrases per asset x language x
// country from real sources only. NO auto-generation, NO translating
// keywords into other languages and counting them as harvested. The seed
// query (localized instrument name + price word) is only a query, never
// counted; every kept phrase is a verbatim autocomplete return for that
// language+market, labelled {p, s: source, m: market country}.
 // Google autocomplete + YouTube autocomplete (Bing
// osjson returned empty from this network 2026-12-31; DuckDuckGo ac is
// supported via --ddg). Existing corpus (src/data/keywords/<lang>-*.json,
// 1,291,886 phrases) is kept untouched; this writes only NEW phrases,
// source-tagged, deduped against that corpus and within the harvest,
// denylist-filtered, capped per slug/language.
// Usage (from web/): node scripts/harvest-keywords-toplangs.mjs [--langs=ar,en] [--ddg] [--dry]
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const TOP_LANGS = ["ar", "en", "es", "fr", "de", "pt", "hi", "ur", "tr", "id"];
// representative market per language for gl/kl localisation
export const LANG_GL = { ar: "eg", en: "us", es: "es", fr: "fr", de: "de", pt: "br", hi: "in", ur: "pk", tr: "tr", id: "id" };
export const CAP_PER_SLUG = 8;

export const normPhrase = (s) =>
  String(s).toLowerCase().normalize("NFKC").replace(/[ً-ٰٟ]/g, "")
    .replace(/[^\p{L}\p{N}/ ]/gu, " ").replace(/\s+/g, " ").trim();

export function seedFor(name, priceWord, title) {
  const ti = String(title || "").toLowerCase();
  const pi = ti.indexOf(String(priceWord).toLowerCase()), ai = ti.indexOf("{a}");
  return pi >= 0 && ai >= 0 && pi < ai ? `${priceWord} ${name}` : `${name} ${priceWord}`;
}

// rows: [{p, s}] s in google|youtube|duckduckgo. Drops: seed itself,
// denylisted, already in existing corpus (Set of normPhrase), dupes, junk.
export function filterNew(rows, { seed, existing, deny, nameTokens = [] }) {
  const seen = new Set(), out = [];
  const toks = nameTokens.map(normPhrase).filter((t) => t.length >= 3);
  for (const { p, s, m } of rows) {
    const t = String(p || "").trim().replace(/\s+/g, " ");
    const n = normPhrase(t);
    if (!n || n === normPhrase(seed) || t.length < 3 || t.length > 90) continue;
    // relevance: autocomplete drifts on code seeds (سعر USD/EGP -> سعر المنصات);
    // a kept phrase must mention the instrument name or a code token.
    if (toks.length && !toks.some((tok) => n.includes(tok))) continue;
    if (seen.has(n) || existing.has(n)) continue;
    if (deny.some((d) => d && n.includes(normPhrase(d)))) continue;
    seen.add(n); out.push({ p: t, s, m });
    if (out.length >= CAP_PER_SLUG) break;
  }
  return out;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function getJson(url) {
  for (let i = 0; i < 2; i++) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(12000), headers: { "user-agent": "Mozilla/5.0" } });
      if (r.ok) return await r.json();
      if (r.status === 429) await sleep(3000 * (i + 1));
    } catch {}
    await sleep(600 * (i + 1));
  }
  return null;
}
export async function suggestAll(seed, lang, { ddg = false } = {}) {
  const gl = LANG_GL[lang] || "us", q = encodeURIComponent(seed), rows = [];
  const g = await getJson(`https://suggestqueries.google.com/complete/search?client=firefox&q=${q}&hl=${lang}&gl=${gl}`);
  for (const p of g?.[1] || []) rows.push({ p, s: "google", m: gl });
  const y = await getJson(`https://suggestqueries.google.com/complete/search?client=firefox&ds=yt&q=${q}&hl=${lang}&gl=${gl}`);
  for (const p of y?.[1] || []) rows.push({ p, s: "youtube", m: gl });
  if (ddg) {
    const d = await getJson(`https://duckduckgo.com/ac/?q=${q}&kl=${gl}-${lang}`);
    for (const x of d || []) rows.push({ p: x.phrase, s: "duckduckgo", m: gl });
  }
  return rows;
}

async function main() {
  const root = path.dirname(fileURLToPath(import.meta.url)) + "/..";
  const args = process.argv.slice(2);
  const langs = (args.find((a) => a.startsWith("--langs="))?.slice(8) || TOP_LANGS.join(",")).split(",").filter(Boolean);
  const ddg = args.includes("--ddg"), dry = args.includes("--dry");
  const denyAll = JSON.parse(fs.readFileSync(`${root}/src/data/kw2/denylist.json`, "utf8"));
  const recDir = `${root}/src/data/kw2/records`;
  const slugs = fs.readdirSync(recDir).filter((f) => f.endsWith(".json")).map((f) => f.slice(0, -5)).sort();
  const outDir = `${root}/src/data/kw2/toplangs`;
  fs.mkdirSync(outDir, { recursive: true });
  const coverage = { provenance: "verbatim Google/YouTube autocomplete returns per language+market; seeds are queries only, never counted; no generated or translated phrases", generated: new Date().toISOString().slice(0, 10), instruments: slugs.length, langs: {} };

  for (const lang of langs) {
    const dict = JSON.parse(fs.readFileSync(`${root}/src/i18n/lang/${lang}.json`, "utf8"));
    // existing corpus for this language: slug -> Set(norm)
    const existing = new Map(); let existingPhrases = 0;
    for (const f of fs.readdirSync(`${root}/src/data/keywords`)) {
      if (!new RegExp(`^${lang}-[a-z]{2}(\\.x\\d+)?\\.json$`).test(f)) continue;
      const d = JSON.parse(fs.readFileSync(`${root}/src/data/keywords/${f}`, "utf8"));
      for (const [k, v] of Object.entries(d)) {
        if (k.endsWith("__structured")) continue;
        if (!existing.has(k)) existing.set(k, new Set());
        for (const p of v) { const n = normPhrase(p); if (!existing.get(k).has(n)) { existing.get(k).add(n); existingPhrases++; } }
      }
    }
    const deny = [...(denyAll["*"] || []), ...(denyAll[lang] || [])];
    const result = {}, bySource = {}; let newPhrases = 0, covered = 0;
    const queue = [...slugs];
    await Promise.all(Array.from({ length: 8 }, async () => {
      while (queue.length) {
        const slug = queue.shift();
        const rec = JSON.parse(fs.readFileSync(`${recDir}/${slug}.json`, "utf8"));
        const name = (rec.names || rec.names_reference || {})[lang] || (rec.names || {}).en || slug;
        const seed = seedFor(name, dict.kw.price, dict.ui.title);
        const rows = await suggestAll(seed, lang, { ddg });
        const fresh = filterNew(rows, { seed, existing: existing.get(slug) || new Set(), deny,
          nameTokens: [name, ...name.split(/[\s/]+/), ...slug.split("-")] });
        if (fresh.length) { result[slug] = fresh; covered++; newPhrases += fresh.length; for (const r of fresh) bySource[r.s] = (bySource[r.s] || 0) + 1; }
        await sleep(60);
      }
    }));
    const sorted = Object.fromEntries(Object.keys(result).sort().map((k) => [k, result[k]]));
    coverage.langs[lang] = { existingInstruments: existing.size, existingPhrases, newInstruments: covered, newPhrases, bySource };
    console.log(lang, JSON.stringify(coverage.langs[lang]));
    if (!dry) fs.writeFileSync(`${outDir}/${lang}.json`, JSON.stringify(sorted, null, 1));
  }
  if (!dry) {
    const prev = fs.existsSync(`${outDir}/coverage.json`) ? JSON.parse(fs.readFileSync(`${outDir}/coverage.json`, "utf8")) : { langs: {} };
    coverage.langs = { ...prev.langs, ...coverage.langs };
    fs.writeFileSync(`${outDir}/coverage.json`, JSON.stringify(coverage, null, 1));
  }
}
if (process.argv[1] === fileURLToPath(import.meta.url)) main();
