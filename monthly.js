// Monthly commodity prices (World Bank Pink Sheet) -> history + latest value. data/pinksheet.json is refreshed monthly by .github/workflows/pinksheet.yml.
import { CATALOG } from "./catalog.js";
import { fetchTextCached } from "./egress-fetch.js";
const URL_ = process.env.PINKSHEET_URL || "https://raw.githubusercontent.com/obaid08642-ops/goldenprice-backend/main/data/pinksheet.json";
// Single-flight: server.js can trigger this from the boot timeout, the
// 6-day interval, and the history-heal path with no coordination, and a
// run (30s fetch timeout + a bulkDaily write per monthly series) easily
// outlives the gap between two triggers. Concurrent callers share the
// one in-flight run — including its result object or its rejection —
// instead of refetching the file and rewriting the same rows/cache.
// The slot clears when the run settles, success or failure, so the next
// trigger (or a retry after a failure) starts a fresh run. While a run
// is in flight, later callers' arguments are ignored; server.js always
// passes the same { bulkDaily, cache, saveCache }.
let inFlight = null;
export function loadMonthly(args) {
  if (inFlight) return inFlight;
  const run = (async () => {
    const { bulkDaily, cache, saveCache, fetchText = fetchTextCached, catalog = CATALOG } = args;
    const j = JSON.parse(await fetchText(URL_, { signal: AbortSignal.timeout(30000) }, 0)), out = {};
    for (const c of catalog) {
      if (!c.monthly) continue;
      const pts = j.series?.[c.sym]; if (!pts?.length) continue;
      const rows = pts.map(([day, v]) => ({ day, close: v * (c.factor || 1) })).filter((x) => x.close >= c.min * 0.4 && x.close <= c.max * 2.5);
      if (!rows.length) continue;
      const last = rows[rows.length - 1];
      if (last.close < c.min || last.close > c.max) { console.warn(`${c.sym} monthly value rejected: ${last.close}`); continue; }
      out[c.sym] = await bulkDaily(c.sym, rows, "worldbank-pinksheet");
      // the entry keeps the data month as its timestamp, so the site shows it as delayed rather than live
      cache.prices[c.sym] = { price: last.close, unit: "usd", src: "worldbank-pinksheet", t: Date.parse(last.day + "T00:00:00Z") };
    }
    saveCache();
    return out;
  })();
  inFlight = run;
  const clear = () => { if (inFlight === run) inFlight = null; };
  run.then(clear, clear);
  return run;
}
