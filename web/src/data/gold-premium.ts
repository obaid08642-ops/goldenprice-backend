// Association / official / market board gold gram prices per country, with the
// local making-charge term verified per market (see ./gold-premium/<CC>.json
// and scripts/check-gold-premium.mjs). One file per country: parallel work
// never conflicts. Board prices exclude the making charge (المصنعية and its
// local equivalents) unless includesMaking says otherwise — the premium shown
// on the page is board-vs-spot, never a consumer making charge.
export interface GoldPremiumRange { min: number; max: number; unit: "per_gram" | "per_tola" | "pct"; src: string; url: string; date?: string; quote: string; note?: string }
export interface GoldPremium {
  cur: string; date: string; src: string; publisherType: "association" | "official" | "market" | "retailer";
  url: string; quote: string;
  term: string; termEn: string; termAr?: string; includesMaking: boolean;
  quotedUnit?: "tola"; // grams values are printed per tola (11.6638 g) when declared
  grams: Record<string, number>; buyGrams?: Record<string, number>;
  range?: GoldPremiumRange;
  // Why this board sits above/below spot (duty, scarcity premium, margin,
  // VAT treatment): dated, sourced, one honest line — never a live claim.
  wedge?: { why: string; whyAr?: string; date: string; src: string; url: string; quote: string };
  // Other metals on the same publisher board (e.g. IBJA silver 999 per kg).
  metals?: Record<string, { purity: string; price: number; unit: "kg" | "10g" | "gram"; quote: string; date?: string }>;
}
const files = import.meta.glob("./gold-premium/[A-Z][A-Z].json", { eager: true, import: "default" }) as Record<string, GoldPremium>;
const byCc: Record<string, GoldPremium> = {};
for (const [p, d] of Object.entries(files)) byCc[p.match(/gold-premium\/(\w\w)\.json$/)![1]] = d;
export const goldPremiumFor = (cc: string): GoldPremium | null => byCc[cc.toUpperCase()] ?? null;
export const GOLD_PREMIUM_COUNTRIES = Object.keys(byCc).sort();
/** Every observed local board record, for the dated local-gap series. */
export const GOLD_PREMIUM_ALL: Record<string, GoldPremium> = byCc;
