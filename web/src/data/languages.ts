// UI languages. Main set dictionaries live in i18n/lang/<code>.json; world set
// dictionaries live in i18n/lang-world/<code>.json. RTL (main): ar, fa, ur, he. RTL (world): sd, ckb.
// BUILD_SET is injected at build time by astro.config.mjs (vite define):
// "world" builds the world.radarprice.org set (English + the reserve/new
// languages below); anything else builds the main radarprice.org set (the 47
// launch languages — Georgian, Armenian, Khmer and Uzbek moved to the world
// set; ka is WORLD_FULL_LANGS, hy/km/uz are home-country (AM/KH/UZ) on world.
// km+uz moved 2027-01-01: the apex build measured 20,053 dist files against
// Cloudflare Pages' 20,000 cap, and their 120+119 apex files (plus one boot
// file each) are the headroom; both are AdSense-unsupported lite-home
// languages, so no ad surface or content is lost — the world build
// regenerates their full tail/editorial/country set and the apex
// 301-handovers /km/* and /uz/* there (scripts/world-redirects.mjs).
// Routes, sitemaps and data endpoints are all gated by
// LANG_CODES, so each build ships exactly its own set.
//
// Every language also carries a canonical `host`: the two builds are one
// multilingual site split across two subdomains (the 20,000-file Pages cap),
// so the language switcher and hreflang alternates list the FULL catalogue
// (ALL_LANGS) on both hosts and address each language at its own host via
// absLangUrl(). See WORLD-PLAN.md.
declare const __BUILD_SET__: string;
export const IS_WORLD = typeof __BUILD_SET__ !== "undefined" && __BUILD_SET__ === "world";
const MAIN_LANGS = [
  { code: "en", native: "English", dir: "ltr", bcp: "en", host: "main" }, { code: "ar", native: "العربية", dir: "rtl", bcp: "ar", host: "main" },
  { code: "es", native: "Español", dir: "ltr", bcp: "es", host: "main" }, { code: "fr", native: "Français", dir: "ltr", bcp: "fr", host: "main" },
  { code: "de", native: "Deutsch", dir: "ltr", bcp: "de", host: "main" }, { code: "pt", native: "Português", dir: "ltr", bcp: "pt", host: "main" },
  { code: "ru", native: "Русский", dir: "ltr", bcp: "ru", host: "main" }, { code: "tr", native: "Türkçe", dir: "ltr", bcp: "tr", host: "main" },
  { code: "id", native: "Bahasa Indonesia", dir: "ltr", bcp: "id", host: "main" }, { code: "hi", native: "हिन्दी", dir: "ltr", bcp: "hi", host: "main" },
  { code: "zh", native: "简体中文", dir: "ltr", bcp: "zh-CN", host: "main" }, { code: "zh-tw", native: "繁體中文", dir: "ltr", bcp: "zh-TW", host: "main" },
  { code: "ja", native: "日本語", dir: "ltr", bcp: "ja", host: "main" }, { code: "ko", native: "한국어", dir: "ltr", bcp: "ko", host: "main" },
  { code: "vi", native: "Tiếng Việt", dir: "ltr", bcp: "vi", host: "main" }, { code: "th", native: "ไทย", dir: "ltr", bcp: "th", host: "main" },
  { code: "it", native: "Italiano", dir: "ltr", bcp: "it", host: "main" }, { code: "nl", native: "Nederlands", dir: "ltr", bcp: "nl", host: "main" },
  { code: "pl", native: "Polski", dir: "ltr", bcp: "pl", host: "main" }, { code: "ro", native: "Română", dir: "ltr", bcp: "ro", host: "main" },
  { code: "el", native: "Ελληνικά", dir: "ltr", bcp: "el", host: "main" }, { code: "cs", native: "Čeština", dir: "ltr", bcp: "cs", host: "main" },
  { code: "hu", native: "Magyar", dir: "ltr", bcp: "hu", host: "main" }, { code: "sv", native: "Svenska", dir: "ltr", bcp: "sv", host: "main" },
  { code: "uk", native: "Українська", dir: "ltr", bcp: "uk", host: "main" }, { code: "bn", native: "বাংলা", dir: "ltr", bcp: "bn", host: "main" },
  { code: "ur", native: "اردو", dir: "rtl", bcp: "ur", host: "main" }, { code: "fa", native: "فارسی", dir: "rtl", bcp: "fa", host: "main" },
  { code: "ms", native: "Bahasa Melayu", dir: "ltr", bcp: "ms", host: "main" }, { code: "sw", native: "Kiswahili", dir: "ltr", bcp: "sw", host: "main" },
  { code: "he", native: "עברית", dir: "rtl", bcp: "he", host: "main" },
  { code: "sr", native: "Srpski", dir: "ltr", bcp: "sr-Latn", host: "main" },
  { code: "bg", native: "Български", dir: "ltr", bcp: "bg", host: "main" },
  { code: "hr", native: "Hrvatski", dir: "ltr", bcp: "hr", host: "main" },
  { code: "sk", native: "Slovenčina", dir: "ltr", bcp: "sk", host: "main" },
  { code: "da", native: "Dansk", dir: "ltr", bcp: "da", host: "main" },
  { code: "no", native: "Norsk", dir: "ltr", bcp: "nb", host: "main" },
  { code: "fi", native: "Suomi", dir: "ltr", bcp: "fi", host: "main" },
  { code: "az", native: "Azərbaycanca", dir: "ltr", bcp: "az", host: "main" },
  { code: "ne", native: "नेपाली", dir: "ltr", bcp: "ne", host: "main" },
  { code: "si", native: "සිංහල", dir: "ltr", bcp: "si", host: "main" },
  { code: "fil", native: "Filipino", dir: "ltr", bcp: "fil", host: "main" },
  { code: "ps", native: "پښتو", dir: "rtl", bcp: "ps", host: "main" },
  { code: "am", native: "አማርኛ", dir: "ltr", bcp: "am", host: "main" },
  { code: "my", native: "မြန်မာ", dir: "ltr", bcp: "my", host: "main" },
  { code: "ml", native: "മലയാളം", dir: "ltr", bcp: "ml", host: "main" },
  { code: "ta", native: "தமிழ்", dir: "ltr", bcp: "ta", host: "main" },
] as const;
// World set: English (the universal fallback every country publishes; its
// canonical host stays "main" — the world build still builds en pages locally
// for the root redirect and fallbacks) plus the reserve languages held back
// from the main launch by the 20,000-file hosting cap. New languages for the
// world project are added here (and their dictionaries to i18n/lang-world/).
const WORLD_LANGS = [
  { code: "en", native: "English", dir: "ltr", bcp: "en", host: "main" },
  { code: "ka", native: "ქართული", dir: "ltr", bcp: "ka", host: "world" },
  { code: "hy", native: "Հայերեն", dir: "ltr", bcp: "hy", host: "world" },
  { code: "as", native: "অসমীয়া", dir: "ltr", bcp: "as", host: "world" }, { code: "gn", native: "Avañe'ẽ", dir: "ltr", bcp: "gn", host: "world" },
  { code: "gu", native: "ગુજરાતી", dir: "ltr", bcp: "gu", host: "world" }, { code: "ha", native: "Hausa", dir: "ltr", bcp: "ha", host: "world" },
  { code: "ht", native: "Kreyòl Ayisyen", dir: "ltr", bcp: "ht", host: "world" }, { code: "ig", native: "Igbo", dir: "ltr", bcp: "ig", host: "world" },
  { code: "jv", native: "Basa Jawa", dir: "ltr", bcp: "jv", host: "world" }, { code: "su", native: "Basa Sunda", dir: "ltr", bcp: "su", host: "world" }, { code: "ceb", native: "Bisaya", dir: "ltr", bcp: "ceb", host: "world" }, { code: "mad", native: "Bhâsa Madhurâ", dir: "ltr", bcp: "mad", host: "world" }, { code: "min", native: "Baso Minangkabau", dir: "ltr", bcp: "min", host: "world" }, { code: "ilo", native: "Ilokano", dir: "ltr", bcp: "ilo", host: "world" }, { code: "hil", native: "Hiligaynon", dir: "ltr", bcp: "hil", host: "world" }, { code: "tt", native: "Татарча", dir: "ltr", bcp: "tt", host: "world" }, { code: "bal", native: "بلوچی", dir: "rtl", bcp: "bal", host: "world" }, { code: "kk", native: "Қазақша", dir: "ltr", bcp: "kk", host: "world" },
  { code: "kn", native: "ಕನ್ನಡ", dir: "ltr", bcp: "kn", host: "world" }, { code: "ky", native: "Кыргызча", dir: "ltr", bcp: "ky", host: "world" },
  { code: "lo", native: "ລາວ", dir: "ltr", bcp: "lo", host: "world" }, { code: "mg", native: "Malagasy", dir: "ltr", bcp: "mg", host: "world" },
  { code: "mn", native: "Монгол", dir: "ltr", bcp: "mn", host: "world" }, { code: "mr", native: "मराठी", dir: "ltr", bcp: "mr", host: "world" },
  { code: "or", native: "ଓଡ଼ିଆ", dir: "ltr", bcp: "or", host: "world" }, { code: "pa", native: "ਪੰਜਾਬੀ", dir: "ltr", bcp: "pa", host: "world" },
  { code: "qu", native: "Runasimi", dir: "ltr", bcp: "qu", host: "world" }, { code: "rw", native: "Kinyarwanda", dir: "ltr", bcp: "rw", host: "world" },
  { code: "sd", native: "سنڌي", dir: "rtl", bcp: "sd", host: "world" }, { code: "so", native: "Soomaali", dir: "ltr", bcp: "so", host: "world" },
  { code: "sq", native: "Shqip", dir: "ltr", bcp: "sq", host: "world" }, { code: "te", native: "తెలుగు", dir: "ltr", bcp: "te", host: "world" },
  { code: "tg", native: "Тоҷикӣ", dir: "ltr", bcp: "tg", host: "world" }, { code: "ti", native: "ትግርኛ", dir: "ltr", bcp: "ti", host: "world" },
  { code: "tk", native: "Türkmençe", dir: "ltr", bcp: "tk", host: "world" }, { code: "yo", native: "Yorùbá", dir: "ltr", bcp: "yo", host: "world" },
  { code: "om", native: "Afaan Oromoo", dir: "ltr", bcp: "om", host: "world" }, { code: "ca", native: "Català", dir: "ltr", bcp: "ca", host: "world" },
  { code: "sl", native: "Slovenščina", dir: "ltr", bcp: "sl", host: "world" }, { code: "lt", native: "Lietuvių", dir: "ltr", bcp: "lt", host: "world" },
  { code: "lv", native: "Latviešu", dir: "ltr", bcp: "lv", host: "world" }, { code: "et", native: "Eesti", dir: "ltr", bcp: "et", host: "world" },
  { code: "ku", native: "Kurdî (Kurmanji)", dir: "ltr", bcp: "ku", host: "world" }, { code: "ckb", native: "کوردی (سۆرانی)", dir: "rtl", bcp: "ckb", host: "world" },
  { code: "zu", native: "isiZulu", dir: "ltr", bcp: "zu", host: "world" }, { code: "ny", native: "Chichewa", dir: "ltr", bcp: "ny", host: "world" },
  { code: "sn", native: "chiShona", dir: "ltr", bcp: "sn", host: "world" }, { code: "xh", native: "isiXhosa", dir: "ltr", bcp: "xh", host: "world" },
  { code: "uz", native: "Oʻzbekcha", dir: "ltr", bcp: "uz", host: "world" },
  { code: "km", native: "ខ្មែរ", dir: "ltr", bcp: "km", host: "world" },
] as const;
export type Lang = (typeof MAIN_LANGS)[number]["code"] | (typeof WORLD_LANGS)[number]["code"];
export type Host = "main" | "world";
export const LANGS: readonly { code: Lang; native: string; dir: string; bcp: string; host: Host }[] = IS_WORLD ? WORLD_LANGS : MAIN_LANGS;
export const LANG_CODES = LANGS.map((l) => l.code) as Lang[];
// The full catalogue across both hosts (main set first, then world-only
// languages). The switcher and hreflang builders consume this on BOTH builds
// so the split site still reads as one multilingual site.
export const ALL_LANGS: readonly { code: Lang; native: string; dir: string; bcp: string; host: Host }[] = [...MAIN_LANGS, ...WORLD_LANGS.filter((w) => !MAIN_LANGS.some((m) => m.code === w.code))];
export const HOST_BASE: Record<Host, string> = { main: "https://radarprice.org", world: "https://world.radarprice.org" };
/** World-set languages published for EVERY country on the world build (the
 * full country set, like English — English itself is handled separately:
 * langsFor() adds it everywhere). Georgian is the first member (owner
 * decision 2026-12-05): ka was a home-only lite language on main (GE only),
 * so moving it frees a measured 119 files there (dist/ka 116 + sitemap-ka +
 * boot + i18n-data) — enough headroom for the all-currencies page — while
 * world readers gain /ka/ for every country; the main host 301-redirects
 * /ka/* to the world host (see web/public/_redirects and
 * scripts/world-redirects.mjs). countries.ts
 * applies this list in the world build's publication set and in the
 * build-independent allLangsFor() view the switcher/hreflang consume. */
export const WORLD_FULL_LANGS: readonly Lang[] = ["ka"];
export const CURRENT_HOST: Host = IS_WORLD ? "world" : "main";
export const hostOf = (l: Lang): Host => ALL_LANGS.find((x) => x.code === l)!.host;
/** Absolute URL for a path at its language's canonical host (same-host languages get their own host's URL too, so callers can use this uniformly). */
export const absLangUrl = (l: Lang, path: string) => HOST_BASE[hostOf(l)] + path;
export const dirOf = (l: Lang) => ALL_LANGS.find((x) => x.code === l)!.dir;
export const bcpOf = (l: Lang) => ALL_LANGS.find((x) => x.code === l)!.bcp;
/** Region-qualified locale for hreflang / <html lang> / JSON-LD inLanguage
 * on country pages. Plain `${l}-${cc}` is an INVALID BCP 47 tag for the
 * one hyphenated language code: zh-tw already carries a region subtag
 * (tw), so zh-tw-HK / zh-tw-TW / zh-tw-MO stack two regions and
 * Intl.getCanonicalLocales throws on them — search engines drop the
 * alternate and the document language is unparseable. Traditional
 * Chinese for a country is zh-Hant-<CC> (script + region). Two more
 * codes disagree with their own bcp tag: sr content is Latin script
 * (bcp sr-Latn; bare sr-<CC> implies the Cyrillic default) and no is
 * the macrolanguage for Bokmål content (bcp nb), so they emit
 * sr-Latn-<CC> / nb-<CC> — matching og:locale, which already derives
 * the sr and nb og locales from bcpOf. Every other code stays
 * `${l}-${cc}`. */
export const regionLocale = (l: Lang, cc: string): string =>
  l === "zh-tw" ? `zh-Hant-${cc}` : l === "sr" ? `sr-Latn-${cc}` : l === "no" ? `nb-${cc}` : `${l}-${cc}`;
