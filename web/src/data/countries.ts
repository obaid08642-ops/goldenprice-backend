import { IS_WORLD, WORLD_FULL_LANGS, type Lang } from "./languages";
// Wave 1: 69 markets chosen by population and search interest for prices. `langs` = the country's own languages; English is always added.
// Local retail data (VAT, making charges, bar premiums, buyback) is NOT hard-coded here: it lives in ./retail/<CC>.json once researched and sourced.
export interface Country { code: string; cur: string; langs: Lang[]; tola?: boolean; g10?: boolean; igallon?: boolean; lite?: boolean }
export const COUNTRIES: Country[] = [
  { code: "EG", cur: "EGP", langs: ["ar"] },
  { code: "SA", cur: "SAR", langs: ["ar", "ur", "hi", "bn", "fil"] },
  { code: "AE", cur: "AED", langs: ["ar", "ur", "hi", "bn", "fil"] },
  { code: "KW", cur: "KWD", langs: ["ar", "ur", "hi", "bn", "fil"] },
  { code: "QA", cur: "QAR", langs: ["ar", "ur", "hi", "bn", "fil"] },
  { code: "BH", cur: "BHD", langs: ["ar", "ur", "hi", "bn", "fil"] },
  { code: "OM", cur: "OMR", langs: ["ar", "ur", "hi", "bn", "fil"] },
  { code: "JO", cur: "JOD", langs: ["ar"] },
  { code: "LB", cur: "LBP", langs: ["ar", "fr"] },
  { code: "IQ", cur: "IQD", langs: ["ar"] },
  { code: "LY", cur: "LYD", langs: ["ar"] },
  { code: "TN", cur: "TND", langs: ["ar", "fr"] },
  { code: "DZ", cur: "DZD", langs: ["ar", "fr"] },
  { code: "MA", cur: "MAD", langs: ["ar", "fr"] },
  { code: "SD", cur: "SDG", langs: ["ar"] },
  { code: "YE", cur: "YER", langs: ["ar"] },
  { code: "TR", cur: "TRY", langs: ["tr"] },
  { code: "IR", cur: "IRR", langs: ["fa"] },
  { code: "IN", cur: "INR", langs: ["hi", "bn", "ml", "ta"], tola: true, g10: true },
  { code: "PK", cur: "PKR", langs: ["ur"], tola: true },
  { code: "BD", cur: "BDT", langs: ["bn"], tola: true },
  { code: "LK", cur: "LKR", langs: ["si"] },
  { code: "NP", cur: "NPR", langs: ["ne"], tola: true },
  { code: "ID", cur: "IDR", langs: ["id"] },
  { code: "MY", cur: "MYR", langs: ["ms", "zh"] },
  { code: "SG", cur: "SGD", langs: ["zh", "ms"] },
  { code: "TH", cur: "THB", langs: ["th"] },
  { code: "VN", cur: "VND", langs: ["vi"] },
  { code: "PH", cur: "PHP", langs: ["fil"] },
  { code: "CN", cur: "CNY", langs: ["zh"] },
  { code: "HK", cur: "HKD", langs: ["zh-tw"] },
  { code: "TW", cur: "TWD", langs: ["zh-tw"] },
  { code: "JP", cur: "JPY", langs: ["ja"] },
  { code: "KR", cur: "KRW", langs: ["ko"] },
  { code: "KZ", cur: "KZT", langs: ["ru"] },
  { code: "GB", cur: "GBP", langs: ["ur", "hi", "bn", "pl"] },
  { code: "IE", cur: "EUR", langs: [] },
  { code: "DE", cur: "EUR", langs: ["de", "tr"] },
  { code: "AT", cur: "EUR", langs: ["de", "tr"] },
  { code: "CH", cur: "CHF", langs: ["de", "fr", "it", "pt"] },
  { code: "FR", cur: "EUR", langs: ["fr", "ar"] },
  { code: "BE", cur: "EUR", langs: ["fr", "nl", "ar"] },
  { code: "ES", cur: "EUR", langs: ["es", "ar"] },
  { code: "IT", cur: "EUR", langs: ["it", "ro"] },
  { code: "PT", cur: "EUR", langs: ["pt"] },
  { code: "NL", cur: "EUR", langs: ["nl", "tr", "ar"] },
  { code: "PL", cur: "PLN", langs: ["pl"] },
  { code: "RO", cur: "RON", langs: ["ro"] },
  { code: "GR", cur: "EUR", langs: ["el"] },
  { code: "UA", cur: "UAH", langs: ["uk", "ru"] },
  { code: "RU", cur: "RUB", langs: ["ru"] },
  { code: "SE", cur: "SEK", langs: ["sv"] },
  { code: "CZ", cur: "CZK", langs: ["cs"] },
  { code: "HU", cur: "HUF", langs: ["hu"] },
  { code: "US", cur: "USD", langs: ["es", "zh", "vi", "fil"] },
  { code: "CA", cur: "CAD", langs: ["fr", "zh", "ur", "hi"] },
  { code: "MX", cur: "MXN", langs: ["es"] },
  { code: "BR", cur: "BRL", langs: ["pt"] },
  { code: "AR", cur: "ARS", langs: ["es"] },
  { code: "CO", cur: "COP", langs: ["es"] },
  { code: "CL", cur: "CLP", langs: ["es"] },
  { code: "PE", cur: "PEN", langs: ["es"] },
  { code: "NG", cur: "NGN", langs: [] },
  { code: "ZA", cur: "ZAR", langs: [] },
  { code: "KE", cur: "KES", langs: ["sw"] },
  { code: "GH", cur: "GHS", langs: [] },
  { code: "ET", cur: "ETB", langs: ["am"] },
  { code: "AU", cur: "AUD", langs: ["zh", "ar", "hi"] },
  { code: "NZ", cur: "NZD", langs: ["zh", "hi"] },

  // Wave 2 (lite): global prices converted to the local currency; no local retail data, so only the precious-metal pages are built.
  { code: "IL", cur: "ILS", langs: ["he", "ru"], lite: true },
  { code: "SK", cur: "EUR", langs: ["sk"], lite: true },
  { code: "BG", cur: "BGN", langs: ["bg"], lite: true },
  { code: "RS", cur: "RSD", langs: ["sr"], lite: true },
  { code: "HR", cur: "EUR", langs: ["hr"], lite: true },
  { code: "DK", cur: "DKK", langs: ["da"], lite: true },
  { code: "NO", cur: "NOK", langs: ["no"], lite: true },
  { code: "FI", cur: "EUR", langs: ["fi"], lite: true },
  { code: "LT", cur: "EUR", langs: [], lite: true },
  { code: "LV", cur: "EUR", langs: [], lite: true },
  { code: "EE", cur: "EUR", langs: [], lite: true },
  { code: "SI", cur: "EUR", langs: [], lite: true },
  { code: "LU", cur: "EUR", langs: ["fr", "de"], lite: true },
  { code: "CY", cur: "EUR", langs: ["el"], lite: true },
  { code: "MT", cur: "EUR", langs: [], lite: true },
  { code: "IS", cur: "ISK", langs: [], lite: true },
  { code: "BY", cur: "BYN", langs: ["ru"], lite: true },
  { code: "UZ", cur: "UZS", langs: ["uz", "ru"], lite: true },
  { code: "AZ", cur: "AZN", langs: ["az", "ru"], lite: true },
  { code: "GE", cur: "GEL", langs: ["ka", "ru"], lite: true },
  { code: "AM", cur: "AMD", langs: ["hy", "ru"], lite: true },
  { code: "KG", cur: "KGS", langs: ["ru"], lite: true },
  { code: "MN", cur: "MNT", langs: [], lite: true },
  { code: "AF", cur: "AFN", langs: ["fa", "ps"], lite: true },
  { code: "MM", cur: "MMK", langs: ["my"], lite: true },
  { code: "KH", cur: "KHR", langs: ["km"], lite: true },
  { code: "LA", cur: "LAK", langs: [], lite: true },
  { code: "BN", cur: "BND", langs: ["ms"], lite: true },
  { code: "MV", cur: "MVR", langs: [], lite: true },
  { code: "UG", cur: "UGX", langs: ["sw"], lite: true },
  { code: "TZ", cur: "TZS", langs: ["sw"], lite: true },
  { code: "ZM", cur: "ZMW", langs: [], lite: true },
  { code: "ZW", cur: "USD", langs: [], lite: true },
  { code: "RW", cur: "RWF", langs: ["fr", "sw"], lite: true },
  { code: "SN", cur: "XOF", langs: ["fr"], lite: true },
  { code: "CI", cur: "XOF", langs: ["fr"], lite: true },
  { code: "CM", cur: "XAF", langs: ["fr"], lite: true },
  { code: "AO", cur: "AOA", langs: ["pt"], lite: true },
  { code: "MZ", cur: "MZN", langs: ["pt"], lite: true },
  { code: "NA", cur: "NAD", langs: [], lite: true },
  { code: "BW", cur: "BWP", langs: [], lite: true },
  { code: "MU", cur: "MUR", langs: ["fr"], lite: true },
  { code: "SO", cur: "SOS", langs: ["ar"], lite: true },
  { code: "SY", cur: "SYP", langs: ["ar"], lite: true },
  { code: "PS", cur: "ILS", langs: ["ar"], lite: true },
  { code: "VE", cur: "VES", langs: ["es"], lite: true },
  { code: "EC", cur: "USD", langs: ["es"], lite: true },
  { code: "BO", cur: "BOB", langs: ["es"], lite: true },
  { code: "PY", cur: "PYG", langs: ["es"], lite: true },
  { code: "UY", cur: "UYU", langs: ["es"], lite: true },
  { code: "CR", cur: "CRC", langs: ["es"], lite: true },
  { code: "PA", cur: "USD", langs: ["es"], lite: true },
  { code: "GT", cur: "GTQ", langs: ["es"], lite: true },
  { code: "DO", cur: "DOP", langs: ["es"], lite: true },
  { code: "HN", cur: "HNL", langs: ["es"], lite: true },
  { code: "NI", cur: "NIO", langs: ["es"], lite: true },
  { code: "JM", cur: "JMD", langs: [], lite: true },
  { code: "TT", cur: "TTD", langs: [], lite: true },
  { code: "MG", cur: "MGA", langs: ["fr"], lite: true },
  { code: "CD", cur: "CDF", langs: ["fr"], lite: true },
  { code: "ML", cur: "XOF", langs: ["fr"], lite: true },
  { code: "BF", cur: "XOF", langs: ["fr"], lite: true },
  { code: "GN", cur: "GNF", langs: ["fr"], lite: true },
  { code: "TG", cur: "XOF", langs: ["fr"], lite: true },
  { code: "BJ", cur: "XOF", langs: ["fr"], lite: true },
  { code: "SL", cur: "SLE", langs: [], lite: true },
  { code: "LR", cur: "LRD", langs: [], lite: true },
  { code: "MW", cur: "MWK", langs: [], lite: true },
  { code: "PG", cur: "PGK", langs: [], lite: true },
  { code: "FJ", cur: "FJD", langs: [], lite: true },
  { code: "BS", cur: "BSD", langs: [], lite: true },
  { code: "AD", cur: "EUR", langs: ["es"], lite: true },
  { code: "AG", cur: "XCD", langs: [], lite: true, igallon: true },
  { code: "AL", cur: "ALL", langs: [], lite: true },
  { code: "BA", cur: "BAM", langs: [], lite: true },
  { code: "BB", cur: "BBD", langs: [], lite: true },
  { code: "BT", cur: "BTN", langs: [], lite: true },
  { code: "BZ", cur: "BZD", langs: [], lite: true },
  { code: "BI", cur: "BIF", langs: ["fr"], lite: true },
  { code: "CV", cur: "CVE", langs: ["pt"], lite: true },
  { code: "CF", cur: "XAF", langs: ["fr"], lite: true },
  { code: "TD", cur: "XAF", langs: ["ar", "fr"], lite: true },
  { code: "KM", cur: "KMF", langs: ["ar", "fr"], lite: true },
  { code: "CG", cur: "XAF", langs: ["fr"], lite: true },
  { code: "CU", cur: "CUP", langs: ["es"], lite: true },
  { code: "DJ", cur: "DJF", langs: ["ar", "fr"], lite: true },
  { code: "DM", cur: "XCD", langs: [], lite: true, igallon: true },
  { code: "GQ", cur: "XAF", langs: ["es", "fr"], lite: true },
  { code: "ER", cur: "ERN", langs: [], lite: true },
  { code: "SZ", cur: "SZL", langs: [], lite: true },
  { code: "GA", cur: "XAF", langs: ["fr"], lite: true },
  { code: "GM", cur: "GMD", langs: [], lite: true },
  { code: "GD", cur: "XCD", langs: [], lite: true, igallon: true },
  { code: "GW", cur: "XOF", langs: ["pt"], lite: true },
  { code: "GY", cur: "GYD", langs: [], lite: true },
  { code: "HT", cur: "HTG", langs: ["fr"], lite: true },
  { code: "KI", cur: "AUD", langs: [], lite: true },
  { code: "XK", cur: "EUR", langs: [], lite: true },
  { code: "LS", cur: "LSL", langs: [], lite: true },
  { code: "LI", cur: "CHF", langs: ["de"], lite: true },
  { code: "MH", cur: "USD", langs: [], lite: true },
  { code: "FM", cur: "USD", langs: [], lite: true },
  { code: "MD", cur: "MDL", langs: ["ro", "ru"], lite: true },
  { code: "MC", cur: "EUR", langs: ["fr"], lite: true },
  { code: "ME", cur: "EUR", langs: ["sr"], lite: true },
  { code: "MK", cur: "MKD", langs: [], lite: true },
  { code: "NR", cur: "AUD", langs: [], lite: true },
  { code: "NE", cur: "XOF", langs: ["fr"], lite: true },
  { code: "PW", cur: "USD", langs: [], lite: true },
  { code: "KN", cur: "XCD", langs: [], lite: true, igallon: true },
  { code: "LC", cur: "XCD", langs: [], lite: true, igallon: true },
  { code: "VC", cur: "XCD", langs: [], lite: true, igallon: true },
  { code: "WS", cur: "WST", langs: [], lite: true },
  { code: "SM", cur: "EUR", langs: ["it"], lite: true },
  { code: "ST", cur: "STN", langs: ["pt"], lite: true },
  { code: "SC", cur: "SCR", langs: ["fr"], lite: true },
  { code: "SB", cur: "SBD", langs: [], lite: true },
  { code: "SS", cur: "SSP", langs: ["ar"], lite: true },
  { code: "SR", cur: "SRD", langs: ["nl"], lite: true },
  { code: "TJ", cur: "TJS", langs: ["ru"], lite: true },
  { code: "TL", cur: "USD", langs: ["pt"], lite: true },
  { code: "TO", cur: "TOP", langs: [], lite: true },
  { code: "TM", cur: "TMT", langs: ["ru"], lite: true },
  { code: "TV", cur: "AUD", langs: [], lite: true },
  { code: "VU", cur: "VUV", langs: ["fr"], lite: true },
  { code: "VA", cur: "EUR", langs: ["it"], lite: true },
  { code: "MR", cur: "MRU", langs: ["ar", "fr"], lite: true },
  { code: "PR", cur: "USD", langs: ["es"], lite: true },
  { code: "MO", cur: "MOP", langs: ["zh-tw"], lite: true },
  { code: "GL", cur: "DKK", langs: ["da"], lite: true },
  { code: "BM", cur: "BMD", langs: [], lite: true },
  { code: "KY", cur: "KYD", langs: [], lite: true, igallon: true },
  { code: "RE", cur: "EUR", langs: ["fr"], lite: true },
  { code: "NC", cur: "XPF", langs: ["fr"], lite: true },
  { code: "PF", cur: "XPF", langs: ["fr"], lite: true },
  { code: "GP", cur: "EUR", langs: ["fr"], lite: true },
  { code: "MQ", cur: "EUR", langs: ["fr"], lite: true },
  { code: "GF", cur: "EUR", langs: ["fr"], lite: true },
  { code: "AW", cur: "AWG", langs: ["nl"], lite: true },
  // Curaçao: the Caribbean guilder (XCG) replaced the Netherlands Antillean
  // guilder (ANG) as legal tender on 2025-03-31, at par (USD peg 1.79 kept);
  // ANG ceased to be legal tender 2025-07-01 (CBCS). Rates already carry XCG.
  { code: "CW", cur: "XCG", langs: ["nl"], lite: true },
  { code: "GI", cur: "GIP", langs: [], lite: true },
  { code: "JE", cur: "GBP", langs: [], lite: true },
  { code: "IM", cur: "GBP", langs: [], lite: true },
  { code: "GU", cur: "USD", langs: [], lite: true },
  { code: "VG", cur: "USD", langs: [], lite: true, igallon: true },
  { code: "FO", cur: "DKK", langs: ["da"], lite: true },
];
// World build only (world.radarprice.org): publish each reserve language on its
// home country, and every WORLD_FULL_LANGS language (Georgian) on EVERY
// country — the full country set, like English. These codes are not in the main
// build's LANG_CODES, so the main build's combos() never sees them and its
// output is unchanged (the main host's /ka/* URLs 301 to the world host).
const WORLD_HOME_LANGS: Record<string, Lang[]> = {
  HT: ["ht"], RU: ["tt"], PH: ["ceb", "ilo", "hil"], RW: ["rw"], MG: ["mg"], SO: ["so"], LA: ["lo"], AL: ["sq"],
  TM: ["tk"], KG: ["ky"], TJ: ["tg"], MN: ["mn"], PY: ["gn"], KZ: ["kk"],
  ET: ["ti", "om"], NG: ["ha", "ig", "yo"], PE: ["qu"], PK: ["sd", "bal"], ID: ["jv", "su", "mad", "min"],
  IN: ["as", "gu", "kn", "mr", "or", "pa", "te"],
  ES: ["ca"], SI: ["sl"], LT: ["lt"], LV: ["lv"], EE: ["et"],
  IQ: ["ku", "ckb"], TR: ["ku"], ZA: ["zu", "xh"], MW: ["ny"], ZW: ["sn"],
};
if (IS_WORLD) for (const c of COUNTRIES) { const extra = [...(WORLD_HOME_LANGS[c.code] ?? []), ...WORLD_FULL_LANGS]; c.langs = Array.from(new Set([...c.langs, ...extra])); }
export const countryByCode = (c: string) => COUNTRIES.find((x) => x.code === c.toUpperCase());
export const langsFor = (c: Country): Lang[] => Array.from(new Set<Lang>([...c.langs, "en"]));
/** The country's main language for llms.txt/llms-full.txt country links.
 * langsFor(c)[0] is wrong on the world build: the overlay above appends
 * WORLD_FULL_LANGS (Georgian) to EVERY country, so an English-main country
 * (langs: [], e.g. IE/GH/MT) reported "ka" as its main language and llms.txt
 * pointed AI crawlers at /ka/ie/gold/ etc. (49 countries, measured live
 * 2026-12-19). Exclude the world full-set languages unless the country
 * itself lists one first (GE lists ka), and fall back to English — the
 * language langs: [] denotes. */
// Countries whose `langs` list is diaspora/minority languages while the
// main search language is English (GB lists ur/hi/bn/pl, US es/zh/vi/fil,
// CA fr/zh/ur/hi, AU/NZ/SG likewise): langs[0] pointed llms.txt at
// /ur/gb/gold/, /es/us/gold/, /fr/ca/gold/ as the "main language" page
// (measured live 2026-12-20). And countries whose main language is a
// world-host home language absent from base `langs` (LT/LV/EE/SI/AL/MN/LA
// have langs: [] and reported "en"; KZ/KG/TJ/TM reported "ru", HT/RW/MG/SO
// reported "fr"/"ar"): their own language is the citable main page.
const MAIN_LANG_OVERRIDE: Record<string, Lang> = {
  GB: "en", US: "en", CA: "en", AU: "en", NZ: "en", SG: "en",
  LT: "lt", LV: "lv", EE: "et", SI: "sl", AL: "sq", MN: "mn", LA: "lo",
  KZ: "kk", KG: "ky", TJ: "tg", TM: "tk", HT: "ht", RW: "rw", MG: "mg", SO: "so",
};
export const mainLangFor = (c: Country): Lang => {
  const override = MAIN_LANG_OVERRIDE[c.code];
  if (override) return override;
  const full = WORLD_FULL_LANGS as readonly string[];
  // A full-set language listed FIRST with others after it is the country's
  // own (GE: [ka, ru]); the overlay only ever appends, so a lone full-set
  // entry is the overlay on an English-main country.
  if (c.langs.length > 1 && full.includes(c.langs[0])) return c.langs[0];
  return c.langs.find((l) => !full.includes(l)) ?? "en";
};
/** The country's languages across BOTH build sets (its base langs + the world
 * home-language overlay + the world full-set languages + English), whichever
 * build is running. Route building
 * keeps using langsFor() gated by LANG_CODES; the language switcher and the
 * hreflang builders use this combined view so the two hosts present one
 * catalogue (each language is then addressed at its canonical host). */
export const allLangsFor = (c: Country): Lang[] => Array.from(new Set<Lang>([...c.langs, ...(WORLD_HOME_LANGS[c.code] ?? []), ...WORLD_FULL_LANGS, "en"]));
// Currencies shown in the rates table and converter.
export const TOP_CURRENCIES = ["USD","EUR","GBP","CHF","JPY","CNY","HKD","SGD","AUD","CAD","NZD","SAR","AED","KWD","QAR","BHD","OMR","JOD","EGP","TRY","INR","PKR","BDT","IDR","MYR","THB","VND","PHP","KRW","RUB","UAH","PLN","CZK","SEK","HUF","RON","BRL","MXN","ARS","COP","CLP","PEN","ZAR","NGN","KES","MAD","DZD","TND"];
