// Validates src/data/cities/<CC>.json (city-level prices, phase-2 city-depth stock).
// Same evidence rules as check-datasets: primary-source https URL, verbatim quote
// (>=20 chars) that literally contains the coded value, unit fixed per item, and a
// USD plausibility range per item. Usage (from web/): NODE_USE_ENV_PROXY=1 node scripts/check-cities.mjs
import fs from "node:fs";
const BLOCK = /globalpetrolprices|numbeo|zahabprice|goodreturns|statista|tradingeconomics|wikipedia|quora|reddit|blogspot|medium\.com|facebook|youtube/i;
const SPEC = {
  wheat_flour: ["bag20kg", 5, 20], rice: ["kg", 0.3, 2.5], bread: ["each", 0.08, 1.5],
  beef: ["kg", 2, 30], mutton: ["kg", 4, 30], chicken: ["kg", 0.8, 15], milk: ["litre", 0.3, 4],
  eggs: ["dozen", 0.5, 12], mustard_oil: ["kg", 0.8, 10], banana: ["dozen", 0.25, 4],
  lentils: ["kg", 0.4, 5], potato: ["kg", 0.1, 2.5], onion: ["kg", 0.1, 3.5], tomato: ["kg", 0.15, 5],
  sugar: ["kg", 0.2, 5], garlic: ["kg", 0.8, 8], electricity: ["kwh", 0.02, 0.8],
  petrol: ["litre", 0.4, 3], diesel: ["litre", 0.4, 3], lpg: ["cylinder11.67kg", 5, 35],
};
const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
// 0430: quote evidence must be a STANDALONE number, not a substring of a
// larger figure ("2.5" inside "12.50", "82" inside "820", "500" as the
// decimal tail of "2.500", "25" inside "0.25" all used to evidence it). A form
// counts only when not preceded by a digit or a decimal separator
// (digit+separator, or a leading ".25") and not followed by a digit or
// a decimal tail — except a zero-only tail, which
// is the same number printed with trailing zeros ("82,00", "805.0000",
// "88,50" for 88.5). A zero tail of exactly three digits is refused: it
// is indistinguishable from a thousands group ("82,000" = 82000).
const standalone = (q, x, decimal) => new RegExp(`(?<![0-9])(?<![0-9][.,])(?<![\\s(]\\.)${escRe(x)}(?:${decimal ? "0+(?![0-9]|[.,][0-9])|" : "[.,](?:0{1,2}|0{4,})(?![0-9])|"}(?![0-9]|[.,][0-9]))`).test(" " + q);
const validDay = (s) => {
  if (typeof s !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
};
const fx = process.env.FX_JSON ? JSON.parse(fs.readFileSync(process.env.FX_JSON, "utf8")) : await (await fetch("https://open.er-api.com/v6/latest/USD", { signal: AbortSignal.timeout(20000) })).json() // 0310: a hung FX endpoint stalled the build/check until the platform timeout;
const errs = []; let n = 0, nCities = 0;
for (const f of fs.readdirSync("src/data/cities")) {
  if (!/^[A-Z]{2}\.json$/.test(f)) continue;
  const cc = f.slice(0, 2), e0 = JSON.parse(fs.readFileSync(`src/data/cities/${f}`, "utf8"));
  const e = e0 && typeof e0 === "object" ? e0 : {};
  const rate = e.cur === "USD" ? 1 : fx.rates[e.cur];
  if (!rate) { errs.push(`${cc}: unknown currency ${e.cur}`); continue; }
  const cityEntries = Object.entries(e.cities && typeof e.cities === "object" ? e.cities : {});
  if (!cityEntries.length) errs.push(`${cc}: no cities (empty country file publishes an empty index)`);
  const slugs = new Map();
  for (const [city, c0] of cityEntries) { const c = c0 && typeof c0 === "object" ? c0 : {};
    nCities++;
    // Route identity: citySlug (src/data/cities.ts) strips non-[a-z0-9], so
    // distinct names can collide ("Istanbul (Avrupa)" vs "Istanbul Avrupa")
    // or slugify empty — one city then shadows the other / routes nowhere.
    const slug = city.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
    if (!slug) errs.push(`${cc}.${city}: city name slugifies empty (no route)`);
    else if (slugs.has(slug)) errs.push(`${cc}.${city}: slug "${slug}" collides with ${slugs.get(slug)}`);
    else slugs.set(slug, city);
    if (!c.items || typeof c.items !== "object" || !Object.keys(c.items).length) errs.push(`${cc}.${city}: no items (empty city page)`);
    for (const [item, x0] of Object.entries(c.items && typeof c.items === "object" ? c.items : {})) {
      const x = x0 && typeof x0 === "object" ? x0 : {};
      n++; const sp = SPEC[item]; const id = `${cc}.${city}.${item}`;
      if (!sp) { errs.push(`${id}: unknown item`); continue; }
      if (x.unit !== sp[0]) errs.push(`${id}: unit must be ${sp[0]}`);
      if (typeof x.value !== "number" || !Number.isFinite(x.value)) errs.push(`${id}: value must be a finite number`);
      const u = x.value / rate; if (!(u >= sp[1] && u <= sp[2])) errs.push(`${id}: ${x.value} ${e.cur} = ${u.toFixed(2)} USD per ${sp[0]} outside ${sp[1]}-${sp[2]}`);
      if (!/^https:\/\//.test(x.url || "") || BLOCK.test(x.url)) errs.push(`${id}: url must be an official https page`);
      if (typeof x.quote !== "string" || x.quote.length < 20) errs.push(`${id}: quote required (>=20 chars)`);
      else if (!standalone(x.quote, String(x.value), String(x.value).includes("."))) errs.push(`${id}: quote does not contain the coded value ${x.value} as a standalone number`);
      if (!x.src || BLOCK.test(x.src)) errs.push(`${id}: src missing or not primary`);
      const age = (Date.now() - Date.parse(x.date)) / 864e5; if (!validDay(x.date) || age > 550 || age < -2) errs.push(`${id}: date must be a calendar-valid YYYY-MM-DD within range`);
    }
  }
}
// JSON-LD canonical-host pin (audit 2026-12-21): city pages canonicalise
// to the world host (canonicalHost="world", world-build only), so their
// own pageUrl stays on the build host — but the breadcrumb country-home
// item (both templates) and the Dataset license ([city]) name pages
// whose canonical is their LANGUAGE's host. English city pages named
// the world copies of /en/<cc>/ and /en/terms/, which canonicalise to
// the apex. Both templates must derive langRoot from absLangUrl(lang, "")
// and address those two targets through it, never through siteRoot.
// Source pin, additive: no data rule above is touched.
for (const [rel, targets] of [
  ["src/pages/[lang]/[country]/cities/index.astro", ["item: langRoot + url(lang, country.code)"]],
  ["src/pages/[lang]/[country]/cities/[city].astro", ["item: langRoot + url(lang, country.code)", "license: `${langRoot}/${lang}/terms/`"]],
]) {
  const tpl = fs.readFileSync(rel, "utf8");
  if (!tpl.includes('const langRoot = absLangUrl(lang, "");'))
    errs.push(`${rel}: JSON-LD langRoot must derive from absLangUrl(lang, "") (canonical host of the named pages)`);
  for (const target of targets)
    if (!tpl.includes(target))
      errs.push(`${rel}: JSON-LD target must use langRoot, missing: ${target}`);
  if (tpl.includes("item: siteRoot + url(lang, country.code)") || tpl.includes("license: `${siteRoot}/${lang}/terms/`"))
    errs.push(`${rel}: breadcrumb country-home / Dataset license must not use siteRoot (build host); English canonicalises to the apex`);
}
// 404 city-rescue pin: city pages are world-build-only, and English
// has no apex handover redirect (built on both hosts), so an apex
// /en/<cc>/cities/… request is served the 404 page. Its rescue must
// send that request to the exact published world page (validated city
// slug, index for an unknown one), not downgrade it to the country
// home as the generic costs/coins/cities branch did. The map must be
// derived build-independently (cityLangs() is empty on the main
// build), and the city branch must run before that generic branch.
{
  const tpl404 = fs.readFileSync("src/pages/404.astro", "utf8");
  const pins = [
    'import { CITY_COUNTRIES, cityList } from "../data/cities";',
    'langs: allLangsFor(COUNTRIES.find((c) => c.code === cc)!).filter((l) => l === "en" || hostOf(l) === "world")',
    "cities: cityList(cc).map((c) => c.slug)",
    'if (slug === "cities" && own(R.cityPages, cc)) {',
    'const cityLang = cp.langs.includes(l) ? l : primary ? null : "en";',
    'const city = detail && cp.cities.includes(detail) ? detail + "/" : "";',
    'if (R.currentHost === "world" && cityPath === location.pathname) return null;',
    "return R.hosts.world + cityPath;",
  ];
  for (const pin of pins)
    if (!tpl404.includes(pin))
      errs.push(`src/pages/404.astro: city-rescue pin missing: ${pin}`);
  const cityBranch = tpl404.indexOf('if (slug === "cities" && own(R.cityPages, cc)) {');
  const genericBranch = tpl404.indexOf('if (slug === "costs" || slug === "coins" || slug === "cities")');
  if (cityBranch < 0 || genericBranch < 0 || cityBranch > genericBranch)
    errs.push("src/pages/404.astro: city rescue must run before the generic costs/coins/cities country-home fallback");
}
if (!n) errs.push("no city figures found (vacuous pass refused)");
console.log(errs.length ? "FAIL\n" + errs.slice(0, 40).join("\n") : `OK (${n} figures, ${nCities} cities)`); process.exit(errs.length ? 1 : 0);
