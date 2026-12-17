// Agmarknet national mandi aggregate (pilot, register item 67): daily
// wholesale modal prices from APMC mandis, aggregated nationally for 12
// commodities — median + interquartile range across reporting markets,
// never per-market pages (apex dist file cap). Data: data.gov.in OGD
// resource generated through the AGMARKNET portal, GODL-India licence
// (attribution rendered with the table; see scripts/fetch-mandi.mjs and
// scripts/check-mandi.mjs). Snapshot is empty (awaiting_api_key) until the
// owner registers a free data.gov.in API key; the section then renders
// nothing. Freshness is enforced twice: the checker fails the build after
// 10 days, and mandiFor() hides the section after 7 days so a stale daily
// price never renders as current between builds.
import snapshot from "./mandi/IN.json";
import registry from "./mandi/registry.json";

export interface MandiRow {
  id: string;
  medianInrPerQuintal: number;
  p25InrPerQuintal: number;
  p75InrPerQuintal: number;
  p10InrPerQuintal: number;
  p90InrPerQuintal: number;
  markets: number;
  states: number;
  reports: number;
  latestDate: string;
}
export interface MandiSnapshot {
  status: string;
  date: string | null;
  rows: MandiRow[];
  method?: string;
  attribution?: { provider: string; dataset: string; datasetUrl: string; licence: string; licenceUrl: string };
}
export const MANDI_REGISTRY = registry;
export const MANDI_MAX_RENDER_AGE_DAYS = 7;

export function mandiFor(cc: string, now: Date = new Date()): MandiSnapshot | null {
  if (cc.toUpperCase() !== "IN") return null;
  const x = snapshot as MandiSnapshot;
  if (x.status !== "ok" || !x.date || !x.rows?.length) return null;
  const ageDays = (now.getTime() - new Date(x.date).getTime()) / 864e5;
  // A calendar-invalid date ("2026-99-99", garbage) makes ageDays NaN and every age
  // comparison false, so the snapshot would render as fresh forever between
  // builds. check-mandi gates the build; this closes the runtime side.
  if (!Number.isFinite(ageDays) || ageDays > MANDI_MAX_RENDER_AGE_DAYS || ageDays < -1) return null;
  return x;
}
export const mandiLabel = (id: string, lang: string): string => {
  const c = registry.commodities.find((k) => k.id === id);
  if (!c) return id;
  return lang === "ar" ? c.labelAr : lang === "hi" ? c.labelHi : c.labelEn;
};
