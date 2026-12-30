#!/usr/bin/env node
// Duplicate-similarity guard (Phase 2 slice A). Owner concern: template
// pages (asset x country x language) may be folded as duplicate/thin by
// search and AI engines. This guard measures word-3-gram Jaccard
// similarity on a representative synthetic sample built from the real
// dictionaries (title + a1 answer + about template + FAQ = the shared
// template surface), before vs after the per-page computed unique-facts
// block (renderUniqueFacts). It fails if the after-median within the
// hardest family (same language, same asset, different country) exceeds
// the threshold, or if the unique block stops reducing similarity.
// With a dist/ directory present it also samples real built pages.
// Run: node scripts/check-duplicate-similarity.mjs [webRoot]
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = process.argv[2] || join(here, "..");
const THRESHOLD = 0.85;

const shingles = (text, n = 3) => {
  const words = text.toLowerCase().replace(/[^\p{L}\p{N}.%+-]+/gu, " ").split(/\s+/).filter(Boolean);
  const out = new Set();
  for (let i = 0; i + n <= words.length; i++) out.add(words.slice(i, i + n).join(" "));
  if (!out.size && words.length) out.add(words.join(" "));
  return out;
};
const jaccard = (a, b) => {
  if (!a.size || !b.size) return 0;
  let inter = 0;
  for (const x of a) if (b.has(x)) inter++;
  return inter / (a.size + b.size - inter);
};
const median = (xs) => { const s = [...xs].sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : 0; };

const dict = (lang) => {
  for (const dir of ["src/i18n/lang", "src/i18n/lang-world"]) {
    const p = join(root, dir, `${lang}.json`);
    if (existsSync(p)) return JSON.parse(readFileSync(p, "utf8")).ui;
  }
  return null;
};
const fill = (tpl, vars) => String(tpl ?? "").replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? k);

// Representative sample: 6 languages x gold in 4 countries (hardest
// family: same asset, same language, only country/currency/price differ)
// + tail assets. Prices are realistic distinct figures per country.
const LANGS = ["en", "ar", "fr", "de", "es", "tr"];
const COUNTRIES = [
  { code: "EG", cur: "EGP", price: "6,945.20", rate: "48.21", delta: "+2.4%", d7: "+1.8%", d30: "+4.2%", y1: "+38.5%", pos: "82%" },
  { code: "SA", cur: "SAR", price: "541.10", rate: "3.75", delta: "+0.9%", d7: "+1.8%", d30: "+4.2%", y1: "+38.5%", pos: "82%" },
  { code: "AE", cur: "AED", price: "529.85", rate: "3.67", delta: "+1.1%", d7: "+1.8%", d30: "+4.2%", y1: "+38.5%", pos: "82%" },
  { code: "KW", cur: "KWD", price: "44.32", rate: "0.31", delta: "+0.6%", d7: "+1.8%", d30: "+4.2%", y1: "+38.5%", pos: "82%" },
];
let fails = 0;
const check = (name, ok, extra = "") => { console.log(`${ok ? "OK  " : "FAIL"} ${name} ${extra}`); if (!ok) fails++; };

const beforeSims = [], afterSims = [];
for (const lang of LANGS) {
  const ui = dict(lang);
  if (!ui) { check(`dict ${lang}`, false); continue; }
  const pages = COUNTRIES.map((co) => {
    const vars = { a: "Gold", country: co.code, p: co.price, cur: co.cur, u: "gram", c: "USD" };
    const template = [
      fill(ui.title, vars), fill(ui.a1, vars), fill(ui.about_commodity, vars),
      fill(ui.q1, vars), fill(ui.a1, vars), ui.q3, ui.a3,
    ].join(" ");
    const facts = [
      ui.global_vs_local, ui.local_price, co.code, co.price, co.cur,
      ui.global_price, "4,412.30 USD", co.delta, `USD/${co.cur}`, co.rate,
      ui.hist_change, "+0.7%", ui.p_7d, co.d7, ui.p_30d, co.d30, ui.p_1y, co.y1,
      ui.range52, co.pos, "2,612.40-4,530.10 USD",
      ui.karat, "24", co.price, ui.karat, "21", co.price, ui.karat, "18", co.price,
      ui.updated_label, "2026-12-31 06:00 UTC",
    ].join(" ");
    return { before: template, after: `${template} ${facts}` };
  });
  for (let i = 0; i < pages.length; i++) for (let j = i + 1; j < pages.length; j++) {
    beforeSims.push(jaccard(shingles(pages[i].before), shingles(pages[j].before)));
    afterSims.push(jaccard(shingles(pages[i].after), shingles(pages[j].after)));
  }
}
const bMed = median(beforeSims), aMed = median(afterSims);
const aMax = Math.max(...afterSims);
console.log(`sample: ${LANGS.length} languages x ${COUNTRIES.length} countries gold pages, ${beforeSims.length} same-language pairs`);
console.log(`similarity median before=${bMed.toFixed(3)} after=${aMed.toFixed(3)} after-max=${aMax.toFixed(3)} threshold=${THRESHOLD}`);
check("unique-facts block reduces template similarity", aMed < bMed);
check("after-median under threshold", aMed < THRESHOLD);

// Real dist sample when available: gold pages across countries, ar+en.
const dist = join(root, "dist");
if (existsSync(dist)) {
  const texts = [];
  for (const lang of ["ar", "en"]) {
    const dir = join(dist, lang);
    if (!existsSync(dir)) continue;
    for (const cc of readdirSync(dir).slice(0, 40)) {
      const p = join(dir, cc, "gold", "index.html");
      if (!existsSync(p)) continue;
      const html = readFileSync(p, "utf8");
      const main = html.replace(/<script[\s\S]*?<\/script>/g, " ").replace(/<style[\s\S]*?<\/style>/g, " ").replace(/<[^>]+>/g, " ");
      texts.push(main);
      if (texts.length >= 12) break;
    }
  }
  if (texts.length >= 4) {
    const sims = [];
    for (let i = 0; i < texts.length; i++) for (let j = i + 1; j < texts.length; j++)
      sims.push(jaccard(shingles(texts[i]), shingles(texts[j])));
    console.log(`dist gold sample: ${texts.length} pages, median similarity=${median(sims).toFixed(3)} max=${Math.max(...sims).toFixed(3)}`);
    check("dist gold median under threshold", median(sims) < THRESHOLD);
  } else console.log("dist present but <4 gold pages sampled; synthetic sample only");
} else console.log("no dist/ — synthetic dictionary sample only (CI build provides dist)");

process.exit(fails ? 1 : 0);
