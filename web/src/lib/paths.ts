import { COUNTRIES, langsFor, allLangsFor, type Country } from "../data/countries";
import { LANG_CODES, absLangUrl, CURRENT_HOST, HOST_BASE, hostOf, type Lang } from "../data/languages";
import { ASSETS } from "../data/assets";
import { costsFor, hasCosts } from "../data/costs";
import { hasCoins } from "../data/coins";
import { assetHref as assetHrefCore, litePage, LIGHT_PAGES, url } from "./paths-core";
export { SITE_NAME, SITE_NAME_AR, brandName, url, litePage, LIGHT_PAGES, sourceDbName } from "./paths-core";
// Primary = the country's own languages + English: fully built (every page) and indexed.
export const isPrimary = (lang: Lang, c: Country) => langsFor(c).includes(lang);
// Other languages work in every country, but only for the lightweight pages (home + gold) and are noindex.
// Lite countries (global price in local currency, no local retail data) only get their own languages + English, and only the precious-metal pages — plus the gasoline page when a verified multi-tier local fuel row exists (Venezuela), so every tier has a hero/FAQ surface.
// Every country is built only in its own languages + English (keeps the site under the 20,000-file hosting limit and avoids thin duplicate pages).
export const combos = () => COUNTRIES.flatMap((c) => LANG_CODES.filter((l) => isPrimary(l, c)).map((l) => ({ lang: l, country: c, primary: isPrimary(l, c) })));
export const pageExistsIn = (langs: Lang[], lang: Lang, c: Country, slug: string, assetSlugs: string[]) => slug === "costs" ? langs.includes(lang) && hasCosts(c.code) : slug === "coins" ? langs.includes(lang) && hasCoins(c.code) : c.lite && !litePage(slug) && !(slug === "gasoline" && costsFor(c.code)?.fuel?.tiers?.length) ? false : langs.includes(lang) ? (slug === "" || ["gold", "rates", "calculators", "compare"].includes(slug) || assetSlugs.includes(slug)) : LIGHT_PAGES.includes(slug);
export const pageExists = (lang: Lang, c: Country, slug: string, assetSlugs: string[]) => pageExistsIn(langsFor(c), lang, c, slug, assetSlugs);
/** ka staged-noindex (owner decision 2026-12-25, staged option): Georgian
 * is published for every country on world (WORLD_FULL_LANGS), so its
 * non-Georgia country cluster was ~5,511 of the ~13,240 world sitemap
 * URLs with no Georgian demand behind it. While this flag is on, ka
 * country pages outside Georgia stay live for users (200, full content,
 * self-canonical, crawlable) but leave every indexing surface:
 * noindex,follow in Base.astro, no sitemap <loc>, no hreflang alternate
 * (HTML or sitemap xhtml:link), and the language switcher sends a ka
 * pick on a non-Georgia country page to the Georgia page instead.
 * ka/GE, ka global/editorial pages and the ka city pages (the decision
 * document's default: cities stay indexable) are untouched, as is every
 * other language. Reversal is this one flag: set it false and rebuild —
 * pages, sitemap entries, alternates and switcher targets all return,
 * because nothing is deleted or redirected. Guard:
 * scripts/check-ka-staged-noindex.mjs (wired in run-postbuild-guards). */
export const KA_STAGED_NOINDEX = true;
export const isKaStagedCountry = (lang: string, countryCode?: string) =>
  KA_STAGED_NOINDEX && lang === "ka" && !!countryCode && countryCode.toUpperCase() !== "GE";
export const isStagedNoindex = (lang: string, countryCode?: string, slug = "") =>
  isKaStagedCountry(lang, countryCode) && slug !== "cities" && !slug.startsWith("cities/") && !slug.includes("/cities/");
export const isStagedNoindexPath = (path: string) => {
  const m = path.match(/^\/ka\/([a-z]{2})\/(.*)$/);
  return !!m && isStagedNoindex("ka", m[1], m[2].replace(/\/$/, ""));
};
export const isStagedNoindexAlternate = (hreflang: string, href: string) => {
  if (!KA_STAGED_NOINDEX) return false;
  const h = hreflang.match(/^ka-([A-Z]{2})$/);
  if (h) return h[1] !== "GE";
  let p = href;
  try { p = new URL(href).pathname; } catch { /* relative href: use as-is */ }
  const m = p.match(/^\/ka\/([a-z]{2})\//);
  return !!m && m[1] !== "ge";
};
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
  // ka staged-noindex: picking Georgian on a non-Georgia country page
  // lands on the same page for Georgia (its indexable home), never on
  // the noindex ka page for this country. Direct links to that page
  // still work; city pages are exempt (they stay indexable).
  else if (isStagedNoindex(l, country.code, slug)) { const h = langHomeCountry(l); path = h && pageExistsIn(allLangsFor(h), l, h, slug, assetSlugs) ? url(l, h.code, slug) : h ? url(l, h.code) : `/${l}/p/`; }
  else if (allLangsFor(country).includes(l) && pageExistsIn(allLangsFor(country), l, country, slug, assetSlugs)) path = url(l, country.code, slug);
  else if (allLangsFor(country).includes(l)) path = url(l, country.code);
  else { const h = langHomeCountry(l); path = h ? (pageExistsIn(allLangsFor(h), l, h, slug, assetSlugs) ? url(l, h.code, slug) : url(l, h.code)) : `/${l}/p/`; }
  return hostOf(l) === CURRENT_HOST ? path : absLangUrl(l, path);
};
/** Language-only page families (/{lang}/<page>/, no country segment) and
 * the languages each is generated in — mirrors the getStaticPaths of the
 * [lang] routes: the first set builds for every LANG_CODES entry on both
 * hosts (97/97 across the catalogue), the second is en/ar-only (en on
 * both builds, ar on the apex). Keep in sync when a [lang] route is
 * added; scripts/lang-switcher-preserve.test.mjs pins the route files
 * against these sets. */
export const LANG_ONLY_ALL = ["about", "terms", "privacy", "disclaimer", "cookies", "contact", "methodology", "crypto", "currencies", "developers", "forecast/gold", "history", "my-gold", "news"];
export const LANG_ONLY_EN_AR = ["data-deletion", "gold-savings", "karat-converter", "partners", "status", "widget", "compare"];
/**
 * Language-switcher target for the page actually being read, given its
 * path. switcherHref() above only knows the country-page slug, and the
 * language-only families pass slug "" — so picking a language on
 * /en/crypto/, /ar/karat-converter/ or /en/about/ used to drop the
 * reader on a country home instead of the same page in the new
 * language (even en<->ar, where the page exists in both). City pages
 * (slug "cities", world build only) likewise fell back to the country
 * home although the same city index/detail exists in the country's
 * other world languages and in English — on the WORLD host, so the
 * English target must not be absolutised to the apex (404 there).
 * Everything else delegates to switcherHref() unchanged.
 * `countryHasCities` is passed in so this module stays free of the
 * cities dataset import (Base.astro already loads it).
 */
export const switcherHrefForPath = (l: Lang, country: Country, slug: string, assetSlugs: string[], tail: boolean, tailSlug: string, path: string, countryHasCities: boolean): string => {
  const seg = path.split("/").filter(Boolean);
  // /{lang}/{cc}/cities/ and /{lang}/{cc}/cities/{city}/
  if (seg.length >= 3 && seg[2] === "cities" && countryHasCities) {
    const cityPage = (hostOf(l) === "world" || l === "en") && allLangsFor(country).includes(l);
    if (cityPage) return HOST_BASE.world + `/${l}/${country.code.toLowerCase()}/cities/${seg[3] ? seg[3] + "/" : ""}`;
    return switcherHref(l, country, "", assetSlugs);
  }
  // /{lang}/<language-only page>/ — seg[1] is not a country segment here
  // because no language-only family name is a 2-letter country code.
  if (!tail && seg.length >= 2 && seg[1] !== "p") {
    const rest = seg.slice(1).join("/");
    if (LANG_ONLY_ALL.includes(rest)) { const p = `/${l}/${rest}/`; return hostOf(l) === CURRENT_HOST ? p : absLangUrl(l, p); }
    if ((l === "en" || l === "ar") && (LANG_ONLY_EN_AR.includes(rest) || rest.startsWith("compare/radar-price-vs-"))) {
      const p = `/${l}/${rest}/`; return hostOf(l) === CURRENT_HOST ? p : absLangUrl(l, p);
    }
  }
  return switcherHref(l, country, slug, assetSlugs, tail, tailSlug);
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
