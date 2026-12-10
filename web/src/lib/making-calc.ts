// Pure math for the local gold gram section («سعر جرام الذهب في بلدك») and
// the making-charge (المصنعية) calculator. No DOM, no i18n: render.ts formats
// these numbers at build time and live.ts recomputes them in the browser, so
// both surfaces share one formula set (the shop-table formula that used to
// live inline in renderShopTable is estimateGram below, unchanged).
//
// Honesty rules encoded here:
//  - a board gram price is an observed figure and is never blended with the
//    factor estimate; localGramRows keeps them in separate fields;
//  - the estimate is spot gram x (1 + factor%) with the factor declared by
//    the caller in the footnote — this module never invents a factor;
//  - making-charge bounds come only from an evidenced range (gold-premium
//    `range`); without one the calculator is manual-entry only.

export interface MakingRange { min: number; max: number; unit: "per_gram" | "per_tola" | "pct" }

const pos = (v: number): number => (Number.isFinite(v) && v > 0 ? v : 0);

/** Spot-derived gram price at karat k from the pure (24K) gram price. */
export const karatGramPrice = (spot24: number, k: number): number =>
  pos(spot24) * (Math.min(24, Math.max(0, k)) / 24);

/** Estimated shop gram price: spot gram at this karat plus the declared
    factor (making charge % or 1 g bar premium %). VAT, where the caller
    applies it, follows the researched treatment: on the making charge only
    (e.g. EG 14% on المصنعية) or on metal + making (e.g. IN GST). A bar
    premium is an all-in dealer figure, so callers pass applyVat=false. */
export function estimateGram(o: {
  spotGram: number; factorPct: number;
  vatPct?: number | null; vatOnMakingOnly?: boolean; applyVat?: boolean;
}): number {
  const spot = pos(o.spotGram), f = pos(o.factorPct) / 100;
  const withFactor = spot * (1 + f);
  if (!o.applyVat || o.vatPct == null || !(o.vatPct > 0)) return withFactor;
  const v = o.vatPct / 100;
  return o.vatOnMakingOnly ? withFactor + spot * f * v : withFactor * (1 + v);
}

export interface LocalGramRow {
  k: number;
  /** observed board gram price in page currency, null where the board does
      not publish this karat (or there is no board) */
  board: number | null;
  /** spot-derived gram price at this karat */
  spot: number;
  /** factor estimate, null when no factor basis exists at all */
  estimate: number | null;
  /** used-gold buyback gram price, null without a discount basis */
  used: number | null;
}

/** One row per karat for the local gram table. Board, spot and estimate stay
    in separate columns: the board figure is dated/sourced, the estimate is
    labelled and its factor % declared in the section footnote. */
export function localGramRows(o: {
  spot24: number;
  board?: Record<string, number> | null;
  karats: number[];
  factorPct?: number | null;
  factorApplyVat?: boolean;
  vatPct?: number | null;
  vatOnMakingOnly?: boolean;
  usedDiscPct?: number | null;
}): LocalGramRow[] {
  return [...o.karats].sort((a, b) => b - a).map((k) => {
    const spot = karatGramPrice(o.spot24, k);
    const b = o.board?.[String(k)];
    return {
      k,
      board: b != null && Number.isFinite(b) && b > 0 ? b : null,
      spot,
      estimate: o.factorPct != null
        ? estimateGram({ spotGram: spot, factorPct: o.factorPct, vatPct: o.vatPct, vatOnMakingOnly: o.vatOnMakingOnly, applyVat: o.factorApplyVat })
        : null,
      used: o.usedDiscPct != null ? spot * (1 - Math.min(100, pos(o.usedDiscPct)) / 100) : null,
    };
  });
}

/** Evidenced making-charge range as per-gram bounds in page currency.
    `fx` converts the range currency into the page currency (rates ratio);
    a pct range is a share of the gram price at the selected karat, so its
    bounds move with the price. Returns null without an evidenced range —
    the calculator then shows manual entry only, never an invented slider. */
export function makingBoundsPerGram(
  range: MakingRange | null | undefined, gramPrice: number, fx = 1,
): { min: number; max: number } | null {
  if (!range || !(range.max >= range.min) || !(range.min >= 0)) return null;
  if (range.unit === "pct") {
    const g = pos(gramPrice);
    return g > 0 ? { min: (g * range.min) / 100, max: (g * range.max) / 100 } : null;
  }
  const per = range.unit === "per_tola" ? 11.6638 : 1;
  const rate = Number.isFinite(fx) && fx > 0 ? fx : 1;
  return { min: (range.min / per) * rate, max: (range.max / per) * rate };
}

/** Calculator default making charge per gram: midpoint of the evidenced
    range where one exists, else the declared factor % of the gram price,
    else 0 (manual entry, nothing prefilled as if it were local data). */
export function defaultMakingPerGram(o: {
  range?: MakingRange | null; gramPrice: number; fx?: number; factorPct?: number | null;
}): number {
  const b = makingBoundsPerGram(o.range, o.gramPrice, o.fx ?? 1);
  if (b) return (b.min + b.max) / 2;
  if (o.factorPct != null && o.factorPct > 0) return (pos(o.gramPrice) * o.factorPct) / 100;
  return 0;
}

export interface MakingBreakdown { metal: number; making: number; vat: number; total: number }

/** Making-charge calculator math. `gramPrice` is the price per gram AT the
    selected karat (board where published, else spot-derived via
    karatGramPrice — purity is applied when the price is derived, never
    twice). VAT applies only when evidenced (vatPct non-null) and toggled
    on; its base follows the researched treatment. */
export function calcMaking(o: {
  weightG: number; gramPrice: number; makingPerGram: number;
  vatPct?: number | null; vatOnMakingOnly?: boolean; vatOn?: boolean;
}): MakingBreakdown {
  const w = pos(o.weightG);
  const metal = w * pos(o.gramPrice);
  const making = w * pos(o.makingPerGram);
  const vat = o.vatOn && o.vatPct != null && o.vatPct > 0
    ? (o.vatOnMakingOnly ? making : metal + making) * (o.vatPct / 100)
    : 0;
  return { metal, making, vat, total: metal + making + vat };
}
