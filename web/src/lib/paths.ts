import { COUNTRIES, langsFor, type Country } from "../data/countries";
import { LANG_CODES, type Lang } from "../data/languages";
import { ASSETS } from "../data/assets";
import { hasCosts } from "../data/costs";
import { hasCoins } from "../data/coins";
export const SITE_NAME = "Radar Price"; // brand name; change here only
export const SITE_NAME_AR = "رادار الأسعار";
export const brandName = (lang: string) => (lang === "ar" ? SITE_NAME_AR : SITE_NAME);
/** home (gold) = "", markets = "markets", rates = "rates", calculators = "calculators", other assets = slug */
export const url = (lang: Lang, cc: string, slug = "") => `/${lang}/${cc.toLowerCase()}/${slug && slug !== "gold" ? slug + "/" : ""}`;
// Primary = the country's own languages + English: fully built (every page) and indexed.
export const isPrimary = (lang: Lang, c: Country) => langsFor(c).includes(lang);
// Other languages work in every country, but only for the lightweight pages (home + markets) and are noindex.
// Lite countries (global price in local currency, no local retail data) only get their own languages + English, and only the precious-metal pages.
// Every country is built only in its own languages + English (keeps the site under the 20,000-file hosting limit and avoids thin duplicate pages).
export const combos = () => COUNTRIES.flatMap((c) => LANG_CODES.filter((l) => isPrimary(l, c)).map((l) => ({ lang: l, country: c, primary: isPrimary(l, c) })));
export const litePage = (slug: string) => slug === "" || ["markets", "rates", "calculators", "silver", "platinum", "palladium"].includes(slug);
export const LIGHT_PAGES = ["", "markets"];
export const pageExists = (lang: Lang, c: Country, slug: string, assetSlugs: string[]) => slug === "costs" ? isPrimary(lang, c) && hasCosts(c.code) : slug === "coins" ? isPrimary(lang, c) && hasCoins(c.code) : c.lite && !litePage(slug) ? false : isPrimary(lang, c) ? (slug === "" || ["markets", "rates", "calculators", "compare"].includes(slug) || assetSlugs.includes(slug)) : LIGHT_PAGES.includes(slug);
/** Link target for an asset inside a country context. Country asset pages are
 * generated only for priced CORE assets (in lite countries only for the
 * litePage set); long-tail assets live on the global page /{lang}/p/{slug}/.
 * Returns null when the asset has no page in this country, so callers can
 * fall back instead of linking to a 404. pricedCore = slugs of CORE assets
 * that have a price in the current data snapshot (mirrors [page].astro). */
export const assetHref = (lang: Lang, c: Country, a: { slug: string; tail: boolean }, pricedCore: string[]): string | null =>
  a.tail ? `/${lang}/p/${a.slug}/` : a.slug === "gold" ? url(lang, c.code) : pageExists(lang, c, a.slug, pricedCore) ? url(lang, c.code, a.slug) : null;
export { ASSETS };
