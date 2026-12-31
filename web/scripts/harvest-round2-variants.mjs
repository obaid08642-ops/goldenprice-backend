// Round 2 second pass: more in-language question/intent seed variants
// (live/history/forecast/calculator/news/convert/futures from dict kw)
// for top-60 assets in top languages x markets, plus alphabet-soup for
// assets 13-30 in primary markets. Seeds are queries only; kept phrases
// verbatim autocomplete returns, deduped vs corpus + round2, merged in.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { TOP_MARKETS, TOP20, TOP60, normPhrase, acceptPhrase, suggest, seedFor, CAP_PER_SLUG, loadExisting } from "./harvest-round2.mjs";

const root = path.dirname(fileURLToPath(import.meta.url)) + "/..";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const PRIMARY = { ar: ["eg", "sa"], en: ["us", "in"], es: ["mx"], fr: ["fr"], de: ["de"], pt: ["br"], hi: ["in"], ur: ["pk"], tr: ["tr"], id: ["id"] };

async function main() {
  const recDir = `${root}/src/data/kw2/records`;
  const records = Object.fromEntries(TOP60.map((s) => [s, JSON.parse(fs.readFileSync(`${recDir}/${s}.json`, "utf8"))]));
  const denyAll = JSON.parse(fs.readFileSync(`${root}/src/data/kw2/denylist.json`, "utf8"));
  const covPath = `${root}/src/data/kw2/round2/coverage.json`;
  const cov = JSON.parse(fs.readFileSync(covPath, "utf8"));
  for (const [lang, markets] of Object.entries(TOP_MARKETS)) {
    const dict = JSON.parse(fs.readFileSync(`${root}/src/i18n/lang/${lang}.json`, "utf8"));
    const kw = dict.kw || {};
    const outPath = `${root}/src/data/kw2/round2/${lang}.json`;
    const data = JSON.parse(fs.readFileSync(outPath, "utf8"));
    const corpus = loadExisting(lang);
    const deny = [...(denyAll["*"] || []), ...(denyAll[lang] || [])];
    const nameOf = (slug) => (records[slug].names || {})[lang] || (records[slug].names || {}).en || slug;
    const jobs = [];
    const variants = [kw.live, kw.history, kw.forecast, kw.calculator, kw.news, kw.convert]
      .filter(Boolean).filter((v, i, a) => a.indexOf(v) === i);
    for (const slug of TOP60) {
      const base = seedFor(nameOf(slug), kw.price || "price", dict.ui?.title);
      for (const v of variants) for (const m of markets)
        jobs.push({ slug, seed: `${base} ${v}`, market: m, source: "google" });
      // question form seed: price word + name reversed order already in base
      // for some langs; add name-only seed in primary markets
      for (const m of PRIMARY[lang]) jobs.push({ slug, seed: nameOf(slug), market: m, source: "youtube" });
    }
    const letters = "abcdefghijklmnopqrstuvwxyz".split("");
    if (lang === "ar") letters.push(..."ابتثجحخدذرزسشصضطظعغفقكلمنهوي".split(""));
    if (lang === "ur") letters.push(..."ابپتٹثجچحخدڈذرڑزژسشصضطظعغفقکگلمنوہیے".split(""));
    for (const slug of TOP20.slice(12).concat(TOP60.slice(20, 30))) {
      const base = seedFor(nameOf(slug), kw.price || "price", dict.ui?.title);
      for (const m of PRIMARY[lang]) for (const L of letters)
        jobs.push({ slug, seed: `${base} ${L}`, market: m, source: "google" });
    }
    const found = new Map(); const queue = [...jobs];
    await Promise.all(Array.from({ length: 20 }, async () => {
      while (queue.length) {
        const job = queue.shift();
        const phrases = await suggest(job.source, job.seed, lang, job.market);
        const existing = new Set([...(corpus.per.get(job.slug) || []),
          ...(data[job.slug] || []).map((r) => normPhrase(r.p))]);
        const name = nameOf(job.slug);
        const tokens = [...new Set([name, ...name.split(/[\s/]+/), ...job.slug.split("-")]
          .map(normPhrase).filter((t) => t.length >= 2))];
        for (const p of phrases) {
          const ok = acceptPhrase(p, { seed: job.seed, existing, deny, tokens });
          if (!ok) continue;
          if (!found.has(job.slug)) found.set(job.slug, new Map());
          const byNorm = found.get(job.slug);
          const row = byNorm.get(ok.n) || { p: ok.t, s: job.source, m: job.market, ev: new Set() };
          row.ev.add(`${job.source}:${job.market}`); byNorm.set(ok.n, row);
        }
        await sleep(15);
      }
    }));
    let added = 0;
    for (const [slug, byNorm] of found) {
      const rows = [...byNorm.values()].map((r) => ({ p: r.p, s: r.s, m: r.m, ev: r.ev.size }));
      const before = (data[slug] || []).length;
      data[slug] = [...(data[slug] || []), ...rows].sort((a, b) => b.ev - a.ev).slice(0, CAP_PER_SLUG);
      added += Math.max(0, data[slug].length - before);
    }
    const sorted = Object.fromEntries(Object.keys(data).sort().map((k) => [k, data[k]]));
    fs.writeFileSync(outPath, JSON.stringify(sorted));
    if (cov.langs[lang]) {
      cov.langs[lang].variantPassJobs = jobs.length;
      cov.langs[lang].variantPassAdded = added;
      cov.langs[lang].newPhrases = Object.values(sorted).reduce((a, r) => a + r.length, 0);
      cov.langs[lang].instrumentsCovered = Object.keys(sorted).length;
      const bySource = {}, byMarket = {};
      for (const rows of Object.values(sorted)) for (const r of rows) {
        bySource[r.s] = (bySource[r.s] || 0) + 1; byMarket[r.m] = (byMarket[r.m] || 0) + 1;
      }
      cov.langs[lang].bySource = bySource; cov.langs[lang].byMarket = byMarket;
    }
    console.log(lang, "variant jobs", jobs.length, "added", added);
  }
  fs.writeFileSync(covPath, JSON.stringify(cov, null, 1));
}
main();
