// Credit ladder mirror of root plans.js (CREDIT_COSTS / creditCostFor).
// The backend syncs the same table in every key record; this copy is the
// fallback so a record synced by an older backend still debits credits,
// never 1-per-request. Grandfathered keys keep legacy 1-per-request.
export const CREDIT_COSTS = { single: 1, rates: 2, symbols: 5, chart: 10, local: 10, overview: 25 };

export function creditCostFor(pathname) {
  const p = String(pathname || "").toLowerCase().replace(/\/+$/, "") || "/";
  if (p === "/v1/overview") return CREDIT_COSTS.overview;
  if (p.startsWith("/v1/chart/")) return CREDIT_COSTS.chart;
  if (p === "/v1/rates" || p === "/v1/currencies") return CREDIT_COSTS.rates;
  if (p === "/v1/symbols") return CREDIT_COSTS.symbols;
  if (/^\/v1\/local\/[^/]+/.test(p)) return CREDIT_COSTS.local;
  if (p === "/v1/local") return CREDIT_COSTS.rates;
  return CREDIT_COSTS.single;
}

/** Cost for a synced record: grandfathered = 1; else synced costs table
 *  (validated, own-property) or the mirror above. A malformed synced
 *  cost never lowers the price below the mirror. */
export function costForRecord(rec, pathname) {
  if (rec?.grandfathered) return 1;
  const mirror = creditCostFor(pathname);
  const table = rec?.costs;
  if (!table || typeof table !== "object") return mirror;
  const route = pathname === "/v1/overview" ? "overview"
    : pathname.startsWith("/v1/chart/") ? "chart"
    : pathname === "/v1/rates" || pathname === "/v1/currencies" ? "rates"
    : pathname === "/v1/symbols" ? "symbols"
    : /^\/v1\/local\/[^/]+/.test(pathname) ? "local"
    : pathname === "/v1/local" ? "rates" : "single";
  const v = Object.hasOwn(table, route) ? table[route] : undefined;
  return typeof v === "number" && Number.isFinite(v) && v >= mirror ? v : mirror;
}
