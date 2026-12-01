// Keyword expander v3 — STRUCTURED depth layer (layer B) for web/src/data/keywords/.
//
// The v2 harvester stores real Google-Autocomplete phrases per asset (layer A).
// This script adds a second, clearly-marked layer: phrases COMPOSED from the
// language dictionary's own verified components (asset name, kw vocabulary,
// unit words) crossed with each asset's own dimensions from catalog.js
// (karats, bar weights, units). They are NOT Autocomplete returns — that is
// exactly why they live under `<slug>__structured` keys, never mixed into
// the Autocomplete arrays. A reviewer can tell the provenance of every
// phrase in the file at a glance.
//
// Composition rules:
//  - Word order follows the language's own ui.title (price-before-asset or
//    asset-before-price), the same rule harvest-keywords-v2.mjs uses.
//  - Every component comes from the language dict (kw.* / ui.u_* /
//    ui.bar_buy / ui.bar_sell) or from catalog.js (karats, units) or from
//    the small verified OVERLAYS tables below (city names, brands, coins,
//    making-charges wording — only where a human verified the term).
//  - Phrases are telegraphic search queries: prepositions are dropped
//    ("gold price today Egypt", not "gold price today in Egypt") because
//    the dict carries no bare "in" word and searchers type it that way.
//  - Structured phrases are deduplicated against layer A and within B.
//  - Nothing here creates pages: phrases feed the existing related-search
//    row (AssetPage.astro fills from `__structured` after layer A).
//
// NOTE for harvest-keywords-v2.mjs: its resumable check counts
// Object.keys(file) >= 150. After v3 runs, files also carry __structured
// keys, so that check must count only non-__structured keys if v2 is
// ever re-run on the same tree.
//
// Usage (from web/): node scripts/expand-keywords-v3.mjs [--only=lang-cc,...] [--force]
//   --only   expand only these combos (comma-separated, e.g. ar-eg,en-sa)
//   --force  rebuild the structured layer even where it already exists
// Resumable: combos whose file already has __structured keys are skipped.
import fs from "node:fs";
import { CATALOG } from "../../catalog.js";

const root = new URL("..", import.meta.url).pathname;
const countriesSrc = fs.readFileSync(root + "src/data/countries.ts", "utf8");
const COUNTRIES = [...countriesSrc.matchAll(/\{\s*code:\s*"(\w+)",\s*cur:\s*"(\w+)",[^}]*?langs:\s*\[([^\]]*)\]/g)].map((m) => ({
  code: m[1], cur: m[2],
  langs: m[3].split(",").map((s) => s.trim().replace(/"/g, "")).filter(Boolean),
}));
const BCP = { zh: "zh-CN", "zh-tw": "zh-TW" };
const args = process.argv.slice(2);
const only = ((args.find((a) => a.startsWith("--only=")) || "").replace("--only=", "")).split(",").filter(Boolean);
const force = args.includes("--force");
const dict = (l) => JSON.parse(fs.readFileSync(`${root}src/i18n/lang/${l}.json`, "utf8"));
const norm = (s) => s.toLowerCase().replace(/\s+/g, " ").trim();

// ---- Verified overlays (human-checked terms only; grows by market) ----
// City names per country, in the combo's language where verified, else Latin.
const CITIES = {
  EG: { ar: ["القاهرة", "الإسكندرية", "الجيزة"], en: ["Cairo", "Alexandria", "Giza"] },
  SA: { ar: ["الرياض", "جدة"], en: ["Riyadh", "Jeddah"] },
  AE: { ar: ["دبي", "أبوظبي"], en: ["Dubai", "Abu Dhabi"] },
  TR: { tr: ["İstanbul", "Ankara", "İzmir"], en: ["Istanbul", "Ankara", "Izmir"] },
  US: { en: ["New York", "Los Angeles", "Chicago"] },
  IN: { en: ["Mumbai", "Delhi", "Chennai"] },
  PK: { en: ["Karachi", "Lahore", "Islamabad"] },
  NG: { en: ["Lagos", "Abuja", "Kano"] },
  BR: { pt: ["São Paulo", "Rio de Janeiro", "Salvador"] },
  MX: { es: ["Ciudad de México", "Guadalajara", "Monterrey"] },
  ID: { id: ["Jakarta", "Surabaya", "Bandung"] },
  IQ: { ar: ["بغداد", "البصرة", "أربيل"] },
  MA: { fr: ["Casablanca", "Rabat", "Marrakech"], ar: ["الدار البيضاء", "الرباط", "مراكش"] },
  DZ: { fr: ["Alger", "Oran", "Constantine"], ar: ["الجزائر", "وهران", "قسنطينة"] },
  TN: { fr: ["Tunis", "Sfax", "Sousse"], ar: ["تونس", "صفاقس", "سوسة"] },
};
// "Swiss bars" wording per language (default: the Latin proper adjective).
const SWISS = { ar: "سويسري" };
// Gram word per language where everyday search usage differs from the
// dictionary's MSA term (ar: Egyptians search جرام, the dict has غرام).
const GRAM = { ar: "جرام" };
// Kilo word per language (ar: Egyptians search كيلو, the dict has كيلوغرام).
const KILO = { ar: "كيلو" };
// Fractional bar weights spelled as words (ar: ربع/نصف جرام, not 0.25/0.5).
const WEIGHT_WORDS = { ar: { "0.25": "ربع", "0.5": "نصف" } };
// Definite-article prefix stripped when the asset name follows the bar
// word in an idafa compound (ar: سبيكة ذهب, not سبيكة الذهب).
const BARE_PREFIX = { ar: "ال" };
// Global Swiss-bar brands (Latin names, universal).
const SWISS_BRANDS = ["PAMP", "Valcambi", "Metalor"];
// Market overlays: brand phrases + coin/making phrases, literal and verified.
const OVERLAYS = {
  "ar-eg": {
    gold: [
      "سعر الجنيه الذهب اليوم في مصر",
      "سعر جنيه ذهب عيار 21",
      "سعر نصف جنيه ذهب",
      "سعر ربع جنيه ذهب",
      "سعر الذهب اليوم بالمصنعية",
      "سعر الذهب جولد إيرا اليوم",
      "سعر الذهب بي تي سي اليوم",
      // Pilot's exact forms the generic templates cannot produce
      // (the في preposition, bare شراء/بيع verbs, plural أسعار).
      "سعر الذهب اليوم بالجنيه المصري",
      "سعر الذهب في القاهرة اليوم",
      "سعر الذهب في الإسكندرية اليوم",
      "سعر سبيكة الذهب اليوم",
      "أسعار سبائك الذهب في مصر",
      "سعر شراء الذهب اليوم في مصر",
      "سعر بيع الذهب اليوم في مصر",
      "سعر شراء الذهب المستعمل اليوم",
      "سعر الذهب المستعمل اليوم في مصر",
      "سعر الذهب عيار 24 اليوم في مصر",
      "سعر الذهب عيار 22 اليوم في مصر",
      "سعر الذهب عيار 21 اليوم في مصر",
      "سعر الذهب عيار 18 اليوم في مصر",
      "سعر الذهب عيار 14 اليوم في مصر",
      "سعر أونصة الذهب اليوم في مصر",
    ],
  },
  "en-eg": {
    gold: ["Gold Era gold price today", "BTC gold price today Egypt"],
  },
};

const BAR_WEIGHTS_G = [0.25, 0.5, 1, 2.5, 5, 10, 20, 50, 100, 250, 500, 1000];
const GOLD_KARATS = [24, 22, 21, 18, 14];
const SILVER_FINENESS = [999, 925];

function buildStructured({ l, cc, cur }) {
  const d = dict(l), kw = d.kw || {}, ui = d.ui || {};
  const hl = BCP[l] || l;
  let dn, curName = "", countryName = "";
  try { dn = new Intl.DisplayNames([hl], { type: "region" }); countryName = dn.of(cc) || ""; } catch {}
  try { const dc = new Intl.DisplayNames([hl], { type: "currency" }); curName = dc.of(cur) || ""; } catch {}
  const ti = ui.title || "", pi = kw.price ? ti.toLowerCase().indexOf(kw.price.toLowerCase()) : -1, ai = ti.indexOf("{a}");
  const priceFirst = pi >= 0 && ai >= 0 && pi < ai;
  const name = (a) => (d.assets && d.assets[a.slug]) || a.name;
  // ord(P, A, ...rest): price word + asset name in the language's order, then modifiers.
  const ord = (a, ...rest) => {
    const head = priceFirst ? [kw.price, name(a)] : [name(a), kw.price];
    return [...head, ...rest].filter(Boolean).join(" ");
  };
  const U = (k) => ui[k] || "";
  const cities = (CITIES[cc] && (CITIES[cc][l] || CITIES[cc].en)) || [];
  const swiss = SWISS[l] || "Swiss";
  const out = {};
  const add = (slug, phrases) => {
    const list = (out[slug] ??= []);
    for (const p of phrases) { const t = (p || "").replace(/\s+/g, " ").trim(); if (t) list.push(t); }
  };

  for (const a of CATALOG) {
    const P = [];
    const base = ord(a);
    const baseT = ord(a, kw.today);
    const baseTC = countryName ? ord(a, kw.today, countryName) : baseT;
    if (a.kind === "precious") {
      // Market overlays first (brands, coins, making charges — literal,
      // verified): the cap below must never trim them.
      const ov = OVERLAYS[`${l}-${cc.toLowerCase()}`];
      if (ov && ov[a.slug]) P.push(...ov[a.slug]);
      const isGold = a.slug === "gold", isSilver = a.slug === "silver";
      // Karats (gold) / fineness (silver).
      if (isGold && kw.karat) for (const k of GOLD_KARATS) {
        P.push(ord(a, kw.today, kw.karat, String(k)));
        if (countryName) P.push(ord(a, kw.karat, String(k), countryName));
        if (countryName) P.push(ord(a, kw.karat, String(k), kw.today, countryName));
      }
      if (isSilver) for (const f of SILVER_FINENESS) {
        P.push(ord(a, kw.today, String(f)));
        if (countryName) P.push(ord(a, String(f), countryName));
      }
      // Bar phrases: price-first languages put the bar word before the
      // asset ("سعر سبيكة ذهب 1 جرام"); asset-first languages keep the
      // asset first ("gold price bar 1 gram"). In Arabic the asset name
      // drops its definite article after سبيكة (idafa compound).
      const gramWord = GRAM[l] || U("u_gram");
      const kiloWord = KILO[l] || U("u_kilo");
      const bare = (a) => { const n = name(a); const p = BARE_PREFIX[l]; return p && n.startsWith(p) ? n.slice(p.length) : n; };
      const wWord = (w) => (WEIGHT_WORDS[l] && WEIGHT_WORDS[l][String(w)]) || String(w);
      const barOrd = (a, ...rest) => priceFirst
        ? [kw.price, kw.bar, bare(a), ...rest].filter(Boolean).join(" ")
        : [name(a), kw.price, kw.bar, ...rest].filter(Boolean).join(" ");
      // Gram price ("سعر جرام الذهب اليوم").
      if (gramWord) P.push(priceFirst ? [kw.price, gramWord, name(a), kw.today].join(" ") : [name(a), kw.price, gramWord, kw.today].join(" "));
      // Bar weights: price + bar + asset + weight + gram; kilo variants.
      if (kw.bar && gramWord) for (const w of BAR_WEIGHTS_G)
        P.push(barOrd(a, wWord(w), gramWord));
      if (kw.bar && kiloWord) for (const w of [1, 5])
        P.push(barOrd(a, String(w), kiloWord));
      // Ounce / half ounce / tola.
      if (kw.bar && kw.ounce) {
        P.push(barOrd(a, kw.ounce));
        P.push(barOrd(a, "1/2", kw.ounce));
      }
      if (kw.ounce) P.push(priceFirst ? [kw.price, kw.ounce, name(a), kw.today].join(" ") : [name(a), kw.price, kw.ounce, kw.today].join(" "));
      if (U("u_tola")) P.push(priceFirst ? [kw.price, U("u_tola"), name(a), kw.today].join(" ") : [name(a), kw.price, U("u_tola"), kw.today].join(" "));
      // Buy / sell / used.
      if (ui.bar_buy) P.push(ord(a, kw.today, ui.bar_buy));
      if (ui.bar_sell) P.push(ord(a, kw.today, ui.bar_sell));
      if (kw.used) {
        P.push(ord(a, kw.used, kw.today));
        if (countryName) P.push(ord(a, kw.used, kw.today, countryName));
      }
      // Swiss bars (1/10/100 g) + Swiss brands.
      if (isGold && kw.bar && gramWord) {
        for (const w of [1, 10, 100]) P.push(barOrd(a, swiss, String(w), gramWord));
        for (const b of SWISS_BRANDS) P.push(barOrd(a, b, "10", gramWord));
      }
      // Currency + city + country variants.
      if (curName) P.push(ord(a, kw.today, curName));
      for (const c of cities) P.push(ord(a, kw.today, c));
      P.push(baseTC);
    } else if (a.kind === "industrial") {
      if (U("u_ton")) { P.push(ord(a, kw.today, U("u_ton"))); P.push(ord(a, U("u_ton"))); }
      if (U("u_kilo")) P.push(ord(a, kw.today, U("u_kilo")));
      P.push(baseTC);
    } else if (a.kind === "energy") {
      if (U("u_barrel")) { P.push(ord(a, kw.today, U("u_barrel"))); P.push(ord(a, U("u_barrel"))); }
      if (ui.per_litre) P.push(ord(a, ui.per_litre));
      if (U("u_mmbtu")) P.push(ord(a, kw.today, U("u_mmbtu")));
      P.push(baseTC);
    } else if (a.kind === "agri") {
      if (U("u_bushel")) P.push(ord(a, kw.today, U("u_bushel")));
      if (U("u_ton")) P.push(ord(a, kw.today, U("u_ton")));
      if (U("u_kilo")) P.push(ord(a, kw.today, U("u_kilo")));
      P.push(baseTC);
    } else if (a.kind === "crypto") {
      if (curName) P.push(ord(a, kw.today, curName));
      P.push(ord(a, kw.today, "USD"));
      if (kw.convert) P.push(ord(a, kw.convert));
      P.push(baseTC);
    } else if (a.kind === "forex") {
      P.push(baseT);
      if (kw.convert) P.push(ord(a, kw.convert));
      P.push(baseTC);
    } else { // index, stock
      P.push(baseT);
      if (kw.chart) P.push(ord(a, kw.chart));
      if (U("u_point")) P.push(ord(a, kw.today, U("u_point")));
      P.push(baseTC);
    }
    // Caps: precious gets depth, everything else a handful.
    const cap = a.slug === "gold" ? 72 : a.slug === "silver" ? 36 : a.kind === "precious" ? 22 : a.kind === "crypto" ? 8 : 6;
    add(a.slug + "__structured", P.slice(0, cap));
  }
  return out;
}

const jobs = [];
for (const c of COUNTRIES) for (const l of new Set([...c.langs, "en"]))
  if (!only.length || only.includes(`${l}-${c.code.toLowerCase()}`)) jobs.push({ l, cc: c.code, cur: c.cur });

let done = 0, expanded = 0;
for (const { l, cc, cur } of jobs) {
  const out = `${root}src/data/keywords/${l}-${cc.toLowerCase()}.json`;
  if (!fs.existsSync(out)) { console.log(`skip ${l}-${cc.toLowerCase()} (no file)`); continue; }
  const res = JSON.parse(fs.readFileSync(out, "utf8"));
  const hasStructured = Object.keys(res).some((k) => k.endsWith("__structured"));
  if (hasStructured && !force) { done++; continue; }
  const structured = buildStructured({ l, cc, cur });
  let added = 0;
  for (const [k, phrases] of Object.entries(structured)) {
    const assetKey = k.replace(/__structured$/, "");
    const seen = new Set((res[assetKey] || []).map(norm));
    const fresh = [];
    for (const p of phrases) { const n = norm(p); if (!seen.has(n) && !fresh.some((x) => norm(x) === n)) { fresh.push(p); seen.add(n); } }
    if (fresh.length) { res[k] = fresh; added += fresh.length; }
  }
  fs.writeFileSync(out, JSON.stringify(res, null, 1));
  done++; expanded += added;
  console.log(`${done}/${jobs.length} ${l}-${cc.toLowerCase()} +${added} structured`);
}
console.log(`done ${done} combos, ${expanded} structured phrases`);
