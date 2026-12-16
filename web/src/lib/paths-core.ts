// Client-safe path helpers. This module must never import data datasets
// (costs/coins/retail): render.ts and live.ts import from here, and every
// dataset reachable from them ships in the browser bundle. Page-existence
// rules that need dataset knowledge (costs/coins pages) stay in paths.ts
// (server-only); the asset-page rule below needs only the country table
// plus the tiny gasTier country list the server passes in boot/Ctx.
import { langsFor, type Country } from "../data/countries";
import type { Lang } from "../data/languages";

export const SITE_NAME = "Radar Price";
export const SITE_NAME_AR = "رادار الأسعار";
export const brandName = (lang: string) => (lang === "ar" ? SITE_NAME_AR : SITE_NAME);
export const url = (lang: Lang, cc: string, slug = "") => `/${lang}/${cc.toLowerCase()}/${slug ? slug + "/" : ""}`;
export const litePage = (slug: string) => slug === "" || ["gold", "rates", "calculators", "silver", "platinum", "palladium"].includes(slug);
export const LIGHT_PAGES = ["", "gold"];
/** Exact asset-slug branch of paths.pageExistsIn, without dataset imports:
 * lite countries only get litePage slugs (plus gasoline when the country
 * publishes multi-tier fuel rows — gasTier lists those country codes,
 * computed server-side from costs data); a language the country does not
 * publish only gets the light pages. */
export const assetPageExists = (lang: Lang, c: Country, slug: string, assetSlugs: string[], gasTier: string[] = []) =>
  c.lite && !litePage(slug) && !(slug === "gasoline" && gasTier.includes(c.code)) ? false
  : langsFor(c).includes(lang) ? assetSlugs.includes(slug)
  : LIGHT_PAGES.includes(slug);
export const assetHref = (lang: Lang, c: Country, a: { slug: string; tail: boolean }, pricedCore: string[], gasTier: string[] = []): string | null =>
  a.tail ? `/${lang}/p/${a.slug}/` : assetPageExists(lang, c, a.slug, pricedCore, gasTier) ? url(lang, c.code, a.slug) : null;
