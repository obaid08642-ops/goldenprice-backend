// Local-gap series snapshots: append-only daily Postgres rows behind the
// Radar Price Local-Gap and Bar-Premium Series (methodology section
// #local-gap-series, CSV at web/src/pages/data/local-gap.csv.ts, series
// version 2026-12-24). The CSV is a build-time snapshot of the researched
// records; this table is the dated history the series name promises: one
// row per country x asset x UTC capture day x series version, carrying
// every input the published gap rests on, so a past row can be re-derived
// and cited exactly as captured.
//
// What a row holds (gold in v1; `asset` is stored so silver can join as
// new rows, never a schema change):
//   - the observed local board price (highest karat printed, as printed:
//     per gram, or per tola when quotedUnit declares it) with its own
//     date, currency, publisher and quote HASH (the verbatim quote never
//     leaves the server, mirroring local-history.js);
//   - the global leg it was compared against: USD per troy ounce, the
//     date that global figure belongs to, and the FX rate (board currency
//     per USD) used to bring it into the board currency;
//   - gap_pct = (board - global value of the same karat/unit) / global
//     value x 100 — the same board-vs-global math the asset page shows,
//     with both legs' dates and ages stored, never presented as same-day
//     when they are not;
//   - the researched bar-premium curve by size (grams -> pct) plus
//     buyback/used discounts, making charge and taxes, with the retail
//     record's verifiedAt, confidence and source count. Low-confidence
//     rows are basis "research-note", exactly as in the CSV: captured for
//     continuity, never citable as researched values.
//
// Append-only discipline:
//   - UNIQUE (country, asset, snapshot_date, series_version) with
//     ON CONFLICT DO NOTHING: the first capture of a day wins, re-runs
//     that day are no-ops, and no row is ever updated or deleted here.
//     A methodology change bumps SERIES_VERSION and starts a parallel
//     series instead of rewriting history.
//   - No invented past: snapshot_date is the UTC capture day, derived
//     from the injected clock. There is deliberately no backfill entry
//     point — a row for a past day built from today's board/global
//     inputs would fabricate history. The series starts the day capture
//     is wired and grows one honest day at a time.
//   - Future-dated inputs (board/global/verified after the capture day)
//     are rejected leg by leg, and an implausible gap (|gap| > 200%,
//     the signature of a gram/tola unit mix-up) is stored as a null gap
//     with the legs retained for audit, never published as a figure.
//
// Capture wiring: ingestLocalGapSnapshots(sql, { global }) needs the
// live global leg ({ goldUsdPerOz, globalDate, fxPerUsd, fxDate }) from
// the caller, because the FX basket lives in server memory (RATES), not
// the database. local-history.js ingestLocalHistory(sql, { localGap })
// forwards it; server.js builds it with localGapGlobalInput below from
// the live GOLD cache entry + RATES and retries after boot until both
// legs are fresh, so a restart before the feeds land does not lose the
// day. Without fresh global inputs nothing is written — in particular
// it never writes premium-only rows for board countries on a day the
// global leg was missing, which would burn that day's unique slot and
// lose the gap. Countries with no board at all still snapshot their
// premium curve (gap null, gap_basis "premium-only").
//
// Fail-safe like local-history.js: ingest never throws into serving and
// a missing DATABASE_URL (sql === null) is a silent skip.
import { readFileSync, readdirSync } from "node:fs";
import crypto from "node:crypto";

const DATA = new URL("./web/src/data/", import.meta.url);
const sha256 = (s) => crypto.createHash("sha256").update(String(s)).digest("hex");

// Matches the version column of data/local-gap.csv and the methodology
// citation line. Bump on any methodology change (gap formula, board
// selection, premium basis); old rows stay under the old version.
export const LOCAL_GAP_SERIES_VERSION = "2026-12-24";
export const LOCAL_GAP_ASSET = "gold";
// Site display constant (web/src/data/assets.ts TROY_OZ_G, catalog.js):
// the snapshot must re-derive the gap the page showed, so it uses the
// page's constant, not the exact 31.1034768 (difference < 0.0001%).
export const TROY_OZ_G = 31.1035;
export const TOLA_G = 11.6638038;
const MAX_ABS_GAP_PCT = 200;
const MAX_PREMIUM_SIZES = 32;

// Real calendar dates only, fully anchored — same rule as
// local-history.js parseEffectiveDate (duplicated, not imported, so
// local-history.js can import this module without a cycle).
export function parseSnapshotDate(raw) {
  const s = String(raw || "").trim();
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (y < 1900 || dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
  return `${m[1]}-${m[2]}-${m[3]}`;
}
const dayMs = (date) => Date.parse(`${date}T00:00:00Z`);
const ageDays = (snapshotDate, date) => Math.round((dayMs(snapshotDate) - dayMs(date)) / 86400000);
export const utcDayOf = (nowMs) => new Date(nowMs).toISOString().slice(0, 10);

// A stored number is a JSON number in range. Number() coercion turned
// true into 1 and "" into 0 in local-history's poison-row lesson; the
// same fabrication must not enter an append-only series.
const num = (v, min, max) =>
  typeof v === "number" && Number.isFinite(v) && v >= min && v <= max ? v : null;
const round4 = (v) => Math.round(v * 10000) / 10000;
const shortStr = (v, max = 200) => (typeof v === "string" && v ? v.slice(0, max) : null);

// Researched bar-premium curve: { "0.5g": 10, "1g": 7.3, ... } in the
// retail files (bare gram keys also accepted) -> { "0.5": 10, "1": 7.3 }
// sorted by size, bounded count, implausible values dropped per size.
export function premiumsBySize(barPremiumPct) {
  if (!barPremiumPct || typeof barPremiumPct !== "object" || Array.isArray(barPremiumPct)) return null;
  const entries = [];
  for (const [k, v] of Object.entries(barPremiumPct)) {
    const g = Number(String(k).replace(/g$/i, ""));
    const pct = num(v, -50, 500);
    if (Number.isFinite(g) && g > 0 && g <= 100000 && pct !== null) entries.push([g, pct]);
  }
  if (!entries.length) return null;
  entries.sort((a, b) => a[0] - b[0]);
  return Object.fromEntries(entries.slice(0, MAX_PREMIUM_SIZES).map(([g, pct]) => [String(g), pct]));
}

// The board leg: highest karat printed (the page's boardK choice), as
// printed. Returns null when the record is missing/malformed/future-
// dated relative to the capture day — the row then carries no board
// leg rather than a fabricated or misdated one.
export function boardLeg(board, snapshotDate) {
  if (!board || typeof board !== "object") return null;
  const date = parseSnapshotDate(board.date);
  const cur = typeof board.cur === "string" && /^[A-Z]{3}$/.test(board.cur) ? board.cur : null;
  if (!date || !cur || date > snapshotDate) return null;
  let karat = null, price = null;
  for (const [k, v] of Object.entries(board.grams || {})) {
    if (!/^\d{1,2}$/.test(k)) continue;
    const p = num(v, Number.MIN_VALUE, 1e12);
    if (p !== null && p > 0 && (karat === null || Number(k) > karat)) { karat = Number(k); price = p; }
  }
  if (karat === null || karat < 1 || karat > 24) return null;
  return {
    price, currency: cur, date, karat,
    unit: board.quotedUnit === "tola" ? "tola" : "gram",
    includesMaking: typeof board.includesMaking === "boolean" ? board.includesMaking : null,
    sourceName: shortStr(board.src), sourceUrl: shortStr(board.url, 500),
    quoteHash: typeof board.quote === "string" && board.quote ? sha256(board.quote) : null,
    ageDays: ageDays(snapshotDate, date),
  };
}

// The global leg for one board currency. fxPerUsd is board-currency
// units per 1 USD (the server RATES shape); USD itself is 1 by
// definition. globalDate is the date the USD/oz figure belongs to
// (live quote day or daily close day — the caller states it, the row
// stores it). Returns null when any input is missing/implausible/
// future-dated: no global leg, no gap, never a guessed rate.
export function globalLeg(global, currency, snapshotDate) {
  if (!global || typeof global !== "object") return null;
  const usdPerOz = num(global.goldUsdPerOz, 100, 50000);
  const date = parseSnapshotDate(global.globalDate);
  if (usdPerOz === null || !date || date > snapshotDate) return null;
  const fx = currency === "USD" ? 1 : num(global.fxPerUsd?.[currency], Number.MIN_VALUE, 1e9);
  if (fx === null || fx <= 0) return null;
  const fxDate = global.fxDate == null ? null : parseSnapshotDate(global.fxDate);
  if (global.fxDate != null && (!fxDate || fxDate > snapshotDate)) return null;
  return { usdPerOz, date, fxPerUsd: fx, fxDate, ageDays: ageDays(snapshotDate, date) };
}

// One country -> one snapshot row (or null when there is nothing honest
// to store). Pure: all inputs explicit, clock injected via snapshotDate
// (which ingest derives from now; tests pin it). A board country whose
// global leg is unavailable returns null with reason "no-global-leg"
// via buildSnapshotRow's sibling below — see collectSnapshotRows.
export function buildSnapshotRow({ country, retail, board, global, snapshotDate, seriesVersion = LOCAL_GAP_SERIES_VERSION }) {
  if (typeof country !== "string" || !/^[A-Z]{2}$/.test(country)) return null;
  if (!parseSnapshotDate(snapshotDate)) return null;
  const hasRetail = retail && typeof retail === "object" && retail.gold && typeof retail.gold === "object";
  const boardL = boardLeg(board, snapshotDate);
  if (!hasRetail && !boardL) return null;

  const confidence = hasRetail && ["low", "medium", "high"].includes(retail.confidence) ? retail.confidence : null;
  const verifiedAt = hasRetail ? parseSnapshotDate(retail.verifiedAt) : null;
  const g = hasRetail ? retail.gold : {};
  const typical = (o) => (o && typeof o === "object" ? num(o.typical, -100, 500) : null);

  let globalL = null, globalUnitValue = null, gapPct = null, gapBasis;
  if (!boardL) {
    gapBasis = "premium-only";
  } else {
    globalL = globalLeg(global, boardL.currency, snapshotDate);
    if (!globalL) return null; // board country, no global leg: skip the day, never burn the slot
    const gramsPerUnit = boardL.unit === "tola" ? TOLA_G : 1;
    globalUnitValue = (globalL.usdPerOz / TROY_OZ_G) * globalL.fxPerUsd * (boardL.karat / 24) * gramsPerUnit;
    const rawGap = ((boardL.price - globalUnitValue) / globalUnitValue) * 100;
    if (Number.isFinite(rawGap) && Math.abs(rawGap) <= MAX_ABS_GAP_PCT) {
      gapPct = round4(rawGap);
      gapBasis = "board-vs-global";
    } else {
      gapBasis = "rejected-implausible-gap";
    }
  }

  return {
    country, asset: LOCAL_GAP_ASSET, snapshotDate, seriesVersion,
    boardPrice: boardL?.price ?? null, boardCurrency: boardL?.currency ?? null,
    boardDate: boardL?.date ?? null, boardKarat: boardL?.karat ?? null,
    boardUnit: boardL?.unit ?? null, boardIncludesMaking: boardL?.includesMaking ?? null,
    boardSourceName: boardL?.sourceName ?? null, boardSourceUrl: boardL?.sourceUrl ?? null,
    boardQuoteHash: boardL?.quoteHash ?? null, boardAgeDays: boardL?.ageDays ?? null,
    globalUsdPerOz: globalL?.usdPerOz ?? null, globalDate: globalL?.date ?? null,
    fxPerUsd: globalL?.fxPerUsd ?? null, fxDate: globalL?.fxDate ?? null,
    globalAgeDays: globalL?.ageDays ?? null,
    globalUnitValue: globalUnitValue === null ? null : round4(globalUnitValue),
    gapPct, gapBasis,
    premiumsBySize: hasRetail ? premiumsBySize(g.barPremiumPct) : null,
    buybackDiscountPct: typical(g.barBuybackDiscountPct),
    usedDiscountPct: typical(g.usedGoldDiscountPct),
    makingPct: typical(g.makingPct),
    vatJewelryPct: num(g.vatJewelryPct, 0, 100),
    vatBullionPct: num(g.vatBullionPct, 0, 100),
    importDutyPct: num(g.importDutyPct, 0, 200),
    confidence,
    basis: confidence === null ? "board-only" : confidence === "low" ? "research-note" : "researched",
    verifiedAt: verifiedAt && verifiedAt <= snapshotDate ? verifiedAt : null,
    sourcesCount: hasRetail && Array.isArray(retail.sources) ? Math.min(retail.sources.length, 1000) : 0,
  };
}

// Build the global leg from server memory: the GOLD cache entry
// ({ price, unit, t }) and the FX basket ({ rates, updated }). Pure and
// fail-closed — returns null (capture retries later, writes nothing)
// unless both legs are real numbers inside flagship bounds, stamped no
// more than maxAgeMs ago and not from the future. Dates are the UTC
// days the legs themselves belong to, never dressed as capture day.
export const LOCAL_GAP_MAX_LEG_AGE_MS = 48 * 60 * 60 * 1000;
export function localGapGlobalInput({ gold, rates, now = Date.now(), maxAgeMs = LOCAL_GAP_MAX_LEG_AGE_MS } = {}) {
  if (!Number.isFinite(now) || now <= 0) return null;
  const fresh = (t) => Number.isFinite(t) && t > 0 && t <= now + 5 * 60 * 1000 && now - t <= maxAgeMs;
  const goldUsdPerOz = gold && gold.unit === "usd" ? num(gold.price, 500, 20000) : null;
  if (goldUsdPerOz === null || !fresh(gold.t)) return null;
  if (!rates || typeof rates.rates !== "object" || rates.rates === null || !fresh(rates.updated)) return null;
  const fxPerUsd = {};
  for (const [cur, v] of Object.entries(rates.rates)) {
    if (/^[A-Z]{3}$/.test(cur) && num(v, Number.MIN_VALUE, 1e9) !== null && v > 0) fxPerUsd[cur] = v;
  }
  if (!fxPerUsd.EGP || !fxPerUsd.EUR || Object.keys(fxPerUsd).length < 50) return null;
  return {
    goldUsdPerOz,
    globalDate: utcDayOf(Math.min(gold.t, now)),
    fxPerUsd,
    fxDate: utcDayOf(Math.min(rates.updated, now)),
  };
}

function readDirJsons(rel) {
  const out = {};
  let names = [];
  try { names = readdirSync(new URL(rel, DATA)); } catch { return out; }
  for (const f of names) {
    const m = f.match(/^([A-Z]{2})\.json$/);
    if (!m) continue;
    try { out[m[1]] = JSON.parse(readFileSync(new URL(`${rel}${f}`, DATA), "utf8")); } catch { /* one bad file never blocks the series */ }
  }
  return out;
}

// Every country with a retail record and/or a board record, resolved
// from the same shipped JSON the pages and CSV render from. Census
// counts make a silently-empty capture visible in the ingest log.
export function collectSnapshotRows({ global, snapshotDate, retailByCc, boardByCc } = {}) {
  const retail = retailByCc ?? readDirJsons("retail/");
  const boards = boardByCc ?? readDirJsons("gold-premium/");
  const countries = [...new Set([...Object.keys(retail), ...Object.keys(boards)])].sort();
  const rows = [];
  let skippedNoGlobal = 0;
  for (const cc of countries) {
    const row = buildSnapshotRow({ country: cc, retail: retail[cc], board: boards[cc], global, snapshotDate });
    if (row) rows.push(row);
    else if (boards[cc]) skippedNoGlobal++;
  }
  return {
    rows,
    census: {
      countries: countries.length,
      retailCountries: Object.keys(retail).length,
      boardCountries: Object.keys(boards).length,
      rows: rows.length,
      withGap: rows.filter((r) => r.gapPct !== null).length,
      premiumOnly: rows.filter((r) => r.gapBasis === "premium-only").length,
      skippedNoGlobal,
    },
  };
}

export async function ensureLocalGapTable(sql) {
  await sql`CREATE TABLE IF NOT EXISTS local_gap_snapshots (
    id BIGSERIAL PRIMARY KEY,
    country TEXT NOT NULL CHECK (country ~ '^[A-Z]{2}$'),
    asset TEXT NOT NULL,
    snapshot_date DATE NOT NULL,
    series_version TEXT NOT NULL,
    board_price DOUBLE PRECISION CHECK (board_price > 0),
    board_currency TEXT,
    board_date DATE,
    board_karat INT CHECK (board_karat BETWEEN 1 AND 24),
    board_unit TEXT CHECK (board_unit IN ('gram', 'tola')),
    board_includes_making BOOLEAN,
    board_source_name TEXT,
    board_source_url TEXT,
    board_quote_hash TEXT,
    board_age_days INT CHECK (board_age_days >= 0),
    global_usd_per_oz DOUBLE PRECISION CHECK (global_usd_per_oz > 0),
    global_date DATE,
    fx_per_usd DOUBLE PRECISION CHECK (fx_per_usd > 0),
    fx_date DATE,
    global_age_days INT CHECK (global_age_days >= 0),
    global_unit_value DOUBLE PRECISION CHECK (global_unit_value > 0),
    gap_pct DOUBLE PRECISION CHECK (gap_pct BETWEEN -200 AND 200),
    gap_basis TEXT NOT NULL CHECK (gap_basis IN ('board-vs-global', 'premium-only', 'rejected-implausible-gap')),
    premiums_by_size JSONB,
    buyback_discount_pct DOUBLE PRECISION,
    used_discount_pct DOUBLE PRECISION,
    making_pct DOUBLE PRECISION,
    vat_jewelry_pct DOUBLE PRECISION,
    vat_bullion_pct DOUBLE PRECISION,
    import_duty_pct DOUBLE PRECISION,
    confidence TEXT CHECK (confidence IN ('low', 'medium', 'high')),
    basis TEXT NOT NULL CHECK (basis IN ('researched', 'research-note', 'board-only')),
    verified_at DATE,
    sources_count INT NOT NULL DEFAULT 0 CHECK (sources_count >= 0),
    origin TEXT NOT NULL DEFAULT 'capture',
    captured_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (country, asset, snapshot_date, series_version),
    CHECK (board_date IS NULL OR board_date <= snapshot_date),
    CHECK (global_date IS NULL OR global_date <= snapshot_date),
    CHECK ((gap_pct IS NULL) = (gap_basis <> 'board-vs-global')) )`;
  await sql`CREATE INDEX IF NOT EXISTS local_gap_snap_lookup
    ON local_gap_snapshots (country, asset, snapshot_date DESC)`;
}

const COLUMNS = [
  ["country", "text"], ["asset", "text"], ["snapshotDate", "text"], ["seriesVersion", "text"],
  ["boardPrice", "float8"], ["boardCurrency", "text"], ["boardDate", "text"], ["boardKarat", "int"],
  ["boardUnit", "text"], ["boardIncludesMaking", "bool"], ["boardSourceName", "text"],
  ["boardSourceUrl", "text"], ["boardQuoteHash", "text"], ["boardAgeDays", "int"],
  ["globalUsdPerOz", "float8"], ["globalDate", "text"], ["fxPerUsd", "float8"], ["fxDate", "text"],
  ["globalAgeDays", "int"], ["globalUnitValue", "float8"], ["gapPct", "float8"], ["gapBasis", "text"],
  ["premiumsJson", "text"], ["buybackDiscountPct", "float8"], ["usedDiscountPct", "float8"],
  ["makingPct", "float8"], ["vatJewelryPct", "float8"], ["vatBullionPct", "float8"],
  ["importDutyPct", "float8"], ["confidence", "text"], ["basis", "text"], ["verifiedAt", "text"],
  ["sourcesCount", "int"],
];

// Append rows; returns how many were newly inserted. Idempotent per
// day: ON CONFLICT (country, asset, snapshot_date, series_version) DO
// NOTHING, so boot + daily + manual re-runs overlap freely and the
// first capture of the day is the record. Chunked unnest insert with
// per-chunk failure isolation, same pattern as local-history.js.
export async function insertSnapshotRows(sql, rows, origin = "capture") {
  if (!sql || !rows.length) return 0;
  let inserted = 0;
  for (let i = 0; i < rows.length; i += 200) {
    const chunk = rows.slice(i, i + 200).map((r) => ({
      ...r, premiumsJson: r.premiumsBySize ? JSON.stringify(r.premiumsBySize) : null,
    }));
    const arrays = COLUMNS.map(([k, t]) => ({ values: chunk.map((r) => r[k] ?? null), type: t }));
    let res;
    try {
      // The column list is fixed above; values travel as bound arrays.
      res = await sql`INSERT INTO local_gap_snapshots
      (country, asset, snapshot_date, series_version, board_price, board_currency, board_date,
       board_karat, board_unit, board_includes_making, board_source_name, board_source_url,
       board_quote_hash, board_age_days, global_usd_per_oz, global_date, fx_per_usd, fx_date,
       global_age_days, global_unit_value, gap_pct, gap_basis, premiums_by_size,
       buyback_discount_pct, used_discount_pct, making_pct, vat_jewelry_pct, vat_bullion_pct,
       import_duty_pct, confidence, basis, verified_at, sources_count, origin)
      SELECT country, asset, snapshot_date::date, series_version, board_price, board_currency,
       board_date::date, board_karat, board_unit, board_includes_making, board_source_name,
       board_source_url, board_quote_hash, board_age_days, global_usd_per_oz, global_date::date,
       fx_per_usd, fx_date::date, global_age_days, global_unit_value, gap_pct, gap_basis,
       premiums_by_size::jsonb, buyback_discount_pct, used_discount_pct, making_pct,
       vat_jewelry_pct, vat_bullion_pct, import_duty_pct, confidence, basis, verified_at::date,
       sources_count, ${origin}
      FROM unnest(${arrays[0].values}::text[], ${arrays[1].values}::text[], ${arrays[2].values}::text[],
        ${arrays[3].values}::text[], ${arrays[4].values}::float8[], ${arrays[5].values}::text[],
        ${arrays[6].values}::text[], ${arrays[7].values}::int[], ${arrays[8].values}::text[],
        ${arrays[9].values}::bool[], ${arrays[10].values}::text[], ${arrays[11].values}::text[],
        ${arrays[12].values}::text[], ${arrays[13].values}::int[], ${arrays[14].values}::float8[],
        ${arrays[15].values}::text[], ${arrays[16].values}::float8[], ${arrays[17].values}::text[],
        ${arrays[18].values}::int[], ${arrays[19].values}::float8[], ${arrays[20].values}::float8[],
        ${arrays[21].values}::text[], ${arrays[22].values}::text[], ${arrays[23].values}::float8[],
        ${arrays[24].values}::float8[], ${arrays[25].values}::float8[], ${arrays[26].values}::float8[],
        ${arrays[27].values}::float8[], ${arrays[28].values}::float8[], ${arrays[29].values}::text[],
        ${arrays[30].values}::text[], ${arrays[31].values}::text[], ${arrays[32].values}::int[])
      AS t(country, asset, snapshot_date, series_version, board_price, board_currency, board_date,
       board_karat, board_unit, board_includes_making, board_source_name, board_source_url,
       board_quote_hash, board_age_days, global_usd_per_oz, global_date, fx_per_usd, fx_date,
       global_age_days, global_unit_value, gap_pct, gap_basis, premiums_by_size,
       buyback_discount_pct, used_discount_pct, making_pct, vat_jewelry_pct, vat_bullion_pct,
       import_duty_pct, confidence, basis, verified_at, sources_count)
      ON CONFLICT (country, asset, snapshot_date, series_version) DO NOTHING RETURNING 1`;
    } catch (e) {
      console.error("local-gap chunk insert failed (continuing)", e.message || e);
      continue;
    }
    inserted += res.length;
  }
  return inserted;
}

// Daily capture. snapshotDate is always the UTC day of `now` — there is
// no parameter to capture a past day. Without a usable global leg the
// board countries skip (counted in census.skippedNoGlobal) and only
// premium-only countries land; with no global object at all the caller
// is not wired yet, so nothing is written and the skip is explicit.
export async function ingestLocalGapSnapshots(sql, { global, now = Date.now(), retailByCc, boardByCc } = {}) {
  if (!sql) return { skipped: "no database" };
  if (!global) return { skipped: "no global inputs" };
  try {
    await ensureLocalGapTable(sql);
    const snapshotDate = utcDayOf(now);
    const { rows, census } = collectSnapshotRows({ global, snapshotDate, retailByCc, boardByCc });
    const inserted = await insertSnapshotRows(sql, rows, "capture");
    const result = { snapshotDate, seriesVersion: LOCAL_GAP_SERIES_VERSION, inserted, ...census };
    console.log("local-gap ingest", JSON.stringify(result));
    return result;
  } catch (e) {
    console.error("local-gap ingest failed (serving unaffected)", e.message || e);
    return { error: String(e.message || e) };
  }
}

// Series read for one country, oldest first (chart/citation order).
// Limit is clamped here, not trusted from the route: at most ~10 years
// of daily rows. Quote hashes and source URLs stay server-side; the
// public shape carries dates, ages, confidence and basis with every
// figure, per the methodology citation rule.
export async function localGapSeries(sql, { country, asset = LOCAL_GAP_ASSET, since, until, limit = 366 } = {}) {
  if (!sql) return null;
  const lim = Math.min(3660, Math.max(1, Math.floor(Number(limit)) || 366));
  const sinceD = since == null ? null : parseSnapshotDate(since);
  const untilD = until == null ? null : parseSnapshotDate(until);
  if ((since != null && !sinceD) || (until != null && !untilD)) return [];
  return sql`SELECT country, asset, to_char(snapshot_date, 'YYYY-MM-DD') AS "snapshotDate",
      series_version AS "seriesVersion",
      board_price AS "boardPrice", board_currency AS "boardCurrency",
      to_char(board_date, 'YYYY-MM-DD') AS "boardDate", board_karat AS "boardKarat",
      board_unit AS "boardUnit", board_includes_making AS "boardIncludesMaking",
      board_source_name AS "boardSourceName", board_age_days AS "boardAgeDays",
      global_usd_per_oz AS "globalUsdPerOz", to_char(global_date, 'YYYY-MM-DD') AS "globalDate",
      fx_per_usd AS "fxPerUsd", to_char(fx_date, 'YYYY-MM-DD') AS "fxDate",
      global_age_days AS "globalAgeDays", global_unit_value AS "globalUnitValue",
      gap_pct AS "gapPct", gap_basis AS "gapBasis", premiums_by_size AS "premiumsBySize",
      buyback_discount_pct AS "buybackDiscountPct", used_discount_pct AS "usedDiscountPct",
      making_pct AS "makingPct", vat_jewelry_pct AS "vatJewelryPct",
      vat_bullion_pct AS "vatBullionPct", import_duty_pct AS "importDutyPct",
      confidence, basis, to_char(verified_at, 'YYYY-MM-DD') AS "verifiedAt",
      sources_count AS "sourcesCount", captured_at AS "capturedAt"
    FROM local_gap_snapshots
    WHERE country = ${country} AND asset = ${asset}
      AND series_version = ${LOCAL_GAP_SERIES_VERSION}
      AND (${sinceD}::text IS NULL OR snapshot_date >= ${sinceD}::date)
      AND (${untilD}::text IS NULL OR snapshot_date <= ${untilD}::date)
    ORDER BY snapshot_date ASC
    LIMIT ${lim}`;
}
