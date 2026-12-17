import { bcpOf, type Lang } from "../data/languages";
const loc = (l: Lang) => `${bcpOf(l)}-u-nu-latn`; // keep Latin digits in every language (common on price sites)
export function digitsFor(v: number) { return v >= 100000 ? 0 : v >= 1 ? 2 : 4; }
const nfCache = new Map<string, Intl.NumberFormat>(); // 0147: fmt/pct run per table cell on every built page; construction is the expensive part
const nf = (lang: Lang, d: number) => {
  const k = `${lang}|${d}`;
  let f = nfCache.get(k);
  if (!f) { f = new Intl.NumberFormat(loc(lang), { minimumFractionDigits: d, maximumFractionDigits: d }); nfCache.set(k, f); }
  return f;
};
export function fmt(lang: Lang, v: number | null | undefined, digits?: number): string {
  if (v == null || !Number.isFinite(v)) return "—";
  const d = digits ?? digitsFor(Math.abs(v));
  return nf(lang, d).format(v);
}
export function pct(lang: Lang, v: number | null | undefined): string {
  if (v == null || !Number.isFinite(v)) return "—"; // 0139: NaN/Infinity rendered "NaN%"/"∞%" — fmt() already guarded, pct() did not
  return `${v > 0 ? "+" : v < 0 ? "−" : ""}${nf(lang, 2).format(Math.abs(v))}%`;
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
export const currencyName = (lang: Lang, cur: string) => displayName(lang, "currency", cur);
