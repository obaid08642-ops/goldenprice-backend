// Phase 9 keyword expansion ROUND 2 — REAL harvested phrases only.
// Owner rule: verbatim autocomplete returns per asset x language x market
// from Google / Bing / YouTube / DuckDuckGo. Seeds (localized name + price
// word, +today/live/chart/history, alphabet-soup suffixes) are QUERIES
// only, never counted. No generation, no translation counted as harvested.
// Deduped against existing corpus (keywords/ 1.29M + keywords-top +
// kw2/toplangs phase 8). Output: src/data/kw2/round2/<lang>.json rows
// {p, s: source, m: market, ev: distinct source+market evidences}.
// Resumable disk cache in .cache/kw-round2/. Usage (from web/):
//   node scripts/harvest-round2.mjs [--langs=ar,en] [--dry] [--conc=16]
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

export const TOP_MARKETS = {
  ar: ["eg", "sa", "ae", "ma", "dz", "iq"],
  en: ["us", "gb", "in", "ae", "pk"],
  es: ["es", "mx", "ar", "co"],
  fr: ["fr", "ma", "dz", "tn"],
  de: ["de", "at"], pt: ["br", "pt"], hi: ["in"],
  ur: ["pk", "ae"], tr: ["tr"], id: ["id"],
};
export const EXTRA_MARKETS = {
  ru: ["ru", "kz"], zh: ["cn"], "zh-tw": ["tw"], ja: ["jp"], ko: ["kr"],
  it: ["it"], nl: ["nl", "be"], pl: ["pl"], fa: ["ir", "ae"], bn: ["bd", "in"],
  vi: ["vn"], th: ["th"], ms: ["my", "id"], uk: ["ua"], el: ["gr"], cs: ["cz"],
  hu: ["hu"], sv: ["se"], da: ["dk"], no: ["no"], fi: ["fi"], he: ["il"],
  sw: ["ke", "tz"], am: ["et"], az: ["az"], uz: ["uz"], my: ["mm"], km: ["kh"],
  si: ["lk"], ne: ["np"], fil: ["ph"], bg: ["bg"], hr: ["hr"], sr: ["rs"],
  sk: ["sk"], ps: ["af", "pk"], ta: ["in"], ml: ["in"],
};
export const TOP20 = ["gold", "silver", "bitcoin", "ethereum", "gasoline", "coffee",
  "copper", "corn", "wheat", "sp500", "platinum", "xrp", "natural-gas", "bnb",
  "solana", "palladium", "dogecoin", "brent-oil", "wti-oil", "nasdaq"];
export const TOP60 = [...TOP20, "aluminum", "zinc", "sugar", "rice", "cocoa",
  "soybeans", "steel", "lithium", "uranium", "cardano", "litecoin", "toncoin",
  "shiba-inu", "pepe", "dow-jones", "dax", "ftse-100", "nikkei-225", "hang-seng",
  "tasi", "egx30", "bist-100", "sensex", "nifty-50", "dollar-index", "eur-usd",
  "gbp-usd", "usd-jpy", "usd-egp", "usd-sar", "usd-aed", "usd-inr", "usd-pkr",
  "usd-try", "usd-idr", "usd-ngn", "tesla", "nvidia", "apple", "microsoft",
  "amazon", "alphabet", "meta", "saudi-aramco", "al-rajhi-bank", "iron-ore",
  "coal", "tea", "milk", "orange", "banana", "chicken", "lead", "cobalt"];
export const CAP_PER_SLUG = 60;
export const normPhrase = (s) => String(s).toLowerCase().normalize("NFKC")
  .replace(/[ً-ٰٟ]/g, "").replace(/[^‍\p{L}\p{N}/ ]/gu, " ")
  .replace(/\s+/g, " ").trim();

export function seedFor(name, priceWord, title) {
  const ti = String(title || "").toLowerCase();
  const pi = ti.indexOf(String(priceWord).toLowerCase()), ai = ti.indexOf("{a}");
  return pi >= 0 && ai >= 0 && pi < ai ? `${priceWord} ${name}` : `${name} ${priceWord}`;
}
// relevance: phrase mentions instrument (whole-word for short names like fr "Or")
export function mentions(norm, tokens) {
  const padded = ` ${norm} `;
  return tokens.some((t) => t.length >= 3 ? norm.includes(t) : padded.includes(` ${t} `));
}
export function acceptPhrase(p, { seed, existing, deny, tokens }) {
  const t = String(p || "").trim().replace(/\s+/g, " ");
  const n = normPhrase(t);
  if (!n || n === normPhrase(seed) || t.length < 3 || t.length > 90) return null;
  if (tokens.length && !mentions(n, tokens)) return null;
  if (existing.has(n)) return null;
  if (deny.some((d) => d && n.includes(normPhrase(d)))) return null;
  return { t, n };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const root = path.dirname(fileURLToPath(import.meta.url)) + "/..";
const cacheDir = `${root}/.cache/kw-round2`;
fs.mkdirSync(cacheDir, { recursive: true });
const broken = new Set(); // source circuit-breaker on 429 streak
const failStreak = {};
let httpReq = 0, cacheHits = 0;

async function fetchJson(url, source) {
  const key = crypto.createHash("sha1").update(url).digest("hex");
  const cf = `${cacheDir}/${key}.json`;
  if (fs.existsSync(cf)) { cacheHits++; try { return JSON.parse(fs.readFileSync(cf, "utf8")); } catch { return null; } }
  if (broken.has(source)) return null;
  for (let i = 0; i < 2; i++) {
    try {
      httpReq++;
      const r = await fetch(url, { signal: AbortSignal.timeout(12000),
        headers: { "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)", referer: "https://www.bing.com/" } });
      if (r.ok) {
        failStreak[source] = 0;
        const j = await r.json().catch(() => null);
        fs.writeFileSync(cf, JSON.stringify(j));
        return j;
      }
      if (r.status === 204) { fs.writeFileSync(cf, "null"); return null; } // bing empty market
      if (r.status === 429 || r.status === 403) {
        if (++failStreak[source] >= 25) { broken.add(source); console.log(`CIRCUIT BREAK ${source}`); }
        await sleep(4000 * (i + 1));
      }
    } catch { await sleep(700 * (i + 1)); }
  }
  return null;
}
export async function suggest(source, seed, lang, gl) {
  const q = encodeURIComponent(seed);
  if (source === "google") {
    const g = await fetchJson(`https://suggestqueries.google.com/complete/search?client=firefox&q=${q}&hl=${lang}&gl=${gl}`, source);
    return g?.[1] || [];
  }
  if (source === "youtube") {
    const g = await fetchJson(`https://suggestqueries.google.com/complete/search?client=firefox&ds=yt&q=${q}&hl=${lang}&gl=${gl}`, source);
    return g?.[1] || [];
  }
  if (source === "bing") {
    const market = `${lang}-${gl.toUpperCase()}`;
    const g = await fetchJson(`https://api.bing.com/osjson.aspx?query=${q}&market=${market}`, source);
    return g?.[1] || [];
  }
  const d = await fetchJson(`https://duckduckgo.com/ac/?q=${q}&kl=${gl}-${lang}`, source);
  return (d || []).map((x) => x.phrase).filter(Boolean);
}

export function loadExisting(lang) {
  const per = new Map(); let total = 0;
  const add = (slug, p) => {
    if (!per.has(slug)) per.set(slug, new Set());
    const n = normPhrase(p);
    if (n && !per.get(slug).has(n)) { per.get(slug).add(n); total++; }
  };
  const kwDir = `${root}/src/data/keywords`;
  for (const f of fs.readdirSync(kwDir)) {
    if (!new RegExp(`^${lang}-[a-z]{2}(\\.x\\d+)?\\.json$`).test(f)) continue;
    const d = JSON.parse(fs.readFileSync(`${kwDir}/${f}`, "utf8"));
    for (const [k, v] of Object.entries(d)) if (!k.endsWith("__structured")) for (const p of v) add(k, p);
  }
  const topF = `${root}/src/data/keywords-top/${lang}.json`;
  if (fs.existsSync(topF)) {
    const d = JSON.parse(fs.readFileSync(topF, "utf8"));
    for (const [slug, bySrc] of Object.entries(d)) for (const arr of Object.values(bySrc)) for (const p of arr) add(slug, p);
  }
  const tlF = `${root}/src/data/kw2/toplangs/${lang}.json`;
  if (fs.existsSync(tlF)) {
    const d = JSON.parse(fs.readFileSync(tlF, "utf8"));
    for (const [slug, rows] of Object.entries(d)) for (const r of rows) add(slug, r.p);
  }
  return { per, total };
}

async function main() {
  const args = process.argv.slice(2);
  const dry = args.includes("--dry");
  const conc = Number(args.find((a) => a.startsWith("--conc="))?.slice(7) || 16);
  const only = args.find((a) => a.startsWith("--langs="))?.slice(8)?.split(",").filter(Boolean);
  const denyAll = JSON.parse(fs.readFileSync(`${root}/src/data/kw2/denylist.json`, "utf8"));
  const recDir = `${root}/src/data/kw2/records`;
  const slugs = fs.readdirSync(recDir).filter((f) => f.endsWith(".json")).map((f) => f.slice(0, -5)).sort();
  const records = Object.fromEntries(slugs.map((s) => [s, JSON.parse(fs.readFileSync(`${recDir}/${s}.json`, "utf8"))]));
  const outDir = `${root}/src/data/kw2/round2`;
  fs.mkdirSync(outDir, { recursive: true });
  const coverage = { provenance: "verbatim Google/Bing/YouTube/DuckDuckGo autocomplete returns per language+market; seeds (incl alphabet-soup/question variants) are queries only, never counted; no generated or translated phrases; deduped vs keywords/ + keywords-top + kw2/toplangs",
    generated: new Date().toISOString().slice(0, 10), instruments: slugs.length, langs: {} };

  const plans = [];
  for (const [lang, markets] of Object.entries(TOP_MARKETS))
    plans.push({ lang, markets, tier: "top" });
  for (const [lang, markets] of Object.entries(EXTRA_MARKETS))
    if (fs.existsSync(`${root}/src/i18n/lang/${lang}.json`)) plans.push({ lang, markets, tier: "extra" });

  for (const { lang, markets, tier } of plans) {
    if (only && !only.includes(lang)) continue;
    const t0 = Date.now();
    const dict = JSON.parse(fs.readFileSync(`${root}/src/i18n/lang/${lang}.json`, "utf8"));
    const kw = dict.kw || {};
    const { per: existing, total: existingTotal } = loadExisting(lang);
    const deny = [...(denyAll["*"] || []), ...(denyAll[lang] || [])];
    // jobs: {slug, seed, source, market}
    const jobs = [];
    const nameOf = (slug) => (records[slug].names || {})[lang] || (records[slug].names || {}).en || slug;
    const baseSeed = (slug) => seedFor(nameOf(slug), kw.price || "price", dict.ui?.title);
    const assetSet = tier === "top" ? slugs : TOP60.slice(0, 40).filter((s) => records[s]);
    for (const slug of assetSet) for (const m of markets)
      jobs.push({ slug, seed: baseSeed(slug), source: "google", market: m });
    const focus = (tier === "top" ? TOP60 : TOP60.slice(0, 40)).filter((s) => records[s]);
    for (const slug of focus) for (const m of markets) {
      jobs.push({ slug, seed: baseSeed(slug), source: "youtube", market: m });
      if (tier === "top" && ["en","es","de","fr","pt"].includes(lang))
        jobs.push({ slug, seed: baseSeed(slug), source: "bing", market: m });
      if (tier === "top" && m === markets[0])
        jobs.push({ slug, seed: baseSeed(slug), source: "duckduckgo", market: m });
      const variants = (tier === "top" ? [kw.today, kw.chart] : [kw.today]).filter(Boolean);
      for (const v of variants)
        jobs.push({ slug, seed: `${baseSeed(slug)} ${v}`, source: "google", market: m });
    }
    if (tier === "top") {
      const primary = { ar: ["eg", "sa"], en: ["us", "in"], es: ["mx"], fr: ["fr"], de: ["de"], pt: ["br"], hi: ["in"], ur: ["pk"], tr: ["tr"], id: ["id"] }[lang] || [markets[0]];
      const letters = "abcdefghijklmnopqrstuvwxyz".split("");
      if (lang === "ar") letters.push(..."ابتثجحخدذرزسشصضطظعغفقكلمنهوي".split(""));
      if (lang === "ur") letters.push(..."ابپتٹثجچحخدڈذرڑزژسشصضطظعغفقکگلمنوہیے".split(""));
      for (const slug of TOP20.slice(0, 12)) for (const m of primary) for (const L of letters)
        jobs.push({ slug, seed: `${baseSeed(slug)} ${L}`, source: "google", market: m });
    }
    if (dry) { console.log(lang, tier, "jobs", jobs.length, "existing", existingTotal); continue; }
    const found = new Map(); // slug -> Map(norm -> {p,s,m,ev:Set})
    const queue = [...jobs];
    let done = 0;
    await Promise.all(Array.from({ length: conc }, async () => {
      while (queue.length) {
        const job = queue.shift();
        const phrases = await suggest(job.source, job.seed, lang, job.market);
        const name = nameOf(job.slug);
        const tokens = [...new Set([name, ...name.split(/[\s/]+/), ...job.slug.split("-")].map(normPhrase).filter((t) => t.length >= 2))];
        for (const p of phrases) {
          const ok = acceptPhrase(p, { seed: job.seed, existing: existing.get(job.slug) || new Set(), deny, tokens });
          if (!ok) continue;
          if (!found.has(job.slug)) found.set(job.slug, new Map());
          const byNorm = found.get(job.slug);
          const row = byNorm.get(ok.n) || { p: ok.t, s: job.source, m: job.market, ev: new Set() };
          row.ev.add(`${job.source}:${job.market}`);
          byNorm.set(ok.n, row);
        }
        if (++done % 2000 === 0) console.log(lang, done, "/", jobs.length, "http", httpReq, "cache", cacheHits);
        await sleep(15);
      }
    }));
    const result = {}; let newPhrases = 0; const bySource = {}, byMarket = {};
    for (const slug of [...found.keys()].sort()) {
      const rows = [...found.get(slug).values()]
        .sort((a, b) => b.ev.size - a.ev.size || a.p.localeCompare(b.p))
        .slice(0, CAP_PER_SLUG)
        .map((r) => ({ p: r.p, s: r.s, m: r.m, ev: r.ev.size }));
      if (rows.length) { result[slug] = rows; newPhrases += rows.length;
        for (const r of rows) { bySource[r.s] = (bySource[r.s] || 0) + 1; byMarket[r.m] = (byMarket[r.m] || 0) + 1; } }
    }
    fs.writeFileSync(`${outDir}/${lang}.json`, JSON.stringify(result));
    coverage.langs[lang] = { tier, markets, jobs: jobs.length, existingPhrases: existingTotal,
      instrumentsCovered: Object.keys(result).length, instrumentsTotal: slugs.length,
      newPhrases, bySource, byMarket };
    console.log(lang, tier, "jobs", jobs.length, "new", newPhrases, "instruments", Object.keys(result).length,
      "existing", existingTotal, `${Math.round((Date.now() - t0) / 1000)}s`, "http", httpReq, "cache", cacheHits, "broken", [...broken]);
  }
  if (!dry) fs.writeFileSync(`${outDir}/coverage.json`, JSON.stringify(coverage, null, 1));
  console.log("TOTAL http", httpReq, "cache", cacheHits, "broken", [...broken]);
}
if (process.argv[1] === fileURLToPath(import.meta.url)) main();
