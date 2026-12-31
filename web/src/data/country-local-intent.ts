// Country-local keyword intent (Phase 8 slice C). Two source-tagged layers,
// never blended silently:
//  1. corpus:google-autocomplete — real harvested phrases mined from the
//     keyword corpus (local-intent-corpus.json, scripts/mine-local-intent.mjs).
//     The generic harvest seeds left coin vocabulary thin (جنيه ذهب/ليرة/مثقال/
//     لويز ≈ 0 hits), so layer 2 carries the local forms people actually use.
//  2. structured:local-vocab — composed ONLY from verified local market
//     vocabulary (ar-local-terms.ts packs + standard bar weights + major
//     cities), same provenance discipline as keyword layer B. Synonym pattern
//     per owner: local term + parenthetical plain synonym, كسر (المستعمل).
// Phrases surface in the Popular Searches block (own-page anchors), capped
// inside the existing 12 — no stuffing, no new URLs.
import corpus from "./local-intent-corpus.json";
import { arLocalTerms } from "./ar-local-terms";

export type LocalIntentSource = "corpus:google-autocomplete" | "structured:local-vocab";
export interface LocalIntentPhrase { text: string; source: LocalIntentSource }

const CITIES: Record<string, string[]> = {
  EG: ["القاهرة", "الإسكندرية", "الجيزة"], SA: ["الرياض", "جدة", "الدمام"],
  AE: ["دبي", "أبوظبي", "الشارقة"], KW: ["مدينة الكويت", "حولي"],
  QA: ["الدوحة"], BH: ["المنامة"], OM: ["مسقط"],
  MA: ["الدار البيضاء", "الرباط", "مراكش"], IQ: ["بغداد", "أربيل", "البصرة"],
  JO: ["عمّان", "إربد"], LB: ["بيروت"], SY: ["دمشق", "حلب"],
  DZ: ["الجزائر العاصمة", "وهران", "قسنطينة"], TN: ["تونس", "صفاقس"],
  LY: ["طرابلس", "بنغازي"], YE: ["صنعاء", "عدن"], PS: ["رام الله", "غزة"],
  SD: ["الخرطوم", "أم درمان"],
};
const BAR_WEIGHTS = ["1 جرام", "5 جرام", "10 جرام", "20 جرام", "50 جرام", "100 جرام", "كيلو"];
const COIN: Record<string, string[]> = {
  EG: ["الجنيه الذهب", "نصف الجنيه الذهب", "ربع الجنيه الذهب"],
  YE: ["الجنيه الذهب"], SD: ["الجنيه الذهب"],
  JO: ["الليرة الذهب", "نصف الليرة الذهب"], LB: ["الليرة الذهب"],
  SY: ["الليرة الذهب"], PS: ["الليرة الذهب"],
  IQ: ["مثقال الذهب", "نصف مثقال الذهب"],
  MA: ["اللويز", "نصف اللويز"], DZ: ["اللويز"],
};

function structured(cc: string, slug: string): string[] {
  const t = arLocalTerms(cc);
  if (!t) return [];
  const cities = CITIES[cc] ?? [];
  if (slug === "gold") {
    const out = [
      `سعر جرام الذهب عيار ${t.karatMain} اليوم`,
      "سعر جرام الذهب عيار 24 اليوم",
      "سعر أونصة الذهب اليوم",
      ...(COIN[cc] ?? []).map((c) => `سعر ${c} اليوم`),
      ...BAR_WEIGHTS.map((w) => `سعر سبيكة ذهب ${w}`),
      "سعر الذهب الكسر (المستعمل) اليوم",
      `مصنعية الذهب عيار ${t.karatMain}`,
      ...cities.map((c) => `سعر الذهب اليوم في ${c}`),
    ];
    return [...new Set(out)];
  }
  if (slug === "silver")
    return ["سعر جرام الفضة اليوم", "سعر أونصة الفضة اليوم", "سعر سبيكة فضة كيلو",
      "سعر الفضة الكسر (المستعمل) اليوم", ...cities.map((c) => `سعر الفضة اليوم في ${c}`)];
  if (slug === "gasoline" || slug === "diesel" || slug === "heating-oil")
    return t.fuel.split(/ و(?=[^\s])|،/).map((f) => `سعر ${f.trim()} اليوم`).filter((s) => s.length > 12);
  return [];
}

const corpusPhrases = (corpus as { phrases: Record<string, Record<string, string[]>> }).phrases;

/** Local-intent phrases for an ar asset page: corpus first, structured after. */
export function localIntentFor(cc: string, slug: string, limit = 6): LocalIntentPhrase[] {
  const seen = new Set<string>();
  const out: LocalIntentPhrase[] = [];
  const push = (text: string, source: LocalIntentSource) => {
    const k = text.trim().toLowerCase();
    if (text.trim() && !seen.has(k) && out.length < limit) { seen.add(k); out.push({ text: text.trim(), source }); }
  };
  for (const p of corpusPhrases[cc]?.[slug] ?? []) push(p, "corpus:google-autocomplete");
  for (const p of structured(cc, slug)) push(p, "structured:local-vocab");
  return out;
}

/** Coverage counts for tests/reporting: countries × assets × phrases by source. */
export function localIntentCoverage(): { countries: number; structuredCountries: number; corpusPhrases: number; structuredPhrases: number } {
  let structuredPhrases = 0;
  const ccs = Object.keys(CITIES);
  for (const cc of ccs) for (const slug of ["gold", "silver", "gasoline", "diesel"]) structuredPhrases += structured(cc, slug).length;
  return {
    countries: Object.keys(corpusPhrases).length,
    structuredCountries: ccs.length,
    corpusPhrases: (corpus as { _phrases: number })._phrases,
    structuredPhrases,
  };
}
