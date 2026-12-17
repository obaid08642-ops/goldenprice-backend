// fetch-mandi.mjs — Agmarknet national mandi aggregate ingest (pilot, register item 67).
//
// Route: data.gov.in Open Government Data API, resource
// "Current Daily Price of Various Commodities from Various Markets (Mandi)"
// (generated through the AGMARKNET portal). Licence: Government Open Data
// License - India (GODL-India) — commercial use allowed, attribution
// statement required (rendered by MandiTable.astro, enforced by
// check-mandi.mjs). See NOTES.md in the staging queue for licence quotes.
//
// The API requires a free registered key on EVERY request (api-key query
// parameter). There is no keyless official route: the Agmarknet 2.0 portal
// and the eNAM dashboard are human report surfaces with no published
// developer contract, and the portal's sample key returns at most 10
// records, which cannot support a national aggregate. Key = owner gate:
// register at data.gov.in, generate a key under My Account, store it as
// the DATA_GOV_IN_API_KEY secret/env. Never commit the key; it travels in
// the request URL, so this script never logs URLs.
//
// Usage (from web/):
//   DATA_GOV_IN_API_KEY=... node scripts/fetch-mandi.mjs
//   node scripts/fetch-mandi.mjs --fixture scripts/fixtures/mandi-sample.json [--out path]
// Output: src/data/mandi/IN.json (aggregated national rows only — no
// per-market pages, +0 built files). Refuses to overwrite a good snapshot
// with a thin/failed one: exits non-zero and leaves IN.json untouched when
// coverage or plausibility gates fail, so the checker freshness cap (not a
// silent stale render) is what eventually stops publication.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REGISTRY = JSON.parse(fs.readFileSync(path.join(HERE, "..", "src", "data", "mandi", "registry.json"), "utf8"));
const args = process.argv.slice(2);
const argVal = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : null; };
const OUT = argVal("--out") || path.join(HERE, "..", "src", "data", "mandi", "IN.json");
const FIXTURE = argVal("--fixture");

// Coverage gates (kill criteria in NOTES.md): a publishable snapshot needs
// at least 8 of the 12 pilot commodities, each from >= 25 distinct markets
// in >= 5 states. Below that the aggregate is not "national" and must not
// render under that label.
export const MIN_COMMODITIES = 8;
export const MIN_MARKETS = 25;
export const MIN_STATES = 5;
// Rows older than this many days behind the newest arrival_date in the
// payload are excluded from the aggregate (markets report on different
// days; a 3-day window keeps the figure current without weekend holes).
export const WINDOW_DAYS = 3;

const norm = (s) => String(s ?? "").trim().toLowerCase().replace(/\s+/g, " ");
export const commodityFor = (name) => {
  const n = norm(name);
  return REGISTRY.commodities.find((c) => c.aliases.some((a) => norm(a) === n)) ?? null;
};
// arrival_date arrives as DD/MM/YYYY in the OGD payload (some mirrors use
// YYYY-MM-DD); accept both, reject anything else rather than guessing.
export const parseDate = (s) => {
  const t = String(s ?? "").trim();
  let m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(t);
  if (!m) { const isoM = /^(\d{4})-(\d{2})-(\d{2})(?=$|[T ])/.exec(t); if (isoM) m = [null, isoM[3], isoM[2], isoM[1]]; }
  if (!m) return null;
  const [y, mo, d] = [m[3], m[2], m[1]].map(Number);
  const dt = new Date(Date.UTC(y, mo - 1, d));
  // Calendar-valid only: "31/02/2026" must drop the row, not become
  // "2026-02-31" and skew the newest-date window / written snapshot.
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
  return `${m[3]}-${m[2]}-${m[1]}`;
};
const quantile = (sorted, q) => {
  if (!sorted.length) return null;
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos), hi = Math.ceil(pos);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
};
const round = (v, d = 0) => Math.round(v * 10 ** d) / 10 ** d;

// Pure aggregation over raw OGD records — fixture-tested without network.
// A record counts only if: known pilot commodity, parseable date, modal
// price inside the commodity plausibility band, and min <= modal <= max
// when min/max are present (hand-typed mandi rows regularly violate this;
// those rows are dropped, never repaired).
export function aggregate(records) {
  const seenNames = new Set();
  const usable = [];
  for (const r of records) {
    seenNames.add(String(r.commodity ?? ""));
    const c = commodityFor(r.commodity);
    if (!c) continue;
    const date = parseDate(r.arrival_date);
    const modal = Number(r.modal_price), min = Number(r.min_price), max = Number(r.max_price);
    if (!date || !Number.isFinite(modal)) continue;
    if (modal < c.bandInrPerQuintal[0] || modal > c.bandInrPerQuintal[1]) continue;
    if (Number.isFinite(min) && Number.isFinite(max) && min > 0 && max > 0 && !(min <= modal && modal <= max)) continue;
    usable.push({ c, date, modal, market: norm(r.market), state: norm(r.state), key: [c.id, norm(r.state), norm(r.district), norm(r.market), norm(r.variety), norm(r.grade)].join("|") });
  }
  if (!usable.length) return { rows: [], date: null, seenNames: [...seenNames], dropped: records.length };
  const newest = usable.map((u) => u.date).sort().at(-1);
  const cutoff = new Date(new Date(newest).getTime() - (WINDOW_DAYS - 1) * 864e5).toISOString().slice(0, 10);
  // Dedupe market+variety+grade keeping the latest report in the window.
  const byKey = new Map();
  for (const u of usable.filter((u) => u.date >= cutoff)) {
    const prev = byKey.get(u.key);
    if (!prev || u.date > prev.date) byKey.set(u.key, u);
  }
  const rows = [];
  for (const c of REGISTRY.commodities) {
    const mine = [...byKey.values()].filter((u) => u.c.id === c.id);
    const markets = new Set(mine.map((u) => `${u.state}|${u.market}`));
    const states = new Set(mine.map((u) => u.state));
    if (markets.size < MIN_MARKETS || states.size < MIN_STATES) continue;
    const prices = mine.map((u) => u.modal).sort((a, b) => a - b);
    rows.push({
      id: c.id,
      medianInrPerQuintal: round(quantile(prices, 0.5)),
      p25InrPerQuintal: round(quantile(prices, 0.25)),
      p75InrPerQuintal: round(quantile(prices, 0.75)),
      // "Most markets" range: p10-p90, so one hand-typed outlier market
      // cannot stretch the published range.
      p10InrPerQuintal: round(quantile(prices, 0.1)),
      p90InrPerQuintal: round(quantile(prices, 0.9)),
      markets: markets.size,
      states: states.size,
      reports: mine.length,
      latestDate: mine.map((u) => u.date).sort().at(-1),
    });
  }
  return { rows, date: newest, seenNames: [...seenNames], dropped: records.length - byKey.size };
}

async function fetchAll(key) {
  // One filtered pull per commodity (filters[commodity] is exact-match on
  // the OGD API, so try each alias until one returns records — alias drift
  // is reported, never silently mapped). Paginate with offset/limit; the
  // dataset is the current daily snapshot, a few thousand rows per
  // commodity at most.
  const all = [];
  for (const c of REGISTRY.commodities) {
    let got = [];
    for (const alias of c.aliases) {
      got = [];
      for (let offset = 0; offset < 10000; offset += 1000) {
        const url = new URL(`https://api.data.gov.in/resource/${REGISTRY.resourceId}`);
        url.searchParams.set("api-key", key);
        url.searchParams.set("format", "json");
        url.searchParams.set("limit", "1000");
        url.searchParams.set("offset", String(offset));
        url.searchParams.set("filters[commodity]", alias);
        const res = await fetch(url, { headers: { accept: "application/json" }, signal: AbortSignal.timeout(30000) }); // 0310: a hung page fetch stalled the pagination loop (and the workflow) unbounded
        if (!res.ok) throw new Error(`data.gov.in HTTP ${res.status} for commodity alias "${alias}" (key not logged)`);
        const body = await res.json();
        const recs = body.records ?? [];
        got.push(...recs);
        if (recs.length < 1000) break;
      }
      if (got.length) { if (alias !== c.aliases[0]) console.warn(`fetch-mandi: ${c.id} matched alias "${alias}", not "${c.aliases[0]}" — update registry.json`); break; }
    }
    if (!got.length) console.warn(`fetch-mandi: ${c.id} returned 0 records for every alias ${JSON.stringify(c.aliases)} — alias drift or no reporting today`);
    all.push(...got);
  }
  return all;
}

async function main() {
  let records;
  if (FIXTURE) {
    const body = JSON.parse(fs.readFileSync(FIXTURE, "utf8"));
    records = body.records ?? body;
  } else {
    const key = process.env.DATA_GOV_IN_API_KEY;
    if (!key) {
      console.error("fetch-mandi: DATA_GOV_IN_API_KEY is not set. The data.gov.in OGD API requires a free registered key on every request — register at data.gov.in, generate a key under My Account, and store it as the DATA_GOV_IN_API_KEY secret. No snapshot written.");
      process.exit(2);
    }
    records = await fetchAll(key);
  }
  const { rows, date, seenNames } = aggregate(records);
  if (rows.length < MIN_COMMODITIES) {
    console.error(`fetch-mandi: only ${rows.length}/${REGISTRY.commodities.length} commodities met coverage (>=${MIN_MARKETS} markets, >=${MIN_STATES} states); need >=${MIN_COMMODITIES}. Snapshot NOT written. Commodity names seen: ${seenNames.slice(0, 40).join("; ")}`);
    process.exit(1);
  }
  const snapshot = {
    status: "ok",
    country: "IN",
    date,
    generatedAt: new Date().toISOString(),
    unit: REGISTRY.unit,
    rows,
    attribution: {
      provider: REGISTRY.provider,
      dataset: REGISTRY.dataset,
      datasetUrl: REGISTRY.datasetUrl,
      licence: REGISTRY.licence,
      licenceUrl: REGISTRY.licenceUrl,
    },
    method: `National median of market modal prices (INR/quintal) across reporting APMC mandis, ${WINDOW_DAYS}-day window ending on the latest arrival date; p25-p75 interquartile range and p10-p90 most-markets range; rows failing min<=modal<=max or the per-commodity plausibility band dropped, never repaired. Aggregated by Radar Price from AGMARKNET daily reports via data.gov.in.`,
  };
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(`${OUT}.tmp`, JSON.stringify(snapshot, null, 1) + "\n");
  fs.renameSync(`${OUT}.tmp`, OUT);
  console.log(`fetch-mandi: OK — ${rows.length} commodities, snapshot date ${date}, markets per commodity ${rows.map((r) => `${r.id}:${r.markets}`).join(" ")}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => { console.error(`fetch-mandi: ${e.message}`); process.exit(1); });
}
