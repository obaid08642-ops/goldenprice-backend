// The asset list comes from the backend catalog (single source of truth, ../../../catalog.js).
import { CATALOG, defaultUnitFor as catalogDefaultUnitFor } from "../../../catalog.js";
export type Kind = "precious" | "industrial" | "energy" | "agri" | "crypto" | "stock" | "index" | "forex";
export interface Unit { key: string; f: number } // price per unit = canonical USD price x f
export interface Asset { slug: string; sym: string; kind: Kind; code: string; name: string; units: Unit[]; karats?: number[]; purities?: number[]; tail: boolean; nativeCur?: string; pricing: "market" | "benchmark" | "administered"; benchmarkOrigin?: string }
export const ASSETS: Asset[] = (CATALOG as any[]).map((c) => ({ slug: c.slug, sym: c.sym, kind: c.kind, code: c.code, name: c.name, units: c.units, karats: c.karats, purities: c.purities, tail: !!c.tail, nativeCur: c.nativeCur, pricing: c.pricing, benchmarkOrigin: c.benchmarkOrigin }));
export const CORE = ASSETS.filter((a) => !a.tail);
export const TAIL = ASSETS.filter((a) => a.tail);
export const assetBySlug = (s: string) => ASSETS.find((a) => a.slug === s)!;
/** Gold by slug, never by position: the home/gold routes, the karat
    calculators and the render hero all mean GOLD specifically, and
    ASSETS[0] only happens to be gold while catalog.js keeps it first —
    a catalog reorder would silently retarget those pages (and crash the
    karat selects on a karat-less asset). */
export const GOLD: Asset = assetBySlug("gold");
export const KINDS: Kind[] = ["precious", "industrial", "energy", "agri", "crypto", "stock", "index", "forex"];
export const CONSTRUCTION = ["iron-ore", "steel", "steel-hrc", "lumber", "aluminum", "copper"];
export const TROY_OZ_G = 31.1035;
/** unit keys offered for `a` in a country: the catalog set with the tola /
    g10 extras gated by the country's flags (catalog.js TOLA_COUNTRIES /
    G10_COUNTRIES are the same sets). Accepts the Country or, for legacy
    call sites, a bare tola boolean. */
export const unitsFor = (a: Asset, country?: { tola?: boolean; g10?: boolean; igallon?: boolean } | boolean) => {
  const flags = typeof country === "boolean" ? { tola: country } : country ?? {};
  return a.units.filter((u) => (u.key !== "tola" || flags.tola) && (u.key !== "g10" || flags.g10) && (u.key !== "igallon" || flags.igallon)).map((u) => u.key);
};
/** the unit a page for `a` in country `cc` opens on (catalog.js is the
    single source of truth — the share card resolves the same default). */
export const defaultUnitFor = (cc: string, a: Asset): string => catalogDefaultUnitFor(cc, a as any);
// 0945: a missing unit key defaulted to factor 1, so the canonical
// (per-ounce/barrel/…) price printed under the requested unit's label
// (callers pass hard-coded keys — gram/ounce alt chip, metal-board
// kilo/g10/gram — without checking a.units; only renderWeights
// guards presence). No factor, no figure: NaN, which fmt() dashes —
// the rateOf/renderCurrencies missing-rate pattern.
export const perUnit = (a: Asset, usd: number, unit: string) => usd * (a.units.find((u) => u.key === unit)?.f ?? NaN);
/** true when the quote is converted into the visitor's currency (indices are points, currency pairs are rates) */
export const hasFx = (a: Asset) => a.kind !== "index" && a.kind !== "forex";
