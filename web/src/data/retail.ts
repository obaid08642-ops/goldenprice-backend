// Researched, sourced local-retail data per country (see ./retail/<CC>.json and scripts/check-retail.mjs).
export interface Rule { vatJewelryPct: number | null; vatJewelryOnMakingOnly?: boolean | null; vatBullionPct: number | null; importDutyPct: number | null; makingPct: { typical: number } | null; barPremiumPct: Record<string, number>; barBuybackDiscountPct: { typical: number } | null; usedGoldDiscountPct: { typical: number } | null }
export interface Retail { country: string; tier: number; verifiedAt: string; confidence: "low" | "medium" | "high"; defaultKarat?: number; gold: Rule; silver: Rule; notes: string; sources: { name?: string; url: string; what: string }[] }
const files = import.meta.glob("./retail/[A-Z][A-Z].json", { eager: true, import: "default" }) as Record<string, Retail>;
const byCc: Record<string, Retail> = {};
for (const [p, d] of Object.entries(files)) byCc[p.match(/retail\/(\w\w)\.json$/)![1]] = d;
export const retailFor = (cc: string): Retail | null => byCc[cc.toUpperCase()] ?? null;
export const RETAIL_COUNTRY_COUNT = Object.keys(byCc).length;
/** Every researched retail record, for the dated local-gap/bar-premium
    series download (data/local-gap.csv). Confidence travels with each
    record; consumers must not cite low-confidence rows as researched. */
export const RETAIL_ALL: Retail[] = Object.values(byCc).sort((x, y) => x.country.localeCompare(y.country));

const medianOf = (xs: number[]): number | null => {
  // A median of <5 countries is not a global basis (was: AU's lone 23%
  // used discount presented site-wide). Null until the sample is real.
  // Non-finite typicals (NaN/Infinity from a malformed retail file) must not
  // poison the median: sorting with NaN is unordered and the basis would
  // render as NaN site-wide. check-retail gates ranges at build; filter here
  // too so the estimate basis is finite or null, never NaN.
  const finite = xs.filter((x) => Number.isFinite(x));
  if (finite.length < 5) return null;
  const s = [...finite].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const usableRetail = Object.values(byCc).filter((r) => r.confidence !== "low");
/** Global estimate bases for gold, computed from the retail dataset: the
    median making charge and median used-gold discount across the researched
    (usable) countries. Used ONLY where a country has no researched figure of
    its own, and always disclosed in the footnote as a global estimate —
    never presented as local researched data. Null when no researched
    country carries the figure at all. */
export const GOLD_ESTIMATE_BASIS = {
  makingMedianPct: medianOf(usableRetail.map((r) => r.gold.makingPct?.typical).filter((x): x is number => x != null)),
  usedMedianPct: medianOf(usableRetail.map((r) => r.gold.usedGoldDiscountPct?.typical).filter((x): x is number => x != null)),
  researchedCountries: usableRetail.length,
};
