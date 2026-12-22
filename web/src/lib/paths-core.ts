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
  ka: "Radar Price-ის მონაცემთა ბაზა",
};
// Own-property only: SOURCE_DB is a plain object, so a prototype key
// ("constructor"/"toString"/"__proto__") otherwise returned an inherited
// Object.prototype member as the displayed source name; a non-string
// lang threw on toLowerCase.
export const sourceDbName = (lang: string): string => {
  const key = typeof lang === "string" ? lang.toLowerCase() : "";
  return Object.hasOwn(SOURCE_DB, key) ? SOURCE_DB[key] : "Radar Price database";
};
