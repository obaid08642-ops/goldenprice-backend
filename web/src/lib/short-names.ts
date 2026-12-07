import { countryName, currencyName } from "./format";
import type { Lang } from "../data/languages";

// Switcher-only short display names (owner request 2026-12-07).
//
// The header country switcher (layouts/Base.astro) renders one row per
// country: flag, country name, and a second line "currency name · CODE".
// Both names come from ICU via Intl.DisplayNames (lib/format.ts), and a few
// ICU names are far too long for that row — BAM's name exceeds 28 chars in
// 75 of the 97 shipped languages (Arabic: «مارك البوسنة والهرسك قابل
// للتحويل», 33), and Hong Kong / Macao carry a spelled-out "SAR China"
// qualifier in 19 / 13 languages. The rows truncated mid-phrase and the
// panel had to be sized for the longest sentence.
//
// The maps below swap ONLY those names, ONLY for the switcher, for the
// genuinely used short forms (the currency's common short name, or the bare
// place name without the SAR qualifier). Everything else — page content,
// tables, titles, JSON-LD, the /boot statics, SEO text — keeps the full
// official Intl names via lib/format.ts, which this module never changes:
// the wrappers consult the map first and fall back to format.ts untouched.
//
// Keyed by ISO code, then by site language code. A missing entry is the
// normal case (ICU name already fits) — not an error. Locales whose ICU
// name is literally the English string (fil, gn, ht, ceb, mad, min, ilo,
// hil, bal, ny for BAM) get the English short form, which is the correct
// short form of the string they actually render. Languages with no entry
// here keep the full ICU name and the row's ellipsis handles it (see
// .dd-nm / .dd-cu in styles/global.css).
export const SHORT_CURRENCY_NAMES: Record<string, Partial<Record<Lang, string>>> = {
  // Bosnia-Herzegovina Convertible Mark — over 28 chars in 75 languages.
  BAM: {
    ar: "مارك بوسني",
    en: "Convertible Mark",
    de: "Konvertible Mark",
    es: "Marco convertible",
    pt: "Marco conversível",
    it: "Marco convertibile",
    ru: "Конвертируемая марка",
    uk: "Конвертована марка",
    bg: "Конвертируема марка",
    tr: "Konvertibl Mark",
    sr: "konvertibilna marka",
    sl: "konvertibilna marka",
    id: "Mark Konvertibel",
    jv: "Mark Konvertibel",
    fil: "Convertible Mark",
    gn: "Convertible Mark",
    ht: "Convertible Mark",
    ceb: "Convertible Mark",
    mad: "Convertible Mark",
    min: "Convertible Mark",
    ilo: "Convertible Mark",
    hil: "Convertible Mark",
    bal: "Convertible Mark",
    ny: "Convertible Mark",
  },
  // São Tomé & Príncipe Dobra — the currency is simply "the dobra".
  STN: { ar: "دوبرا", en: "Dobra", pt: "Dobra", pl: "Dobra" },
  // Netherlands Antillean Guilder — common short name drops "Netherlands".
  ANG: {
    en: "Antillean Guilder",
    nl: "Antilliaanse gulden",
    de: "Antillen-Gulden",
    ru: "Антильский гульден",
    uk: "Антильський гульден",
    pt: "Florim antilhano",
  },
  // United Arab Emirates Dirham — "Dirham of the Emirates" short forms
  // (the row's AED code and the UAE country name keep it unambiguous;
  // German/Russian CLDR already render the abbreviation form unaided).
  AED: {
    es: "Dírham de los Emiratos",
    fr: "Dirham des Émirats",
    pt: "Dirham dos Emirados",
    it: "Dirham degli Emirati",
    ca: "Dírham dels Emirats",
    nl: "VAE-dirham",
    tr: "BAE dirhemi",
  },
  // CFA francs — Spanish CLDR spells out the region; "Franco CFA" is the
  // standard Spanish short name (French/German CLDR already render it).
  XOF: { es: "Franco CFA" },
  XAF: { es: "Franco CFA" },
  // CFP Franc — Russian/Ukrainian CLDR spell out "French Pacific franc";
  // «Франк КФП» is the standard short name. Hungarian mirrors the CFP form.
  XPF: { ru: "Франк КФП", uk: "Франк КФП", hu: "CFP frank" },
};

export const SHORT_COUNTRY_NAMES: Record<string, Partial<Record<Lang, string>>> = {
  // Hong Kong — CLDR appends a spelled-out "SAR China" qualifier in 19
  // languages; the bare place name (the CLDR stem, unchanged) is the
  // universally used short form.
  HK: {
    ar: "هونغ كونغ",
    de: "Hongkong",
    hi: "हाँग काँग",
    vi: "Hồng Kông",
    th: "ฮ่องกง",
    fa: "هنگ‌کنگ",
    he: "הונג קונג",
    fi: "Hongkong",
    az: "Honq Konq",
    ne: "हङकङ",
    si: "හොංකොං",
    ka: "ჰონკონგი",
    ha: "Hong Kong",
    jv: "Hong Kong",
    mn: "Хонг-Конг",
    yo: "Hong Kong",
    sl: "Hongkong",
    lt: "Honkongas",
    lv: "Honkonga",
  },
  // Macao — same SAR-qualifier pattern in 13 languages; bare place name.
  MO: {
    hi: "मकाऊ",
    vi: "Macao",
    th: "มาเก๊า",
    fi: "Macao",
    ne: "मकाउ",
    si: "මැකාවු",
    ka: "მაკაო",
    ha: "Macao",
    jv: "Makau",
    mn: "Макао",
    sl: "Makav",
    lt: "Makao",
    lv: "Makao",
  },
  // St. Vincent & Grenadines — over 30 chars in 14 languages; short forms
  // exist for these four (the rest keep the full name + ellipsis).
  VC: {
    fr: "Saint-Vincent",
    mg: "Saint-Vincent",
    hu: "Saint Vincent",
    lt: "Šventasis Vincentas",
  },
};

/** Currency name for the header country switcher ONLY: short-name override
 * when one is registered, otherwise the full Intl name from format.ts. */
export const switcherCurrencyName = (lang: Lang, cur: string): string => {
  const short = SHORT_CURRENCY_NAMES[cur]?.[lang];
  if (short) return short;
  try { return currencyName(lang, cur); } catch { return cur; }
};

/** Country name for the header country switcher ONLY: short-name override
 * when one is registered, otherwise the full Intl name from format.ts. */
export const switcherCountryName = (lang: Lang, code: string): string => {
  const short = SHORT_COUNTRY_NAMES[code]?.[lang];
  if (short) return short;
  try { return countryName(lang, code); } catch { return code; }
};
