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
    // The payload is upstream-shaped, not trusted: one malformed series
    // or point (null entry, non-array series, invalid day, non-number
    // value) used to throw out of the whole run — every later series
    // lost its update and saveCache never ran — or, worse, pass through
    // (an invalid day reached bulkDaily and cached t: NaN; `true`
    // coerced to a close of 1). Validate each point and skip only what
    // is malformed; valid series/points keep the exact old behaviour.
    // Future-dated points are malformed too (a poisoned upstream date
    // would otherwise become the cached "latest" with a future
    // timestamp), duplicate days keep the last valid point, and rows
    // are sorted ascending so "latest" is chronological rather than
    // whatever element happened to sit at the end of an unsorted array.
    const series = j && typeof j === "object" ? j.series : null;
    const today = new Date().toISOString().slice(0, 10);
    let failed = 0;
    for (const c of catalog) {
      if (!c.monthly) continue;
      const pts = series?.[c.sym];
      if (!Array.isArray(pts) || !pts.length) continue;
      const byDay = new Map();
      let malformed = 0, duplicates = 0;
      for (const pt of pts) {
        const [day, v] = Array.isArray(pt) ? pt : [];
        const t = typeof day === "string" && /^\d{4}-\d{2}-\d{2}$/.test(day) ? Date.parse(day + "T00:00:00Z") : NaN;
        // Round-trip rejects rollover dates Date.parse normalises (2026-02-31).
        if (!Number.isFinite(t) || new Date(t).toISOString().slice(0, 10) !== day || day > today || typeof v !== "number" || !Number.isFinite(v)) { malformed++; continue; }
        const close = v * (c.factor || 1);
        if (close >= c.min * 0.4 && close <= c.max * 2.5) {
          if (byDay.has(day)) duplicates++;
          byDay.set(day, { day, close });
        }
      }
      if (malformed) console.warn(`${c.sym} monthly: skipped ${malformed} malformed point(s)`);
      if (duplicates) console.warn(`${c.sym} monthly: ${duplicates} duplicate day(s) superseded by a later point`);
      const rows = [...byDay.values()].sort((a, b) => (a.day < b.day ? -1 : 1));
      if (!rows.length) continue;
      const last = rows[rows.length - 1];
      if (last.close < c.min || last.close > c.max) { console.warn(`${c.sym} monthly value rejected: ${last.close}`); continue; }
      // Isolate the write per symbol: one bulkDaily throw used to abort
      // the run, dropping every remaining symbol and saveCache. Log and
      // count the failure, leave that symbol's cache entry untouched,
      // and keep updating the rest.
      try {
        out[c.sym] = await bulkDaily(c.sym, rows, "worldbank-pinksheet");
      } catch (e) {
        failed++;
        console.warn(`${c.sym} monthly write failed: ${e?.message || e}`);
        continue;
      }
      // the entry keeps the data month as its timestamp, so the site shows it as delayed rather than live
      cache.prices[c.sym] = { price: last.close, unit: "usd", src: "worldbank-pinksheet", t: Date.parse(last.day + "T00:00:00Z") };
    }
    if (failed) console.warn(`monthly: ${failed} symbol(s) failed to write; remaining symbols updated`);
    saveCache();
    return out;
  })();
  inFlight = run;
  const clear = () => { if (inFlight === run) inFlight = null; };
  run.then(clear, clear);
  return run;
}
