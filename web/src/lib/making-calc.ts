// Pure math for the local gold gram section («سعر جرام الذهب في بلدك») and
// the making-charge (المصنعية) calculator. No DOM, no i18n: render.ts formats
// these numbers at build time and live.ts recomputes them in the browser, so
// both surfaces share one formula set (the shop-table formula that used to
// live inline in renderShopTable is estimateGram below, unchanged).
//
// Honesty rules encoded here:
//  - a board gram price is an observed figure and is never blended with the
//    factor estimate; localGramRows keeps them in separate fields, and a
//    karat the board does not publish gets a separate purity-scaled
//    boardEst (boardKaratEstimate), labelled as an estimate by the caller;
//  - a bar sell-back price without a researched buyback discount is the
//    melt value, flagged sellIsMelt so it is labelled as the global price,
//    never left blank and never passed off as a dealer quote;
//  - the estimate is spot gram x (1 + factor%) with the factor declared by
//    the caller in the footnote — this module never invents a factor;
//  - making-charge bounds come only from an evidenced range (gold-premium
//    `range`); without one the calculator is manual-entry only.

export interface MakingRange { min: number; max: number; unit: "per_gram" | "per_tola" | "pct" }

const pos = (v: number): number => (Number.isFinite(v) && v > 0 ? v : 0);
// 121: finite-but-absurd inputs (a huge typed weight, a corrupt
// factor/fx/board figure) overflowed products to Infinity, which
// rendered as a price/total. A non-finite result is unavailable:
// null where the API has null, else this module's pos()->0.
const fin = (v: number): number => (Number.isFinite(v) ? v : 0);
const finOrNull = (v: number): number | null => (Number.isFinite(v) ? v : null);
// 0435: a bar premium / factor % is SIGNED data, not a price: check-retail
// deliberately allows barPremiumPct down to -2 (a large bar can trade below
// melt; only a sub-gram bar below 0 is implausible), and renderBars prints
// that premium in its own column while gramFactor declares a negative 1 g
// premium in the footnote. pos() clamped both to 0, so the buy/estimate
// price silently equalled melt/spot while the page declared -1% — the
// displayed figure and the computed figure disagreed. Keep the sign,
// bounded above -100 so a corrupt factor can never yield a zero/negative
// price; non-finite still falls back to 0 (no factor).
const signedPct = (v: number): number => (Number.isFinite(v) ? Math.max(-99, v) : 0);

/** Spot-derived gram price at karat k from the pure (24K) gram price. */
export const karatGramPrice = (spot24: number, k: number): number =>
  pos(spot24) * (Math.min(24, Math.max(0, pos(k))) / 24);

/** Estimated shop gram price: spot gram at this karat plus the declared
    factor (making charge % or 1 g bar premium %). VAT, where the caller
    applies it, follows the researched treatment: on the making charge only
    (e.g. EG 14% on المصنعية) or on metal + making (e.g. IN GST). A bar
    premium is an all-in dealer figure, so callers pass applyVat=false. */
export function estimateGram(o: {
  spotGram: number; factorPct: number;
  vatPct?: number | null; vatOnMakingOnly?: boolean; applyVat?: boolean;
}): number {
  const spot = pos(o.spotGram), f = signedPct(o.factorPct) / 100;
  const withFactor = spot * (1 + f);
  if (!o.applyVat || o.vatPct == null || !(o.vatPct > 0) || !Number.isFinite(o.vatPct)) return fin(withFactor);
  const v = o.vatPct / 100;
  return fin(o.vatOnMakingOnly ? withFactor + spot * f * v : withFactor * (1 + v));
}

/** Bar buy/sell pair from the melt value (pure metal content at the global
    price). Buy-from-dealer is always melt plus the researched premium %.
    Sell-to-dealer is melt minus the researched buyback discount % where
    one exists; where none exists it is the melt value itself, flagged via
    sellIsMelt so the caller labels it as the global/melt price — never a
    blank cell, and never presented as a researched dealer quote (a dealer
    may pay less). */
export function barBuySell(o: {
  melt: number; premiumPct: number; buybackDiscountPct?: number | null;
}): { buy: number; sell: number; sellIsMelt: boolean } {
  const melt = pos(o.melt);
  const bb = o.buybackDiscountPct;
  return {
    buy: fin(melt * (1 + signedPct(o.premiumPct) / 100)),
    sell: bb != null ? fin(melt * (1 - Math.min(100, pos(bb)) / 100)) : melt,
    sellIsMelt: bb == null,
  };
}

/** Local-market gram estimate for a karat the board does not publish,
    derived by purity scaling from the board's own anchor karat (24K where
    published, else the highest published karat): anchor price x k/anchorK.
    This preserves the board's local basis (its wedge vs spot, and whether
    it includes the making charge) instead of substituting the spot price,
    but it is an estimate, not an observed board price — callers mark it
    (†) and declare the anchor in the footnote. Null without a usable
    anchor. */
export function boardKaratEstimate(
  board: Record<string, number> | null | undefined, k: number,
): { value: number; anchorK: number } | null {
  if (!board || !(k > 0) || !Number.isFinite(k)) return null;
  const anchors = Object.entries(board)
    .map(([ak, v]) => ({ ak: Number(ak), v }))
    .filter(({ ak, v }) => ak > 0 && ak <= 24 && Number.isFinite(v) && v > 0)
    .sort((a, b) => b.ak - a.ak);
  const anchor = anchors.find(({ ak }) => ak === 24) ?? anchors[0];
  if (!anchor || anchor.ak === k) return null;
  const value = finOrNull(anchor.v * (k / anchor.ak));
  return value == null ? null : { value, anchorK: anchor.ak };
}

export interface LocalGramRow {
  k: number;
  /** observed board gram price in page currency, null where the board does
      not publish this karat (or there is no board) */
  board: number | null;
  /** purity-scaled local-market estimate (boardKaratEstimate), filled only
      where `board` is null but an anchor karat exists; labelled estimate,
      never blended into `board` */
  boardEst: number | null;
  /** anchor karat boardEst was scaled from, null where boardEst is null */
  boardEstAnchor: number | null;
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
    const board = b != null && Number.isFinite(b) && b > 0 ? b : null;
    const derived = board == null ? boardKaratEstimate(o.board, k) : null;
    return {
      k,
      board,
      boardEst: derived?.value ?? null,
      boardEstAnchor: derived?.anchorK ?? null,
      spot,
      estimate: o.factorPct != null
        ? finOrNull(estimateGram({ spotGram: spot, factorPct: o.factorPct, vatPct: o.vatPct, vatOnMakingOnly: o.vatOnMakingOnly, applyVat: o.factorApplyVat }) || (spot > 0 && signedPct(o.factorPct) > -100 ? NaN : 0))
        : null,
      used: o.usedDiscPct != null ? finOrNull(spot * (1 - Math.min(100, pos(o.usedDiscPct)) / 100)) : null,
    };
  });
}

/** Evidenced making-charge range as per-gram bounds in page currency.
    `fx` converts the range currency into the page currency (rates ratio);
    a pct range is a share of the gram price at the selected karat, so its
    bounds move with the price. Returns null without an evidenced range —
    the calculator then shows manual entry only, never an invented slider.
    0900: a missing/corrupt fx for a currency-denominated range also
    returns null (manual entry, factor-% default where declared) — it
    used to default to invented parity 1, printing the range currency's
    own numbers as page currency; a pct range needs no fx and is exempt. */
export function makingBoundsPerGram(
  range: MakingRange | null | undefined, gramPrice: number, fx?: number,
): { min: number; max: number } | null {
  if (!range || !Number.isFinite(range.min) || !Number.isFinite(range.max) || !(range.max >= range.min) || !(range.min >= 0)) return null;
  if (range.unit === "pct") {
    const g = pos(gramPrice);
    if (!(g > 0)) return null;
    const mn = finOrNull((g * range.min) / 100), mx = finOrNull((g * range.max) / 100);
    return mn == null || mx == null ? null : { min: mn, max: mx };
  }
  if (typeof fx !== "number" || !Number.isFinite(fx) || !(fx > 0)) return null;
  const per = range.unit === "per_tola" ? 11.6638 : 1;
  const mn = finOrNull((range.min / per) * fx), mx = finOrNull((range.max / per) * fx);
  return mn == null || mx == null ? null : { min: mn, max: mx };
}

/** Calculator default making charge per gram: midpoint of the evidenced
    range where one exists, else the declared factor % of the gram price,
    else 0 (manual entry, nothing prefilled as if it were local data). */
export function defaultMakingPerGram(o: {
  range?: MakingRange | null; gramPrice: number; fx?: number; factorPct?: number | null;
}): number {
  const b = makingBoundsPerGram(o.range, o.gramPrice, o.fx); // 0900: no ?? 1 parity
  if (b) return fin(b.min + (b.max - b.min) / 2); // midpoint without overflow
  if (o.factorPct != null && o.factorPct > 0) return fin((pos(o.gramPrice) * pos(o.factorPct)) / 100);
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
  const metal = fin(w * pos(o.gramPrice));
  const making = fin(w * pos(o.makingPerGram));
  const vat = o.vatOn && o.vatPct != null && o.vatPct > 0 && Number.isFinite(o.vatPct)
    ? fin((o.vatOnMakingOnly ? making : metal + making) * (o.vatPct / 100))
    : 0;
  return { metal, making, vat, total: fin(metal + making + vat) };
}
