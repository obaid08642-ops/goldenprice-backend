import raw from "./costs.json";
import manual from "./costs-manual.json";
// Published fuel / electricity / Big Mac figures per country (refreshed by scripts/fetch-costs.py). Only countries with a source row appear.
export interface FuelTier { label: "quota_first" | "quota_second" | "unrestricted" | "subsidised" | "international" | "super_premium"; value?: number; range?: [number, number]; cur?: string; volume?: number; lead?: boolean; note?: string }
export interface Costs { fuel?: { cur: string; date: string; src: string; url?: string; quote?: string; floor_exception?: "administered"; petrol95?: number | null; diesel?: number | null; lpg?: number | null; kerosene?: number | null; tiers?: FuelTier[] }; electricity?: { cur: string; kwh: number; period: string; src: string; url?: string; basis?: string }; water?: { cur: string; m3: number; period: string; src: string; url?: string }; lpg_cylinder?: { cur: string; price: number; kg: number; period: string; src: string; url?: string }; gas?: { cur: string; kwh: number; period: string; src: string; url?: string }; bigmac?: { cur: string; local: number; usd: number; date: string } }
const extra = import.meta.glob("./costs-extra/*.json", { eager: true, import: "default" }) as Record<string, any>;
const m: any = { ...(manual as any) };
for (const [f, v] of Object.entries(extra)) m[f.match(/\/([A-Z]{2})\.json$/)![1]] = v; // one file per country: parallel work never conflicts
const d = raw as any;
export const costsFor = (cc: string): Costs | null => { // automated official feeds (EU, Eurostat) win; costs-manual.json holds hand-checked official figures for other countries
  // Optional-chain the automated sections: a costs.json missing a whole
  // section (truncated refresh, hand edit) must degrade to the manual rows,
  // not throw and fail every page build that asks hasCosts().
  const c: Costs = { fuel: d.fuel?.[cc] ?? m[cc]?.fuel, electricity: d.electricity?.[cc] ?? m[cc]?.electricity, water: m[cc]?.water, lpg_cylinder: m[cc]?.lpg_cylinder, gas: m[cc]?.gas, bigmac: d.bigmac?.[cc] }; return c.fuel || c.electricity || c.water || c.lpg_cylinder || c.gas || c.bigmac ? c : null; };
export const hasCosts = (cc: string) => !!costsFor(cc);
