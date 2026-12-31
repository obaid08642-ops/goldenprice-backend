// Round 2 supplement: currency instruments. Records carry no localized
// currency names (seed fell back to "USD/EGP"), so seed queries use ICU
// Intl.DisplayNames currency names in the target language. Seeds are
// queries only; kept phrases are verbatim autocomplete returns, source+
// market tagged, deduped vs corpus + round2, merged into round2 files.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { TOP_MARKETS, EXTRA_MARKETS, normPhrase, acceptPhrase, suggest, CAP_PER_SLUG, loadExisting } from "./harvest-round2.mjs";

const root = path.dirname(fileURLToPath(import.meta.url)) + "/..";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const TOP_CUR = ["egp", "sar", "aed", "kwd", "qar", "inr", "pkr", "try", "idr", "ngn",
  "eur", "gbp", "jpy", "cny", "rub", "brl", "mxn", "zar", "php", "bdt",
  "mad", "dzd", "iqd", "jod", "lbp", "syp", "yer", "omr", "bhd", "tnd"];

async function main() {
  const recDir = `${root}/src/data/kw2/records`;
  const curSlugs = fs.readdirSync(recDir).map((f) => f.replace(/\.json$/, ""))
    .filter((s) => /^usd-[a-z]{3}$/.test(s)).sort();
  const denyAll = JSON.parse(fs.readFileSync(`${root}/src/data/kw2/denylist.json`, "utf8"));
  const covPath = `${root}/src/data/kw2/round2/coverage.json`;
  const cov = JSON.parse(fs.readFileSync(covPath, "utf8"));
  const plans = [...Object.entries(TOP_MARKETS).map(([lang, markets]) => ({ lang, markets, slugs: curSlugs })),
    ...Object.entries(EXTRA_MARKETS).filter(([lang]) => fs.existsSync(`${root}/src/i18n/lang/${lang}.json`))
      .map(([lang, markets]) => ({ lang, markets, slugs: TOP_CUR.map((c) => `usd-${c}`).filter((s) => curSlugs.includes(s)) }))];
  for (const { lang, markets, slugs } of plans) {
    const dict = JSON.parse(fs.readFileSync(`${root}/src/i18n/lang/${lang}.json`, "utf8"));
    const price = dict.kw?.price || "price";
    let dn; try { dn = new Intl.DisplayNames([lang], { type: "currency" }); } catch { continue; }
    const outPath = `${root}/src/data/kw2/round2/${lang}.json`;
    const data = fs.existsSync(outPath) ? JSON.parse(fs.readFileSync(outPath, "utf8")) : {};
    const deny = [...(denyAll["*"] || []), ...(denyAll[lang] || [])];
    const corpus = loadExisting(lang);
    const jobs = [];
    for (const slug of slugs) {
      const code = slug.slice(4).toUpperCase();
      let curName = code; try { curName = dn.of(code) || code; } catch {}
      let usdName = "USD"; try { usdName = dn.of("USD") || "USD"; } catch {}
      const seeds = [...new Set([`${price} ${curName}`, `${price} ${usdName}`])];
      for (const seed of seeds) for (const m of markets)
        jobs.push({ slug, seed, market: m, curName, usdName, code });
    }
    const found = new Map();
    const queue = [...jobs];
    await Promise.all(Array.from({ length: 20 }, async () => {
      while (queue.length) {
        const job = queue.shift();
        const phrases = await suggest("google", job.seed, lang, job.market);
        const existing = new Set([...(corpus.per.get(job.slug) || []), ...(data[job.slug] || []).map((r) => normPhrase(r.p))]);
        const tokens = [...new Set([job.curName, job.usdName, job.code, "usd",
          ...job.curName.split(/[\s/]+/), ...job.usdName.split(/[\s/]+/)].map(normPhrase).filter((t) => t.length >= 2))];
        for (const p of phrases) {
          const ok = acceptPhrase(p, { seed: job.seed, existing, deny, tokens });
          if (!ok) continue;
          if (!found.has(job.slug)) found.set(job.slug, new Map());
          const byNorm = found.get(job.slug);
          const row = byNorm.get(ok.n) || { p: ok.t, s: "google", m: job.market, ev: new Set() };
          row.ev.add(`google:${job.market}`); byNorm.set(ok.n, row);
        }
        await sleep(15);
      }
    }));
    let added = 0;
    for (const [slug, byNorm] of found) {
      const rows = [...byNorm.values()].map((r) => ({ p: r.p, s: r.s, m: r.m, ev: r.ev.size }));
      const before = (data[slug] || []).length;
      data[slug] = [...(data[slug] || []), ...rows]
        .sort((a, b) => b.ev - a.ev).slice(0, CAP_PER_SLUG);
      added += Math.max(0, data[slug].length - before);
    }
    const sorted = Object.fromEntries(Object.keys(data).sort().map((k) => [k, data[k]]));
    fs.writeFileSync(outPath, JSON.stringify(sorted));
    if (cov.langs[lang]) {
      cov.langs[lang].currencySupplementJobs = jobs.length;
      cov.langs[lang].currencySupplementAdded = added;
      cov.langs[lang].newPhrases = Object.values(sorted).reduce((a, r) => a + r.length, 0);
      cov.langs[lang].instrumentsCovered = Object.keys(sorted).length;
      const bySource = {}, byMarket = {};
      for (const rows of Object.values(sorted)) for (const r of rows) {
        bySource[r.s] = (bySource[r.s] || 0) + 1; byMarket[r.m] = (byMarket[r.m] || 0) + 1;
      }
      cov.langs[lang].bySource = bySource; cov.langs[lang].byMarket = byMarket;
    }
    console.log(lang, "currency jobs", jobs.length, "added", added, "instruments", Object.keys(sorted).length);
  }
  fs.writeFileSync(covPath, JSON.stringify(cov, null, 1));
}
main();
