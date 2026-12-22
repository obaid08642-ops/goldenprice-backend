import { countryName, currencyName } from "./format";
import type { Lang } from "../data/languages";

// Switcher-only short display names (owner requests 2026-12-07, two passes).
//
// The header country switcher (layouts/Base.astro) renders one row per
// country: flag, country name, and a second line "currency name · CODE".
// Both names come from ICU via Intl.DisplayNames (lib/format.ts), and a few
// ICU names are far too long for that row — BAM's name exceeds 28 chars in
// 75 of the 97 shipped languages (Arabic: «مارك البوسنة والهرسك قابل
// للتحويل», 33), and Hong Kong / Macao carry a spelled-out "SAR China"
// qualifier in dozens of languages. The rows truncated mid-phrase and the
// panel had to be sized for the longest sentence.
//
// The maps below swap ONLY those names, ONLY for the switcher, for the
// genuinely used short forms (the currency's common short name, or the bare
// place name without the SAR qualifier). Everything else — page content,
// tables, titles, JSON-LD, the /boot statics, SEO text — keeps the full
// official Intl names via lib/format.ts, which this module never changes:
// the wrappers consult the map first, then the parenthetical rule below,
// and otherwise fall back to format.ts untouched.
//
// Keyed by ISO code, then by site language code. A missing entry is the
// normal case (ICU name already fits) — not an error. Locales whose ICU
// name is literally the English string (fil, gn, ht, ceb, mad, min, ilo,
// hil, bal, ny for BAM) get the English short form, which is the correct
// short form of the string they actually render. Languages with no entry
// here keep the full ICU name and the row's ellipsis handles it (see
// .dd-nm / .dd-cu in styles/global.css).
//
// PASS 2 (owner's second round, same day) adds:
//  - his named trims: AE «الإمارات العربية المتحدة» → «الإمارات العربية»,
//    SA «المملكة العربية السعودية» → «السعودية», PGK dropping «الجديدة»,
//    TTD dropping "and Tobago" from the CURRENCY name, CF in Arabic with
//    جمهورية abbreviated, MO dropping «الخاصة», HK dropping its
//    parenthetical — each applied in Arabic + English + every language
//    where the same long form measurably appears and a genuinely used
//    short form can be stated (never an invented name; the two Congos and
//    the two Koreas stay fully distinguishable — see the rule guard).
//  - Hong Kong / Macao bare-stem overrides for EVERY language whose CLDR
//    form carries a parenthetical or an SAR suffix/abbreviation (pass 1
//    covered only the over-threshold ones). Each value is the place-name
//    stem exactly as it appears inside that language's CLDR string.
//  - a trailing-parenthetical rule in the wrappers (below).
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
  // (my: the stem «ဒိုဘရာ» is the last word of the CLDR string.)
  STN: { ar: "دوبرا", en: "Dobra", pt: "Dobra", pl: "Dobra", my: "ဒိုဘရာ" },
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
  // Papua New Guinea Kina — pass 2, owner-directed: drop the "New"
  // qualifier from the CURRENCY name («كينا بابوا غينيا الجديدة» →
  // «كينا بابوا غينيا»), applied where the qualifier is a separable word
  // and the result still names the country. English is deliberately NOT
  // overridden: at 22 chars it fits, and "Papua Guinean" without "New"
  // would point at the Indonesian province of Papua — a different place.
  PGK: {
    ar: "كينا بابوا غينيا",
    ha: "Kina na ƙasar Papua Guinea",
    ig: "Ego Kina obodo Papua Guinea",
    lt: "Papua Gvinėjos kina",
  },
  // Trinidad & Tobago Dollar — pass 2, owner-directed: drop the second
  // island from the CURRENCY name («دولار ترينداد وتوباغو» →
  // «دولار ترينيداد»); the COUNTRY name keeps both islands. Applied in
  // Arabic + English + every over-threshold language where "and Tobago"
  // is a separable phrase (Polish/Czech CLDR already use the
  // Trinidad-only adjective unaided). Each value is the CLDR string with
  // the "and Tobago" segment removed, in the string's own spelling.
  // Fused adjectival forms (de, sr, hr, sk, …) and under-threshold forms
  // keep the full name — rewriting their morphology would invent names.
  TTD: {
    ar: "دولار ترينداد",
    en: "Trinidad Dollar",
    el: "Δολάριο Τρινιντάντ",
    sq: "Dollari i Trinidadit",
    my: "ထရီနီဒတ် ဒေါ်လာ",
    ha: "Dalar ƙasar Trinidad",
    ta: "டிரினிடாட் டாலர்",
    fi: "Trinidadin dollari",
    fil: "Dolyar ng Trinidad",
    km: "ដុល្លារ​ទ្រីនីដាដ",
    kn: "ಟ್ರಿನಿಡಾಡ್ ಡಾಲರ್",
    mn: "Тринидад доллар",
    so: "Doolarka Tirinidad",
    te: "ట్రినిడాడ్ డాలర్",
    ml: "ട്രിനിഡാഡ് ഡോളർ",
  },
};

export const SHORT_COUNTRY_NAMES: Record<string, Partial<Record<Lang, string>>> = {
  // Hong Kong — bare place name in EVERY language whose CLDR form carries
  // a parenthetical, an SAR abbreviation (SAR/RAE/SRA/DAK/ZAO/…) or a
  // spelled-out SAR qualifier (pass 1: the 19 over-threshold languages;
  // pass 2: the rest). Each value is the place-name stem exactly as it
  // appears inside that language's CLDR string. Languages not listed
  // (zh, ja, ko, ru, tg, uz, ca, my, …) reach the same bare stem through
  // the parenthetical rule in the wrapper below, or are already bare.
  HK: {
    ar: "هونغ كونغ",
    en: "Hong Kong",
    es: "Hong Kong",
    fr: "Hong Kong",
    de: "Hongkong",
    pt: "Hong Kong",
    id: "Hong Kong",
    hi: "हाँग काँग",
    vi: "Hồng Kông",
    th: "ฮ่องกง",
    nl: "Hongkong",
    pl: "Hongkong",
    ro: "Hong Kong",
    el: "Χονγκ Κονγκ",
    cs: "Hongkong",
    uk: "Гонконг",
    fa: "هنگ‌کنگ",
    ms: "Hong Kong",
    sw: "Hong Kong",
    he: "הונג קונג",
    sr: "Hongkong",
    bg: "Хонконг",
    hr: "Hong Kong",
    sk: "Hongkong",
    fi: "Hongkong",
    az: "Honq Konq",
    ne: "हङकङ",
    si: "හොංකොං",
    fil: "Hong Kong",
    am: "ሆንግ ኮንግ",
    ml: "ഹോങ്കോങ്",
    km: "ហុងកុង",
    ta: "ஹாங்காங்",
    ka: "ჰონკონგი",
    as: "হং কং",
    gn: "Hong Kong",
    ha: "Hong Kong",
    ht: "Hong Kong",
    jv: "Hong Kong",
    ceb: "Hong Kong",
    mad: "Hong Kong",
    min: "Hong Kong",
    ilo: "Hong Kong",
    hil: "Hong Kong",
    tt: "Гонконг",
    bal: "Hong Kong",
    kn: "ಹಾಂಗ್ ಕಾಂಗ್",
    lo: "ຮົງກົງ",
    mn: "Хонг-Конг",
    mr: "हाँगकाँग",
    or: "ହଂ କଂ",
    pa: "ਹਾਂਗ ਕਾਂਗ",
    qu: "Hong Kong",
    ti: "ሆንግ ኮንግ",
    yo: "Hong Kong",
    om: "Hoong Koong",
    sl: "Hongkong",
    lt: "Honkongas",
    lv: "Honkonga",
    // Second marker sweep: short forms that still carried an "SAR"
    // suffix/prefix or a spelled-out SAR word (several are under the
    // length thresholds, which is why the first sweep missed them).
    // Stems as spelled inside each CLDR string (zu/xh keep their noun
    // prefix; et takes the nominative of its genitive stem).
    sv: "Hongkong",
    da: "Hongkong",
    no: "Hongkong",
    et: "Hongkong",
    ur: "ہانگ کانگ",
    ps: "هانګ کانګ",
    sd: "هانگ ڪانگ",
    gu: "હોંગકોંગ",
    ku: "Hong Kong",
    te: "హాంకాంగ్",
    ig: "Hong Kong",
    ny: "Hong Kong",
    zu: "i-Hong Kong",
    xh: "EHong Kong",
  },
  // Macao — same SAR-qualifier pattern; same stem treatment as HK.
  // Arabic follows the owner's pass-2 form: the CLDR string
  // «منطقة ماكاو الإدارية الخاصة» with «الخاصة» dropped (CLDR's own
  // spelling «ماكاو» kept). Languages not listed reach the bare stem via
  // the parenthetical rule or are already bare.
  MO: {
    ar: "منطقة ماكاو الإدارية",
    en: "Macao",
    es: "Macao",
    fr: "Macao",
    de: "Macau",
    pt: "Macau",
    id: "Makau",
    hi: "मकाऊ",
    vi: "Macao",
    th: "มาเก๊า",
    nl: "Macau",
    pl: "Makau",
    ro: "Macao",
    sr: "Makao",
    fa: "ماکائو",
    he: "מקאו",
    bg: "Макао",
    fi: "Macao",
    hy: "Մակաո",
    ne: "मकाउ",
    si: "මැකාවු",
    am: "ማካኦ",
    ml: "മക്കാവു",
    km: "ម៉ាកាវ",
    ta: "மகாவ்",
    ka: "მაკაო",
    as: "মাকাও",
    ha: "Macao",
    jv: "Makau",
    tt: "Макао",
    kn: "ಮಕಾವು",
    lo: "ມາກາວ",
    mn: "Макао",
    or: "ମାକାଉ",
    ti: "ማካው",
    yo: "Macao",
    om: "Maka’oo",
    sl: "Makav",
    lt: "Makao",
    lv: "Makao",
    et: "Macau",
    // Second marker sweep, same treatment as HK (stems as spelled in
    // each CLDR string; zu/xh keep their noun prefix).
    el: "Μακάο",
    cs: "Macao",
    sv: "Macao",
    sk: "Macao",
    da: "Macao",
    no: "Macao",
    uk: "Макао",
    ur: "مکاؤ",
    ps: "مکاو",
    sd: "مڪائو",
    gu: "મકાઉ",
    ku: "Makao",
    te: "మకావ్",
    ms: "Macau",
    sw: "Makau",
    hr: "Makao",
    fil: "Macau",
    gn: "Macao",
    ht: "Macao",
    ig: "Macao",
    ceb: "Macao",
    mad: "Macao",
    min: "Macao",
    ilo: "Macao",
    hil: "Macao",
    bal: "Macao",
    ny: "Macao",
    qu: "Macao",
    zu: "i-Macau",
    xh: "EMacao",
  },
  // St. Vincent & Grenadines — over 30 chars in 14 languages; short forms
  // exist for these four (the rest keep the full name + ellipsis).
  VC: {
    fr: "Saint-Vincent",
    mg: "Saint-Vincent",
    hu: "Saint Vincent",
    lt: "Šventasis Vincentas",
  },
  // United Arab Emirates — pass 2, owner-directed: drop «المتحدة»
  // (Arabic only; the other languages' forms fit or have no statable
  // short — hy/ka at 31 chars are listed in the PR body as left).
  AE: { ar: "الإمارات العربية" },
  // Saudi Arabia — pass 2, owner-directed: «المملكة العربية السعودية» →
  // «السعودية», the standard Arabic short name (Arabic only; every other
  // language's form is already short — en "Saudi Arabia" is 12 chars).
  SA: { ar: "السعودية" },
  // Central African Republic — pass 2. Arabic takes the owner's
  // abbreviation «ج. أفريقيا الوسطى» (جمهورية → ج.) rather than the bare
  // «أفريقيا الوسطى», which also names the wider Central Africa region —
  // the abbreviation keeps the country unambiguous. Russian/Ukrainian
  // take «ЦАР», the standard abbreviation in both languages' media.
  CF: { ar: "ج. أفريقيا الوسطى", ru: "ЦАР", uk: "ЦАР" },
};

// Trailing-parenthetical rule (pass 2): CLDR appends a parenthesised
// gloss to a handful of names — "(Burma)" after Myanmar in ~85 languages,
// "(SAR)"/"(China)" after Hong Kong and Macao, "(BCEAO)"/"(BEAC)" after
// the CFA francs, the ISO code itself after BAM (ja) and VES (bg). In the
// switcher row the gloss is noise (the row's flag + code carry the
// identity), so the wrappers strip a TRAILING parenthetical when no
// override is registered. The strip never fires for the pairs below,
// where the parenthetical is load-bearing:
//  - CD/CG (bg, lv, si, tt, or, qu, and zh/zh-tw whose gloss is fullwidth
//    «刚果（金）»/«剛果（布拉薩）»): stripping would leave BOTH Congos as
//    bare "Конго"/"Kongo" (or CD bare against CG's already-bare qu form)
//    — the two Congos must stay distinguishable. Japanese is NOT excluded:
//    there the results stay full distinct names («コンゴ民主共和国» vs
//    «コンゴ共和国»).
//  - VG (ru, ky): "(UK)" is the only distinguisher from the US Virgin
//    Islands; a bare «Виргинские о-ва» would misidentify the country.
//  - PF (ky): "(French)" is the country's distinguishing qualifier —
//    bare «Полинезия» names the wider region, not the country.
//  - XPF (ta, pa): "(CFP)" is the currency's own defining acronym, part
//    of its name (and the forms are short already).
// The exhaustive smoke test re-verifies the guard mechanically: after
// overrides + rule, no two countries share a switcher name in any
// language, and no two currencies do either — except XOF/XAF, whose
// stripped forms coincide at "franc CFA"/"CFA-Franc" because both
// currencies genuinely carry that one common name (the row's ISO code
// distinguishes them, exactly as in real-world usage and in the pass-1
// Spanish overrides).
const PAREN_STRIP_OFF_COUNTRIES: Record<string, readonly string[]> = {
  CD: ["bg", "lv", "si", "tt", "or", "qu", "zh", "zh-tw"],
  CG: ["bg", "lv", "zh", "zh-tw"],
  VG: ["ru", "ky"],
  PF: ["ky"],
};
const PAREN_STRIP_OFF_CURRENCIES: Record<string, readonly string[]> = {
  XPF: ["ta", "pa"],
};

const stripTrailingParen = (name: string): string => {
  // ASCII and fullwidth （） glosses alike (CLDR uses fullwidth in zh/zh-tw),
  // including one nested pair; the load-bearing cases are excluded above,
  // never stripped.
  const s = name.replace(/\s*(?:\((?:[^()]|\([^()]*\))*\)|（(?:[^（）]|（[^（）]*）)*）)\s*$/, "").trim();
  return s.length > 0 ? s : name;
};

// Own-property reads only: the maps above are plain objects, so a raw
// prototype key ("__proto__" code with a "constructor"/"toString" lang)
// would inherit Object.prototype members and return a function as the
// displayed name. A non-string code degrades to its string form (or ""
// for null/undefined) so the declared string return always holds.
const ownOf = (map: Record<string, unknown>, key: string): unknown =>
  Object.hasOwn(map, key) ? map[key] : undefined;
const shortOf = (map: Record<string, Partial<Record<Lang, string>>>, code: string, lang: Lang): string | undefined => {
  const entry = ownOf(map, code);
  if (!entry || typeof entry !== "object") return undefined;
  const v = ownOf(entry as Record<string, unknown>, lang);
  return typeof v === "string" && v ? v : undefined;
};
const parenStripOff = (map: Record<string, readonly string[]>, code: string, lang: Lang): boolean => {
  const list = ownOf(map, code);
  return Array.isArray(list) && list.includes(lang);
};
const codeOf = (code: string): string =>
  typeof code === "string" ? code : code == null ? "" : String(code);

/** Currency name for the header country switcher ONLY: short-name override
 * when one is registered, else the Intl name with a trailing parenthetical
 * gloss stripped (unless excluded above), else the full Intl name. */
export const switcherCurrencyName = (lang: Lang, cur: string): string => {
  const code = codeOf(cur);
  const short = shortOf(SHORT_CURRENCY_NAMES, code, lang);
  if (short) return short;
  try {
    const n = currencyName(lang, code);
    return parenStripOff(PAREN_STRIP_OFF_CURRENCIES, code, lang) ? n : stripTrailingParen(n);
  } catch { return code; }
};

/** Country name for the header country switcher ONLY: short-name override
 * when one is registered, else the Intl name with a trailing parenthetical
 * gloss stripped (unless excluded above), else the full Intl name. */
export const switcherCountryName = (lang: Lang, code: string): string => {
  const cc = codeOf(code);
  const short = shortOf(SHORT_COUNTRY_NAMES, cc, lang);
  if (short) return short;
  try {
    const n = countryName(lang, cc);
    return parenStripOff(PAREN_STRIP_OFF_COUNTRIES, cc, lang) ? n : stripTrailingParen(n);
  } catch { return cc; }
};
