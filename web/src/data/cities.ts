import { countryByCode, langsFor } from "./countries";
import { IS_WORLD, LANG_CODES, type Lang } from "./languages";
// City-level prices (phase-2 city-depth stock). Every figure carries its own
// primary-source evidence (src / url / verbatim quote / date) and the whole
// dataset is validated by scripts/check-cities.mjs — same evidence rules as
// the country datasets. Pages exist ONLY in the world build (see
// src/pages/[lang]/[country]/cities/*): the main build is at the hosting
// file cap, so city routes are gated on IS_WORLD via cityLangs().
export interface CityItem { value: number; unit: string; date: string; src: string; url: string; quote: string }
export interface CityData { cur: string; cities: Record<string, { items: Record<string, CityItem> }> }
const raw = import.meta.glob("./cities/*.json", { eager: true, import: "default" }) as Record<string, any>;
const m: Record<string, CityData> = {};
for (const [f, v] of Object.entries(raw)) { const code = f.match(/\/([A-Z]{2})\.json$/)?.[1]; if (code) m[code] = v as CityData; }
export const citiesFor = (cc: string): CityData | null => m[cc.toUpperCase()] ?? null;
export const hasCities = (cc: string) => !!citiesFor(cc);
/** Country codes that carry city stock (PK, ID, IN, TR today). */
export const CITY_COUNTRIES = Object.keys(m).sort();
export const citySlug = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
export interface CityEntry { name: string; slug: string; items: Record<string, CityItem> }
export const cityList = (cc: string): CityEntry[] => {
  const d = citiesFor(cc); if (!d) return [];
  return Object.entries(d.cities).map(([name, c]) => ({ name, slug: citySlug(name), items: c.items })).sort((a, b) => a.name.localeCompare(b.name, "en"));
};
export const cityBySlug = (cc: string, slug: string): CityEntry | null => cityList(cc).find((c) => c.slug === slug) ?? null;
/** Languages in which city pages are published for a country: the world
 * build's own combos for that country (LANG_CODES ∩ the country's languages,
 * world overlay included). Empty on the main build — that is the gate that
 * keeps the main build's output free of city routes. */
export const cityLangs = (cc: string): Lang[] => {
  if (!IS_WORLD || !hasCities(cc)) return [];
  const c = countryByCode(cc); if (!c) return [];
  const ls = langsFor(c);
  return LANG_CODES.filter((l) => ls.includes(l));
};
export const hasCityPage = (lang: Lang, cc: string) => cityLangs(cc).includes(lang);
/** Display order for city items (the check-cities SPEC order). */
export const ITEM_ORDER = ["wheat_flour", "rice", "bread", "beef", "mutton", "chicken", "milk", "eggs", "mustard_oil", "banana", "lentils", "potato", "onion", "tomato", "sugar", "garlic", "electricity", "petrol", "diesel", "lpg"];
export const sortedItems = (items: Record<string, CityItem>): [string, CityItem][] =>
  Object.entries(items).sort((a, b) => { const ia = ITEM_ORDER.indexOf(a[0]), ib = ITEM_ORDER.indexOf(b[0]); return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || a[0].localeCompare(b[0]); });
/** Unique (src, date, url) evidence lines for a set of items. */
export const citySources = (items: Record<string, CityItem>[]): { src: string; date: string; url: string }[] => {
  const seen = new Map<string, { src: string; date: string; url: string }>();
  // Key on the full (src, date, url) triple the comment promises: one
  // publisher (e.g. Bank Indonesia PIHPS) carries a distinct evidence URL
  // per city/item, and keying on src alone dropped every line but the first.
  for (const it of items) for (const x of Object.values(it)) { const k = `${x.src}\u0000${x.date}\u0000${x.url}`; if (!seen.has(k)) seen.set(k, { src: x.src, date: x.date, url: x.url }); }
  return [...seen.values()];
};
// Latest calendar-valid date only: a malformed/impossible date string sorts
// last lexically ("2026-99-99") and would otherwise ship as the page's
// modified date and the sitemap lastmod. check-cities gates the build; this
// closes the runtime side the same way mandi.ts does.
const validCityDay = (s: string): boolean => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
};
export const cityDate = (items: Record<string, CityItem>[]): string =>
  items.flatMap((it) => Object.values(it).map((x) => x.date)).filter(validCityDay).sort().slice(-1)[0] ?? "";
