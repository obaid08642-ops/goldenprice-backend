// Overview/freshness consistency (2026-12-24 live contradiction):
// /api/overview listed 157 catalog items (COBALT/LITHIUM unavailable/
// delayed, BTC/ETH stale delayed) while /api/freshness listed 156 cache
// keys (COBALT/LITHIUM absent, FX_USD_EGP present, BTC/ETH at times
// near-real-time in the same minute), and 18 overview items had
// spark:[]/changePct:null despite recorded closes. These tests pin the
// three roots: freshness universe = catalog ∪ cache keys with a catalog
// flag, identical Cache-Control on both endpoints + serve-time stale
// re-derivation in overview, and last-closes history for series with no
// row in 12 days behind a prev-row age guard on changePct.
// Run: node --test tests/overview-freshness.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { priceModel, staleWindowMs } from "../data-quality.js";
import { CATALOG, BY_SYM } from "../catalog.js";

const server = readFileSync(new URL("../server.js", import.meta.url), "utf-8");
const db = readFileSync(new URL("../db.js", import.meta.url), "utf-8");
const NOW = Date.UTC(2026, 11, 24, 18, 0, 0);

test("universe: catalog assets with no live entry are unavailable, never absent", () => {
  for (const sym of ["COBALT", "LITHIUM"]) {
    assert.ok(BY_SYM[sym], `${sym} is a catalog asset`);
    const m = priceModel(sym, null, NOW);
    assert.equal(m.dataStatus, "unavailable", sym);
    assert.equal(m.stale, true, sym);
  }
  // The one tracked non-catalog symbol stays visible but flagged.
  assert.equal(BY_SYM.FX_USD_EGP, undefined);
  assert.match(server, /new Set\(\[\.\.\.CATALOG\.map\(\(c\) => c\.sym\), \.\.\.Object\.keys\(cache\.prices \|\| \{\}\)\]\)/);
  assert.match(server, /catalog: !!BY_SYM\[sym\]/);
  assert.match(server, /catalogCount: CATALOG\.length/);
});

test("stale: BTC/ETH honesty window is 60s in both endpoints' shared model", () => {
  assert.equal(staleWindowMs({ src: "radarprice", t: NOW - 118000 }, "BTC"), 60000);
  const m = priceModel("BTC", { price: 1, src: "binancews", t: NOW - 118000 }, NOW);
  assert.equal(m.stale, true);
  assert.equal(m.dataStatus, "delayed");
  const fresh = priceModel("BTC", { price: 1, src: "binancews", t: NOW - 5000 }, NOW);
  assert.equal(fresh.stale, false);
  // Future-stamped entries are stale, not fresh forever.
  assert.equal(priceModel("BTC", { price: 1, src: "binancews", t: NOW + 3600000 }, NOW).stale, true);
});

test("wiring: freshness cache header matches overview; overview re-derives stale at serve", () => {
  const cc = '"public, max-age=0, s-maxage=10, stale-while-revalidate=30"';
  assert.ok(server.split(cc).length - 1 >= 2, "both endpoints share the Cache-Control");
  assert.match(server, /function refreshOverviewStale\(body, now = Date\.now\(\)\)/);
  assert.match(server, /const body = refreshOverviewStale\(await getOverviewBody\(\)\)/);
  assert.match(server, /next\.status = "delayed"/);
  // Overview stale comes from the shared model, not a raw re-computation.
  assert.match(server, /stale: model\.stale,/);
  assert.doesNotMatch(server, /stale: cur \? Date\.now\(\) - cur\.t > staleWindowMs/);
});

test("history: last closes for series with no recent row; changePct age-guarded", () => {
  assert.match(db, /row_number\(\) OVER \(PARTITION BY symbol ORDER BY day DESC\)/);
  assert.match(db, /symbol NOT IN \(SELECT symbol FROM price_daily WHERE day >= \(now\(\) AT TIME ZONE 'UTC'\)::date - 12\)/);
  assert.match(db, /WHERE rn <= 8/);
  // A month-old previous row must not become a day-move changePct.
  assert.match(server, /const prevAgeDays = prevRow \?/);
  assert.match(server, /prevAgeDays <= 4/);
});

test("catalog size sanity: overview universe is the catalog", () => {
  assert.ok(CATALOG.length >= 150);
  assert.equal(new Set(CATALOG.map((c) => c.sym)).size, CATALOG.length, "no duplicate catalog symbols");
});

test("change endpoint: overview figure for 24h, real closes beyond, never fabricated 0", () => {
  assert.match(server, /app\.get\("\/api\/change\/:symbol", async/);
  assert.match(server, /change_percent: body\.items\[symbol\]\?\.changePct \?\? null/);
  assert.match(server, /const prev = \[\.\.\.rows\]\.reverse\(\)\.find\(\(r\) => r\.date <= target\)/);
  assert.doesNotMatch(server, /change_percent: 0 \}/);
  // Unknown symbols 404 on change/chart/ticks like history (was 200 null/[]).
  assert.ok(server.split('json({ error: "unknown symbol" })').length - 1 >= 4);
});
