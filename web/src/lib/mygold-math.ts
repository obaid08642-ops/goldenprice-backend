// My Gold — pure valuation maths for the local-first holdings tracker.
// No DOM, no fetch, no storage: this module is unit-tested headlessly and is
// the single source of truth used by web/src/scripts/mygold.ts.
// Prices are USD per troy ounce (the /api/overview convention); FX rates are
// units of currency per 1 USD (the /api/rates convention). Nothing here ever
// invents a number: a missing price or rate yields null, and the UI shows
// "unavailable" for that holding instead of a placeholder figure.

export const TROY_OZ_G = 31.1034768; // exact troy ounce in grams (brief spec; the site display constant 31.1035 differs by <0.0001%)

export type MetalSym = "GOLD" | "SILVER" | "PLATINUM" | "PALLADIUM";
export const METALS: MetalSym[] = ["GOLD", "SILVER", "PLATINUM", "PALLADIUM"];

export interface Holding {
  id: string;
  sym: MetalSym;
  qty: number; // as entered, in `unit`
  unit: "g" | "oz";
  purity: number; // 0..1 fine-metal fraction (24K gold = 1, 21K = 0.875, a .999 coin = 0.999)
  buyPrice?: number | null; // TOTAL amount paid for this holding, in buyCur
  buyCur?: string | null;
  buyDate?: string | null; // YYYY-MM-DD
  label?: string;
}

export interface Priced {
  pureGrams: number;
  value: number | null; // in display currency
  cost: number | null; // purchase cost converted to display currency
  gain: number | null;
  gainPct: number | null;
}

export interface Summary {
  rows: Priced[]; // aligned with the input holdings order
  totalValue: number | null; // sum of priced holdings; null when nothing is priced
  pricedCount: number;
  totalCost: number | null; // over holdings that have BOTH a cost and a live value
  costedValue: number | null; // live value of those same costed holdings
  gain: number | null;
  gainPct: number | null;
  partial: boolean; // true when at least one holding could not be priced
  goldValue: number | null;
  silverValue: number | null;
  ratio: number | null; // goldValue / silverValue when both are priced and silver > 0
}

export const karatToPurity = (k: number): number => k / 24;
export const STANDARD_KARATS = [24, 21, 18, 14];
/** Nearest standard karat for a purity, or null when it is not a standard karat (e.g. a .999 coin). */
export function purityToKarat(p: number): number | null {
  for (const k of STANDARD_KARATS) if (Math.abs(p - k / 24) < 0.004) return k;
  return null;
}

export function pureGrams(h: Holding): number {
  const grams = h.unit === "oz" ? h.qty * TROY_OZ_G : h.qty;
  return grams * h.purity;
}

const rateOf = (rates: Record<string, number>, cur: string): number | null => {
  const r = rates[cur];
  return typeof r === "number" && Number.isFinite(r) && r > 0 ? r : null;
};

export function priceHolding(
  h: Holding,
  pricesUsdOz: Partial<Record<MetalSym, number | null>>,
  rates: Record<string, number>,
  displayCur: string,
): Priced {
  const pg = pureGrams(h);
  const spot = pricesUsdOz[h.sym];
  const fx = rateOf(rates, displayCur);
  let value: number | null = null;
  if (typeof spot === "number" && Number.isFinite(spot) && spot > 0 && fx != null) {
    const v = (pg / TROY_OZ_G) * spot * fx;
    // A finite-but-absurd quantity overflows to Infinity; that is not a
    // price — report unavailable instead of rendering ∞ downstream.
    value = Number.isFinite(v) ? v : null;
  }
  let cost: number | null = null;
  if (h.buyPrice != null && Number.isFinite(h.buyPrice) && h.buyPrice >= 0 && h.buyCur) {
    if (h.buyCur === displayCur) {
      cost = h.buyPrice;
    } else {
      const from = rateOf(rates, h.buyCur);
      if (from != null && fx != null) {
        const c = (h.buyPrice / from) * fx;
        cost = Number.isFinite(c) ? c : null;
      }
    }
  }
  const gain = value != null && cost != null ? value - cost : null;
  const gainPct = gain != null && cost != null && cost > 0 ? (gain / cost) * 100 : null;
  return { pureGrams: pg, value, cost, gain, gainPct };
}

export function summarize(
  holdings: Holding[],
  pricesUsdOz: Partial<Record<MetalSym, number | null>>,
  rates: Record<string, number>,
  displayCur: string,
): Summary {
  const rows = holdings.map((h) => priceHolding(h, pricesUsdOz, rates, displayCur));
  let totalValue: number | null = null;
  let pricedCount = 0;
  let totalCost: number | null = null;
  let costedValue: number | null = null;
  let goldValue: number | null = null;
  let silverValue: number | null = null;
  rows.forEach((r, i) => {
    if (r.value != null) {
      totalValue = (totalValue ?? 0) + r.value;
      pricedCount++;
      if (holdings[i].sym === "GOLD") goldValue = (goldValue ?? 0) + r.value;
      if (holdings[i].sym === "SILVER") silverValue = (silverValue ?? 0) + r.value;
      if (r.cost != null) {
        totalCost = (totalCost ?? 0) + r.cost;
        costedValue = (costedValue ?? 0) + r.value;
      }
    }
  });
  // Individually finite rows can still sum to Infinity; a non-finite
  // aggregate is unavailable, never a displayed figure.
  const fin = (v: number | null): number | null => (v != null && Number.isFinite(v) ? v : null);
  totalValue = fin(totalValue); totalCost = fin(totalCost); costedValue = fin(costedValue);
  goldValue = fin(goldValue); silverValue = fin(silverValue);
  const gain = fin(totalCost != null && costedValue != null ? costedValue - totalCost : null);
  const gainPct = fin(gain != null && totalCost != null && totalCost > 0 ? (gain / totalCost) * 100 : null);
  const ratio = fin(goldValue != null && silverValue != null && silverValue > 0 ? goldValue / silverValue : null);
  return {
    rows,
    totalValue,
    pricedCount,
    totalCost,
    costedValue,
    gain,
    gainPct,
    partial: holdings.length > 0 && pricedCount < holdings.length,
    goldValue,
    silverValue,
    ratio,
  };
}

/** Calendar-valid YYYY-MM-DD (round-trip UTC): shape alone let 2026-99-99 and 2026-02-30 through. */
const validDay = (s: string): boolean => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return false;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3];
};

/** 0351: a holding id is rendered into data-id attributes via innerHTML
 *  (mygold.ts) and keys edit/delete. It was the one untrusted field
 *  sanitizeHolding passed through verbatim — any non-empty string, any
 *  length — while label is escaped at render, buyDate calendar-checked
 *  and buyCur regex-checked. A shared import file with id
 *  `"><img src=x onerror=...>` therefore broke out of the attribute and
 *  executed in the site origin on import, then persisted in
 *  localStorage. Only the shape this app itself generates
 *  (Math.random base36, plus -/_ headroom) survives; anything else is
 *  regenerated, never rendered. */
const validId = (s: unknown): s is string =>
  typeof s === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(s);
const newId = (): string => Math.random().toString(36).slice(2, 10);

/** Validate + normalise one untrusted record (import file / stored JSON). Returns null when unusable. */
export function sanitizeHolding(x: unknown): Holding | null {
  if (!x || typeof x !== "object") return null;
  const o = x as Record<string, unknown>;
  if (!METALS.includes(o.sym as MetalSym)) return null;
  const qty = Number(o.qty);
  if (!Number.isFinite(qty) || qty <= 0) return null;
  const purity = Number(o.purity);
  if (!Number.isFinite(purity) || purity <= 0 || purity > 1) return null;
  const bp = o.buyPrice == null ? null : Number(o.buyPrice);
  return {
    id: validId(o.id) ? o.id : newId(),
    sym: o.sym as MetalSym,
    qty,
    unit: o.unit === "oz" ? "oz" : "g",
    purity,
    buyPrice: bp != null && Number.isFinite(bp) && bp >= 0 ? bp : null,
    buyCur: typeof o.buyCur === "string" && /^[A-Z]{3}$/.test(o.buyCur) ? o.buyCur : null,
    buyDate: typeof o.buyDate === "string" && validDay(o.buyDate) ? o.buyDate : null,
    label: typeof o.label === "string" ? o.label.slice(0, 80) : "",
  };
}

export function sanitizeHoldings(x: unknown): Holding[] {
  if (!Array.isArray(x)) return [];
  // 0305: stop at the 500 cap instead of sanitizing the whole
  // untrusted array first (map+filter+slice walked every record of a
  // huge import/stored payload even though only 500 can survive).
  // Same result: the first 500 valid records, in order.
  const out: Holding[] = [];
  const seen = new Set<string>();
  for (const item of x) {
    const h = sanitizeHolding(item);
    if (h != null) {
      // 0351: duplicate ids in an import made edit/delete act on every
      // row sharing the id (delete filtered all of them, edit rewrote
      // all of them). First occurrence keeps its id; later duplicates
      // are regenerated so each row stays individually addressable.
      while (seen.has(h.id)) h.id = newId();
      seen.add(h.id);
      out.push(h);
      if (out.length >= 500) break;
    }
  }
  return out;
}
