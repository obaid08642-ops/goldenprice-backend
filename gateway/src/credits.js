// Credit ladder mirror of root plans.js (CREDIT_COSTS / creditCostFor).
// The backend syncs the same table in every key record; this copy is the
// fallback so a record synced by an older backend still debits credits,
// never 1-per-request. Grandfathered keys keep legacy 1-per-request.
export const CREDIT_COSTS = { single: 1, rates: 2, symbols: 5, chart: 10, local: 10, overview: 25 };

export function creditCostFor(pathname, body) {
  const p = String(pathname || "").toLowerCase().replace(/\/+$/, "") || "/";
  if (p === "/mcp") {
    const name = body?.method === "tools/call" ? body?.params?.name : null;
    if (name === "get_prices") return CREDIT_COSTS.overview;
    if (name === "get_history") return CREDIT_COSTS.chart;
    if (name === "get_rates" || name === "convert_currency") return CREDIT_COSTS.rates;
    if (name === "list_symbols") return CREDIT_COSTS.symbols;
    if (name === "compare_assets") {
      const syms = body?.params?.arguments?.symbols;
      return Array.isArray(syms) ? Math.max(1, new Set(syms.map((x) => String(x).toUpperCase())).size) : 1;
    }
    return CREDIT_COSTS.single;
  }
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
export function costForRecord(rec, pathname, body) {
  if (rec?.grandfathered) return 1;
  const mirror = creditCostFor(pathname, body);
  const table = rec?.costs;
  if (!table || typeof table !== "object") return mirror;
  const route = pathname === "/mcp" ? (mirror >= CREDIT_COSTS.overview ? "overview" : mirror >= CREDIT_COSTS.chart ? "chart" : mirror >= CREDIT_COSTS.symbols ? "symbols" : mirror >= CREDIT_COSTS.rates ? "rates" : "single")
    : pathname === "/v1/overview" ? "overview"
    : pathname.startsWith("/v1/chart/") ? "chart"
    : pathname === "/v1/rates" || pathname === "/v1/currencies" ? "rates"
    : pathname === "/v1/symbols" ? "symbols"
    : /^\/v1\/local\/[^/]+/.test(pathname) ? "local"
    : pathname === "/v1/local" ? "rates" : "single";
  const v = Object.hasOwn(table, route) ? table[route] : undefined;
  return typeof v === "number" && Number.isFinite(v) && v >= mirror ? v : mirror;
}
