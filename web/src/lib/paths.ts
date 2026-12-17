import { COUNTRIES, langsFor, allLangsFor, type Country } from "../data/countries";
import { LANG_CODES, absLangUrl, CURRENT_HOST, hostOf, type Lang } from "../data/languages";
import { ASSETS } from "../data/assets";
import { costsFor, hasCosts } from "../data/costs";
import { hasCoins } from "../data/coins";
import { assetHref as assetHrefCore, litePage, LIGHT_PAGES, url } from "./paths-core";
export { SITE_NAME, SITE_NAME_AR, brandName, url, litePage, LIGHT_PAGES } from "./paths-core";
/** Localised "Radar Price database" source name (owner source-display rule:
    the displayed source is our own database, never an upstream provider).
    Major-language map (2026-12-12 translation audit): the dictionaries carry
    no "database" vocabulary to derive all 97 from, so languages not listed
    here fall back to the English phrase inside the localised source_note
    template until the full retranslation batch supplies dict keys. */
const SOURCE_DB: Record<string, string> = {
  ar: "قاعدة بيانات رادار الأسعار", es: "base de datos de Radar Price",
  fr: "base de données Radar Price", de: "Radar Price-Datenbank",
  pt: "base de dados Radar Price", ru: "база данных Radar Price",
  tr: "Radar Price veritabanı", hi: "Radar Price डेटाबेस",
  ur: "Radar Price ڈیٹا بیس", id: "basis data Radar Price",
  it: "database Radar Price", nl: "Radar Price-database",
  pl: "baza danych Radar Price", uk: "база даних Radar Price",
  ja: "Radar Price データベース", ko: "Radar Price 데이터베이스",
  zh: "Radar Price 数据库", "zh-tw": "Radar Price 資料庫",
  vi: "cơ sở dữ liệu Radar Price", th: "ฐานข้อมูล Radar Price",
  ms: "pangkalan data Radar Price", fa: "پایگاه داده Radar Price",
  he: "מסד הנתונים של Radar Price", el: "βάση δεδομένων Radar Price",
  cs: "databáze Radar Price", da: "Radar Price-database",
  sv: "Radar Price-databas", no: "Radar Price-database",
  fi: "Radar Price -tietokanta", ro: "baza de date Radar Price",
  hu: "Radar Price-adatbázis", bg: "база данни Radar Price",
  hr: "baza podataka Radar Price", sk: "databáza Radar Price",
  sr: "baza podataka Radar Price", bn: "Radar Price ডাটাবেস",
  ta: "Radar Price தரவுத்தளம்", te: "Radar Price డేటాబేస్",
  ml: "Radar Price ഡാറ്റാബേസ്", mr: "Radar Price डेटाबेस",
  gu: "Radar Price ડેટાબેઝ", pa: "Radar Price ਡੇਟਾਬੇਸ",
  kn: "Radar Price ಡೇಟಾಬೇಸ್", sw: "hifadhidata ya Radar Price",
  az: "Radar Price verilənlər bazası", uz: "Radar Price ma'lumotlar bazasi",
  kk: "Radar Price дерекқоры", fil: "database ng Radar Price",
};
export const sourceDbName = (lang: string): string =>
  SOURCE_DB[lang?.toLowerCase()] ?? "Radar Price database";
// Primary = the country's own languages + English: fully built (every page) and indexed.
export const isPrimary = (lang: Lang, c: Country) => langsFor(c).includes(lang);
// Other languages work in every country, but only for the lightweight pages (home + gold) and are noindex.
// Lite countries (global price in local currency, no local retail data) only get their own languages + English, and only the precious-metal pages — plus the gasoline page when a verified multi-tier local fuel row exists (Venezuela), so every tier has a hero/FAQ surface.
// Every country is built only in its own languages + English (keeps the site under the 20,000-file hosting limit and avoids thin duplicate pages).
export const combos = () => COUNTRIES.flatMap((c) => LANG_CODES.filter((l) => isPrimary(l, c)).map((l) => ({ lang: l, country: c, primary: isPrimary(l, c) })));
export const pageExistsIn = (langs: Lang[], lang: Lang, c: Country, slug: string, assetSlugs: string[]) => slug === "costs" ? langs.includes(lang) && hasCosts(c.code) : slug === "coins" ? langs.includes(lang) && hasCoins(c.code) : c.lite && !litePage(slug) && !(slug === "gasoline" && costsFor(c.code)?.fuel?.tiers?.length) ? false : langs.includes(lang) ? (slug === "" || ["gold", "rates", "calculators", "compare"].includes(slug) || assetSlugs.includes(slug)) : LIGHT_PAGES.includes(slug);
export const pageExists = (lang: Lang, c: Country, slug: string, assetSlugs: string[]) => pageExistsIn(langsFor(c), lang, c, slug, assetSlugs);
/** A language's home country in the combined (both-hosts) catalogue: the first
 * country whose own first language it is, else any country publishing it.
 * Three homes are pinned explicitly (owner decision 2026-12-05, first shipped
 * in the main-host dropdown PR) because raw COUNTRIES order would land them
 * on secondary markets (zh → SG, zh-tw → HK, ru → KZ); the natural homes win
 * instead: zh → CN, zh-tw → TW, ru → RU. English and Georgian are pinned too
 * (2026-12-17): allLangsFor() appends ka + en to EVERY country, so the
 * first-match scan below lands en on EG (first country listing it) and ka on
 * IE (first country whose base langs are empty, so ka leads its combined
 * list) — unreachable via switcherHref (both publish everywhere) but wrong
 * for the /{lang}/p/ country context that now reads this helper. The pins
 * match the long-standing /en/ → /en/us/ redirect and ka's home GE. */
const HOME_OVERRIDE: Partial<Record<Lang, string>> = { zh: "CN", "zh-tw": "TW", ru: "RU", en: "US", ka: "GE" };
export const langHomeCountry = (l: Lang): Country | undefined => { const ov = HOME_OVERRIDE[l]; if (ov) { const pinned = COUNTRIES.find((c) => c.code === ov); if (pinned) return pinned; } return COUNTRIES.find((c) => allLangsFor(c)[0] === l) || COUNTRIES.find((c) => allLangsFor(c).includes(l)); };
/**
 * Where the language switcher sends a visitor who picks language `l` on a
 * country page: the same page, at l's canonical host, when that host publishes
 * it for this country; else this country's home in `l`; else the same page in
 * l's home country; else l's global index (/{l}/p/), which both sets build.
 * Returns a plain path when `l` lives on this host and an absolute URL when it
 * lives on the other one — never a 404. (Tail pages exist for every language
 * in the catalogue, so they always keep their path.)
 */
export const switcherHref = (l: Lang, country: Country, slug: string, assetSlugs: string[], tail = false, tailSlug = ""): string => {
  let path: string;
  if (tail) path = tailSlug ? `/${l}/p/${tailSlug}/` : `/${l}/p/`;
  else if (allLangsFor(country).includes(l) && pageExistsIn(allLangsFor(country), l, country, slug, assetSlugs)) path = url(l, country.code, slug);
  else if (allLangsFor(country).includes(l)) path = url(l, country.code);
  else { const h = langHomeCountry(l); path = h ? (pageExistsIn(allLangsFor(h), l, h, slug, assetSlugs) ? url(l, h.code, slug) : url(l, h.code)) : `/${l}/p/`; }
  return hostOf(l) === CURRENT_HOST ? path : absLangUrl(l, path);
};
/** Link target for an asset inside a country context. Country asset pages are
 * generated only for priced CORE assets (in lite countries only for the
 * litePage set); long-tail assets live on the global page /{lang}/p/{slug}/.
 * Returns null when the asset has no page in this country, so callers can
 * fall back instead of linking to a 404. pricedCore = slugs of all CORE
 * assets (their pages are generated unconditionally, mirrors [page].astro). */
export const gasTierCountries = () => COUNTRIES.filter((c) => costsFor(c.code)?.fuel?.tiers?.length).map((c) => c.code);
export const assetHref = (lang: Lang, c: Country, a: { slug: string; tail: boolean }, pricedCore: string[]): string | null =>
  assetHrefCore(lang, c, a, pricedCore, gasTierCountries());
export { ASSETS };
