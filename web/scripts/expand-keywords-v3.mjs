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
// Usage (from web/): node scripts/expand-keywords-v3.mjs [--only=lang-cc,...] [--force] [--dry-run]
//   --only    expand only these combos (comma-separated, e.g. ar-eg,en-sa)
//   --force   rebuild the structured layer even where it already exists
//   --dry-run print the composed structured layer as JSON, write nothing
//             (sample verification without touching keyword data)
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
const dryRun = args.includes("--dry-run");
// 0330: unknown flags were ignored and a typo'd --only combo matched
// zero jobs, both ending "done 0 combos" with exit 0 — a vacuous
// success indistinguishable from a real run. Refuse both loudly.
const unknownArgs = args.filter((a) => a !== "--force" && a !== "--dry-run" && !a.startsWith("--only="));
if (unknownArgs.length) {
  console.error(`expand-keywords-v3: unknown argument(s): ${unknownArgs.join(" ")} (usage: [--only=lang-cc,...] [--force] [--dry-run])`);
  process.exit(2);
}
if (!COUNTRIES.length) {
  console.error("expand-keywords-v3: 0 countries parsed from src/data/countries.ts — gate not exercised, refusing a vacuous run");
  process.exit(1);
}
const dict = (l) => JSON.parse(fs.readFileSync(`${root}src/i18n/lang/${l}.json`, "utf8"));
const norm = (s) => s.toLowerCase().replace(/\s+/g, " ").trim();

// ---- Verified overlays (human-checked terms only; grows by market) ----
// City names per country, in the combo's language where verified, else Latin.
const OCTANE = { EG: [80, 92, 95], SA: [91, 95], AE: [91, 95, 98], KW: [91, 95, 98], QA: [91, 95], OM: [91, 95, 98], BH: [91, 95, 98], US: [87, 89, 93], CA: [87, 89, 91], MX: [87, 91], GB: [95, 99], DE: [95, 98], FR: [95, 98], IT: [95, 98], ES: [95, 98], PT: [95, 98], NL: [95, 98], BE: [95, 98], AT: [95, 98], CH: [95, 98], PL: [95, 98], TR: [95], AU: [91, 95, 98], NZ: [91, 95, 98], ZA: [93, 95] };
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
// dictionary's MSA term (ar: Egyptians search جرام — owner spelling, dict included).
const GRAM = { ar: "جرام" };
// Kilo word per language (ar: Egyptians search كيلو, the dict has كيلوجرام).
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

// ---- Unit table (full-review 2026-12-22, Deferred 2) ----
// The pre-fix generator applied one unit set per KIND: every agri asset
// got bushel + hundredweight, every energy asset barrel/gallon/per-litre/
// MMBtu (natural gas by the barrel), and stocks got index points —
// 39,713 confirmed template-awkward rows. Units are now per ASSET:
// catalog.js units are the base (bushel only wheat/corn/soybeans/oats,
// cwt only rice/milk, barrel only crude, gallon/litre only retail fuels,
// point only indexes, share only stocks), plus the market hundredweight
// (cwt) quotation that catalog.js does not carry as a display unit:
// wheat, live/feeder cattle, lean hogs and soybean oil trade per cwt.
// Local/exotic catalog units (quintal, ardeb, saca, candy, bag50/64,
// shortton, kgu, igallon, g10) emit no phrase: their dictionary words
// are long qualifiers, not search terms. Forecast phrases are never
// composed for any asset (policy: no prediction surface except the gold
// forecast page, which is fed from the gold record, not from here).
const CWT_MARKET = new Set(["wheat", "live-cattle", "feeder-cattle", "lean-hogs", "soybean-oil"]);
const hasUnit = (a, key) => (a.units || []).some((u) => u.key === key);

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
  // Search-phrase unit word: dictionary unit labels carry parenthetical
  // qualifiers ("bushel (grain measure)", "hundredweight (100 lb...)")
  // that no searcher types; the bare head is the phrase word. MMBtu is
  // the universal symbol in every language's phrases.
  const UW = (k) => (k === "u_mmbtu" ? "MMBtu" : U(k).split("(")[0].trim());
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
      // Bar weights take the bare gram word (u_gram), never kw.per_gram
      // ("per gram"): 374 Hindi rows read "bar 0.25 per-gram" (full-review
      // template-awkward hi-bar-per-gram-mistranslation).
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
      // Per-gram / per-kilo price forms.
      if (kw.per_gram) { P.push(ord(a, kw.per_gram)); P.push(ord(a, kw.per_gram, kw.today)); }
      if (U("u_kilo")) P.push(ord(a, U("u_kilo")));
      // Ounce + country.
      if (kw.ounce && countryName) P.push(priceFirst ? [kw.price, kw.ounce, name(a), kw.today, countryName].join(" ") : [name(a), kw.price, kw.ounce, kw.today, countryName].join(" "));
      // Top bar weights with today / country variants.
      if (kw.bar && gramWord) for (const w of [1, 5, 10, 20, 50, 100]) {
        P.push(barOrd(a, wWord(w), gramWord, kw.today));
        if (countryName) P.push(barOrd(a, wWord(w), gramWord, countryName));
      }
      // Zakat + calculator (gold/silver searches).
      if ((isGold || isSilver) && kw.zakat) P.push([kw.zakat, name(a)].join(" "));
      if ((isGold || isSilver) && kw.calculator) P.push(ord(a, kw.calculator));
      // Gram-weight series without the bar word ("price of 10 grams of gold").
      if (gramWord) for (const w of [1, 5, 10, 20, 50, 100]) P.push(ord(a, `${wWord(w)} ${gramWord}`));
      // Karat x bar weight (gold): "24-karat 100-gram bar".
      if (isGold && kw.bar && kw.karat && gramWord) for (const k of [24, 21]) for (const w of [10, 100])
        P.push(priceFirst ? [kw.price, kw.bar, name(a), `${kw.karat} ${k}`, wWord(w), gramWord].join(" ") : [name(a), kw.price, kw.bar, `${kw.karat} ${k}`, wWord(w), gramWord].join(" "));
      // Kilo bar (gold/silver).
      if ((isGold || isSilver) && kw.bar && U("u_kilo")) { P.push(barOrd(a, U("u_kilo"))); P.push(barOrd(a, U("u_kilo"), kw.today)); }
      // Ounce bars.
      if (kw.bar && kw.ounce) { P.push(barOrd(a, wWord(1), kw.ounce)); P.push(barOrd(a, wWord(10), kw.ounce)); }
      // Used x karat and buy/sell x karat (gold).
      if (isGold && kw.karat) {
        if (ui.bar_used) for (const k of [21, 18]) P.push(priceFirst ? [kw.price, name(a), ui.bar_used, `${kw.karat} ${k}`].join(" ") : [name(a), kw.price, ui.bar_used, `${kw.karat} ${k}`].join(" "));
        for (const k of [24, 21]) {
          if (ui.bar_buy) P.push(priceFirst ? [kw.price, name(a), ui.bar_buy, `${kw.karat} ${k}`].join(" ") : [name(a), kw.price, ui.bar_buy, `${kw.karat} ${k}`].join(" "));
          if (ui.bar_sell) P.push(priceFirst ? [kw.price, name(a), ui.bar_sell, `${kw.karat} ${k}`].join(" ") : [name(a), kw.price, ui.bar_sell, `${kw.karat} ${k}`].join(" "));
        }
      }
      // Ounce in USD + gram price in country + tola in country.
      if (kw.ounce) P.push(priceFirst ? [kw.price, kw.ounce, name(a), "USD"].join(" ") : [name(a), kw.price, kw.ounce, "USD"].join(" "));
      if (gramWord && countryName) P.push(priceFirst ? [kw.price, gramWord, name(a), countryName].join(" ") : [name(a), kw.price, gramWord, countryName].join(" "));
      if (U("u_tola") && countryName) P.push(priceFirst ? [kw.price, name(a), U("u_tola"), countryName].join(" ") : [name(a), kw.price, U("u_tola"), countryName].join(" "));
      P.push(baseTC);
    } else if (a.kind === "industrial") {
      // Per-asset units: ton/kilo metals & fertilizers, lb uranium/rubber,
      // mbf lumber, sheet plywood, m3 sawnwood (catalog.js units).
      for (const key of ["ton", "mbf", "sheet", "m3"])
        if (hasUnit(a, key) && UW("u_" + key)) { P.push(ord(a, kw.today, UW("u_" + key))); P.push(ord(a, UW("u_" + key))); }
      if (hasUnit(a, "kilo") && UW("u_kilo")) P.push(ord(a, kw.today, UW("u_kilo")));
      if (kw.live) P.push(ord(a, kw.live));
      if (kw.chart) P.push(ord(a, kw.chart));
      if (hasUnit(a, "lb") && UW("u_lb")) P.push(ord(a, kw.today, UW("u_lb")));
      if (hasUnit(a, "ton") && UW("u_ton") && countryName) P.push(ord(a, UW("u_ton"), countryName));
      if (hasUnit(a, "kilo") && UW("u_kilo") && countryName) P.push(ord(a, UW("u_kilo"), countryName));
      P.push(baseTC);
    } else if (a.kind === "energy") {
      // Per-asset units: barrel crude only, MMBtu/therm/MWh/kWh natural
      // gas only, gallon/per-litre retail fuels only, ton/kilo coal.
      if (hasUnit(a, "barrel") && UW("u_barrel")) { P.push(ord(a, kw.today, UW("u_barrel"))); P.push(ord(a, UW("u_barrel"))); }
      if (hasUnit(a, "litre") && ui.per_litre) P.push(ord(a, ui.per_litre));
      if (hasUnit(a, "mmbtu")) P.push(ord(a, kw.today, UW("u_mmbtu")));
      if (hasUnit(a, "ton") && UW("u_ton")) { P.push(ord(a, kw.today, UW("u_ton"))); P.push(ord(a, UW("u_ton"))); }
      if (kw.live) P.push(ord(a, kw.live));
      if (hasUnit(a, "gallon") && UW("u_gallon")) P.push(ord(a, kw.today, UW("u_gallon")));
      if (hasUnit(a, "litre") && ui.per_litre) P.push(ord(a, kw.today, ui.per_litre));
      if (hasUnit(a, "therm") && UW("u_therm")) P.push(ord(a, kw.today, UW("u_therm")));
      if (hasUnit(a, "mwh") && UW("u_mwh")) P.push(ord(a, kw.today, UW("u_mwh")));
      if (hasUnit(a, "kilo") && UW("u_kilo")) P.push(ord(a, kw.today, UW("u_kilo")));
      if (hasUnit(a, "barrel") && UW("u_barrel") && countryName) P.push(ord(a, UW("u_barrel"), countryName));
      if (hasUnit(a, "litre") && ui.per_litre && countryName) P.push(ord(a, ui.per_litre, countryName));
      if (kw.live && countryName) P.push(ord(a, kw.live, countryName));
      P.push(baseTC);
    } else if (a.kind === "agri") {
      // Per-asset units: bushel grains only (wheat/corn/soybeans/oats),
      // hundredweight only where the market quotes it (CWT_MARKET +
      // catalog cwt rice/milk), lb/ton/kilo per catalog.js.
      if (hasUnit(a, "bushel") && UW("u_bushel")) P.push(ord(a, kw.today, UW("u_bushel")));
      if (hasUnit(a, "ton") && UW("u_ton")) P.push(ord(a, kw.today, UW("u_ton")));
      if (hasUnit(a, "kilo") && UW("u_kilo")) P.push(ord(a, kw.today, UW("u_kilo")));
      if (kw.live) P.push(ord(a, kw.live));
      if (hasUnit(a, "lb") && UW("u_lb")) P.push(ord(a, kw.today, UW("u_lb")));
      if ((hasUnit(a, "cwt") || CWT_MARKET.has(a.slug)) && UW("u_cwt")) P.push(ord(a, kw.today, UW("u_cwt")));
      if (hasUnit(a, "bushel") && UW("u_bushel") && countryName) P.push(ord(a, UW("u_bushel"), countryName));
      if (hasUnit(a, "ton") && UW("u_ton") && countryName) P.push(ord(a, UW("u_ton"), countryName));
      P.push(baseTC);
    } else if (a.kind === "crypto") {
      P.push(ord(a, kw.today, "USD"));
      if (kw.live) P.push(ord(a, kw.live));
      if (kw.chart) P.push(ord(a, kw.chart));
      if (kw.calculator) P.push(ord(a, kw.calculator));
      if (kw.convert) P.push(ord(a, kw.convert));
      if (kw.live && countryName) P.push(ord(a, kw.live, countryName));
      P.push(baseTC);
    } else if (a.kind === "forex") {
      P.push(baseT);
      if (kw.live) P.push(ord(a, kw.live));
      if (kw.chart) P.push(ord(a, kw.chart));
      if (kw.calculator) P.push(ord(a, kw.calculator));
      if (kw.convert) P.push(ord(a, kw.convert));
      if (kw.live && countryName) P.push(ord(a, kw.live, countryName));
      P.push(baseTC);
    } else { // index, stock: points are an index unit, share a stock unit
      P.push(baseT);
      if (kw.live) P.push(ord(a, kw.live));
      if (kw.chart) P.push(ord(a, kw.chart));
      if (a.kind === "index" && hasUnit(a, "point") && UW("u_point")) P.push(ord(a, kw.today, UW("u_point")));
      if (a.kind === "stock" && hasUnit(a, "share") && UW("u_share")) P.push(ord(a, kw.today, UW("u_share")));
      if (kw.live && countryName) P.push(ord(a, kw.live, countryName));
      P.push(baseTC);
    }
    // v3.3 intent words (dictionary extension: news/history/futures/
    // scrap/jewelry/world — present only in dicts that carry the new keys).
    // Forecast is deliberately NOT composed for any asset, gold included:
    // 117,175 confirmed forecast/prediction rows were deleted 2026-12-22
    // (full-review Deferred 1); the gold forecast page is fed from the
    // gold record via gen-forecast-phrases.mjs, never from here.
    if (kw.news) P.push(ord(a, kw.news));
    if (kw.history) P.push(ord(a, kw.history));
    if (kw.futures && ["agri", "industrial", "energy"].includes(a.kind)) P.push(ord(a, kw.futures));
    if (kw.world && ["precious", "crypto", "energy"].includes(a.kind)) P.push(ord(a, kw.world));
    if (a.kind === "precious" && (a.slug === "gold" || a.slug === "silver")) {
      if (kw.jewelry) P.push(ord(a, kw.jewelry));
      if (kw.scrap) P.push(ord(a, kw.scrap));
      if (U("u_coin")) P.push(ord(a, U("u_coin")));
    }
    // Gasoline octane grades retailed in this country.
    if (a.slug === "gasoline" && OCTANE[cc]) for (const g of OCTANE[cc]) { P.push(ord(a, String(g))); P.push(ord(a, kw.today, String(g))); }
    // Shared tail: local-currency + USD + city variants. Local currency
    // only where the displayed price is converted into it (precious/
    // industrial/energy/agri/crypto): an index is points, a forex pair
    // is a rate and a stock quotes in its native currency, so
    // "S&P 500 price today Egyptian Pound" (3,740 confirmed rows) and
    // its stock twin are never composed again.
    if (curName && ["precious", "industrial", "energy", "agri", "crypto"].includes(a.kind)) P.push(ord(a, kw.today, curName));
    if (["precious", "industrial", "energy", "agri", "crypto"].includes(a.kind)) P.push(ord(a, kw.today, "USD"));
    for (const c of cities) P.push(ord(a, kw.today, c));
    // Caps: precious gets depth, everything else a handful.
    const cap = a.slug === "gold" ? 140 : a.slug === "silver" ? 88 : a.kind === "precious" ? 70 : a.kind === "crypto" ? 16 : a.kind === "industrial" ? 17 : a.kind === "energy" ? 19 : a.kind === "agri" ? 16 : 13;
    add(a.slug + "__structured", P.slice(0, cap));
  }
  return out;
}

const jobs = [];
for (const c of COUNTRIES) for (const l of new Set([...c.langs, "en"]))
  if (!only.length || only.includes(`${l}-${c.code.toLowerCase()}`)) jobs.push({ l, cc: c.code, cur: c.cur });
// 0330: every --only combo must name a real job; a typo used to select
// nothing and still exit 0.
if (only.length) {
  const known = new Set(jobs.map(({ l, cc }) => `${l}-${cc.toLowerCase()}`));
  const bad = only.filter((o) => !known.has(o));
  if (bad.length) {
    console.error(`expand-keywords-v3: --only combo(s) match no country/language job: ${bad.join(", ")}`);
    process.exit(2);
  }
}

let done = 0, expanded = 0;
for (const { l, cc, cur } of jobs) {
  const out = `${root}src/data/keywords/${l}-${cc.toLowerCase()}.json`;
  if (!fs.existsSync(out)) { console.log(`skip ${l}-${cc.toLowerCase()} (no file)`); continue; }
  if (dryRun) {
    console.log(JSON.stringify({ combo: `${l}-${cc.toLowerCase()}`, structured: buildStructured({ l, cc, cur }) }));
    done++; continue;
  }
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
// 0330: every job skipped for a missing keyword file is also a vacuous
// run (wrong tree / wrong combo), not a success.
if (!done) {
  console.error(`expand-keywords-v3: 0 of ${jobs.length} combos processed (all keyword files missing) — refusing vacuous success`);
  process.exit(1);
}
