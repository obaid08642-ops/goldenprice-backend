import { bcpOf, type Lang } from "../data/languages";
// Numeral policy per language (Phase 2 slice C, audit 14 finding 4):
// Latin digits were forced globally. fa/ur/ps read native Eastern
// Arabic-Indic digits (arabext) as their market standard; ar keeps Latin
// by default (Gulf market convention) with Eastern Arabic-Indic (arab)
// available per country via fmtCountry for EG/MA/DZ/TN/LY/SD, where
// ٢١ is the everyday reading. Everything else stays Latin.
const NATIVE_NUMERALS: Record<string, string> = { fa: "arabext", ur: "arabext", ps: "arabext" };
const AR_EASTERN_COUNTRIES = new Set(["EG", "MA", "DZ", "TN", "LY", "SD"]);
export const numeralSystem = (l: Lang, country?: string): string =>
  l === "ar" && country && AR_EASTERN_COUNTRIES.has(country) ? "arab"
  : Object.hasOwn(NATIVE_NUMERALS, l) ? NATIVE_NUMERALS[l] : "latn";
const loc = (l: Lang, country?: string) => `${bcpOf(l)}-u-nu-${numeralSystem(l, country)}`;
// Adaptive precision (audit 2026-12-17, sample defects): a fixed 4 decimals
// below 1 rendered tiny-but-real rates as "0.0000" (1 IRR ≈ 0.0000238 USD),
// which reads as zero. Below 0.0001 keep ~4 significant digits instead,
// capped at 10 decimals so dust values stay readable.
// FX pairs near 1 (audit 2026-12-25): the old `v >= 1 -> 2` cut precision
// exactly at parity — USD/CHF 0.8641 kept 4 decimals while EUR/USD 1.06781
// printed "1.07" and GBP/USD "1.28", hiding the pip digits every FX quote
// is read by. [1, 10) now keeps the same 4 decimals as just below 1, so
// precision is continuous across parity. >= 10 is untouched (2 decimals:
// USD/EGP, gold per gram/ounce in local currency), as is >= 100000 (0).
export function digitsFor(v: number) {
  if (v >= 100000) return 0;
  if (v >= 10) return 2;
  if (v >= 0.0001 || v === 0) return 4;
  return Math.min(10, Math.ceil(-Math.log10(v)) + 3);
}
const nfCache = new Map<string, Intl.NumberFormat>(); // 0147: fmt/pct run per table cell on every built page; construction is the expensive part
const nf = (lang: Lang, d: number, country?: string) => {
  const k = `${lang}|${country ?? ""}|${d}`;
  let f = nfCache.get(k);
  if (!f) { f = new Intl.NumberFormat(loc(lang, country), { minimumFractionDigits: d, maximumFractionDigits: d }); nfCache.set(k, f); }
  return f;
};
// A corrupt digits argument (NaN/Infinity/negative/>100) made
// Intl.NumberFormat throw RangeError — one bad call would fail the whole
// static build. Non-finite falls back to adaptive precision; finite is
// floored and clamped to Intl's 0..20 range. Normal callers (0/1/6) are
// untouched.
const digitsOf = (v: number, digits?: number) =>
  digits == null || !Number.isFinite(digits) ? digitsFor(Math.abs(v)) : Math.min(20, Math.max(0, Math.floor(digits)));
export function fmt(lang: Lang, v: number | null | undefined, digits?: number, country?: string): string {
  if (v == null || !Number.isFinite(v)) return "—";
  const d = digitsOf(v, digits);
  // A real value below half of the last shown decimal would render as
  // (signed) zero — the same reads-as-zero defect digitsFor exists to
  // avoid, past its 10-decimal cap. Bound it honestly instead.
  if (v !== 0 && Math.abs(v) < 0.5 * 10 ** -d) return `${v > 0 ? "<" : ">-"}${nf(lang, d, country).format(10 ** -d)}`;
  return nf(lang, d, country).format(v === 0 ? 0 : v); // -0 must not render "-0.0000"
}
export function pct(lang: Lang, v: number | null | undefined, country?: string): string {
  if (v == null || !Number.isFinite(v)) return "—"; // 0139: NaN/Infinity rendered "NaN%"/"∞%" — fmt() already guarded, pct() did not
  // A change that rounds to 0.00% carries no sign: "+0.00%"/"−0.00%"
  // claims a direction the displayed figure does not have.
  const sign = Math.abs(v) < 0.005 ? "" : v > 0 ? "+" : "−";
  return `${sign}${nf(lang, 2, country).format(Math.abs(v))}%`;
}
// 0139: DisplayNames.of() THROWS RangeError on a structurally invalid code
// (it only returns undefined for well-formed-but-unknown ones), so the
// `|| code` fallback never ran for malformed input — one bad code in a
// dataset would fail the whole build (boot payload maps every country).
// Fall back to the raw code instead, which is what the fallback intended.
const dnCache = new Map<string, Intl.DisplayNames>(); // 0147: boot payload maps every country/currency through here
const displayName = (lang: Lang, type: "region" | "currency", code: string) => {
  try {
    const k = `${lang}|${type}`;
    let dn = dnCache.get(k);
    if (!dn) { dn = new Intl.DisplayNames([bcpOf(lang)], { type }); dnCache.set(k, dn); }
    return dn.of(code) || code;
  } catch { return code; }
};
export const countryName = (lang: Lang, code: string) => displayName(lang, "region", code);
// Currencies Intl.DisplayNames does not know (audit 2026-12-17): the feed
// carries non-ISO codes (Faroese króna, Crown-dependency pounds, Kiribati /
// Tuvaluan dollars at par with AUD) that rendered as the bare code in every
// language, and a few ISO codes some locales lack (CLF/XDR/ZWL in ka).
// Full names below; ka/ar localized, other languages get the English full
// name rather than a naked code. JOD in ka is overridden because CLDR's
// Georgian name says "Jordanian dollar" — it is a dinar.
const CUR_NAME_EN: Record<string, string> = {
  FOK: "Faroese króna", GGP: "Guernsey pound", IMP: "Manx pound",
  JEP: "Jersey pound", KID: "Kiribati dollar", TVD: "Tuvaluan dollar",
  CLF: "Chilean unit of account (UF)", XDR: "Special Drawing Rights",
  ZWL: "Zimbabwean dollar (2009–2024)",
};
const CUR_NAME_LOCAL: Record<string, Record<string, string>> = {
  ka: {
    FOK: "ფარერის კრონა", GGP: "გერნზის გირვანქა", IMP: "მენის გირვანქა",
    JEP: "ჯერსის გირვანქა", KID: "კირიბატის დოლარი", TVD: "ტუვალუს დოლარი",
    CLF: "ჩილეს საანგარიშო ერთეული (UF)", XDR: "სპეციალური სასესხო უფლებები",
    ZWL: "ზიმბაბვეს დოლარი (2009–2024)", JOD: "იორდანიული დინარი",
  },
  ar: {
    FOK: "كرونة فاروية", GGP: "جنيه غيرنزي", IMP: "جنيه مانكس",
    JEP: "جنيه جيرزي", KID: "دولار كيريباتي", TVD: "دولار توفالو",
    CLF: "وحدة الحساب التشيلية (UF)",
  },
};
export const currencyName = (lang: Lang, cur: string) => {
  // Own-property only: a feed code like "constructor"/"toString" must
  // fall back to the raw code, not return the inherited Object member
  // (a function) as the currency's name.
  const local = Object.hasOwn(CUR_NAME_LOCAL, lang) && Object.hasOwn(CUR_NAME_LOCAL[lang], cur)
    ? CUR_NAME_LOCAL[lang][cur] : undefined;
  if (local) return local;
  const name = displayName(lang, "currency", cur);
  return name === cur ? (Object.hasOwn(CUR_NAME_EN, cur) ? CUR_NAME_EN[cur] : name) : name;
};
// Defunct currencies the feed still carries (audit 2026-12-17): HRK was
// replaced by the euro in Croatia (2023), SLL by SLE in Sierra Leone
// (2022), ZWL by ZWG in Zimbabwe (2024), ANG by XCG in Curaçao and Sint
// Maarten (legal tender ended 2025-07-01), and BGN by the euro in
// Bulgaria (adopted 2026-01-01, sole legal tender from 2026-02-01).
// They are not dealing currencies any more, so display surfaces (rates
// table, converter, currencies index) drop them instead of quoting them
// as live — the live board listed ANG beside its replacement XCG and
// BGN beside EUR at the fixed conversion pegs. The feed data itself is
// left untouched; allCurrencies() in render.ts applies this filter.
export const DEFUNCT_CURRENCIES: ReadonlySet<string> = new Set(["HRK", "SLL", "ZWL", "ANG", "BGN"]);
