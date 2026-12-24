// Local-price history: append-only Postgres observations of the per-country
// local prices whose source of truth is the static JSON the site renders
// from (web/src/data/costs.json + costs-manual.json + costs-extra/<CC>.json
// fuel rows, and web/src/data/gold-premium/<CC>.json board rows). The JSON
// stays authoritative for display; this table is the durable history beside
// the global price_daily series, so a local price that changes leaves a
// dated, sourced trail instead of being overwritten in place.
//
// Capture hook: the backend ships the whole repo, so ingest runs at boot
// (after initDb) and then daily. Every deploy that merges a refreshed local
// row therefore appends its observation on the next boot; the daily re-run
// is a no-op when nothing changed. Inserts are idempotent on a content
// hash, so re-running never duplicates. History writes are fail-safe:
// ingest never throws into price serving, and a missing DATABASE_URL is a
// silent skip, exactly like the rest of db.js.
//
// Evidence discipline mirrors local-data.js: the verbatim `quote` never
// leaves the server — only its SHA-256 is stored, enough to prove which
// evidence bundle an observation came from without republishing it.
import { readFileSync, readdirSync } from "node:fs";
import crypto from "node:crypto";
import { ingestLocalGapSnapshots } from "./local-gap-snapshots.js";

const DATA = new URL("./web/src/data/", import.meta.url);
const sha256 = (s) => crypto.createHash("sha256").update(String(s)).digest("hex");

// "2026-12-09" -> { date: "2026-12-09", precision: "day" }
// "2026-07"    -> { date: "2026-07-01", precision: "month" } (some boards
// publish month-precision dates; the precision is stored, never invented)
export function parseEffectiveDate(raw) {
  const s = String(raw || "").trim();
  // Real calendar dates only, fully anchored. The old prefix match
  // accepted 2026-13-40 / 2026-02-31 / trailing junk verbatim; the
  // DATE cast then failed the whole 200-row chunk insert, so one bad
  // data row silently blocked every observation on every daily run.
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (m) {
    const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
    const dt = new Date(Date.UTC(y, mo - 1, d));
    if (y < 1900 || dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
    return { date: `${m[1]}-${m[2]}-${m[3]}`, precision: "day" };
  }
  m = s.match(/^(\d{4})-(\d{2})$/);
  if (m && Number(m[1]) >= 1900 && Number(m[2]) >= 1 && Number(m[2]) <= 12)
    return { date: `${m[1]}-${m[2]}-01`, precision: "month" };
  return null;
}

// A stored price is a JSON number > 0. Number() coercion turned true
// into 1, "" and [] into 0 — fabricated prices in an append-only
// history that can never be corrected in place.
const isPrice = (v) => typeof v === "number" && Number.isFinite(v) && v > 0;

function obs(base, field, value, extra = {}) {
  if (!(isPrice(value) || (extra.allowZero && value === 0))) return null;
  // A range whose high end is missing/non-numeric/below the low end is
  // malformed data, not a range: drop it instead of storing NaN or an
  // inverted interval. (Making-charge min may legitimately be 0, so
  // that caller passes allowZero for the low end only.)
  const vh = "valueHigh" in extra ? extra.valueHigh : null;
  if (vh !== null && !(typeof vh === "number" && Number.isFinite(vh) && vh >= value)) return null;
  const o = {
    series: base.series, country: base.country, field,
    value, valueHigh: vh,
    currency: extra.currency || base.currency, unit: extra.unit || base.unit,
    effectiveDate: base.effectiveDate, datePrecision: base.datePrecision,
    sourceName: extra.sourceName || base.sourceName || null,
    sourceUrl: extra.sourceUrl || base.sourceUrl || null,
    quoteHash: extra.quote ? sha256(extra.quote) : base.quoteHash || null,
  };
  // Content hash = row version + dedupe key. A correction (same effective
  // date, different value/source) hashes differently and appends as a new
  // observation; observed_at orders corrections for the same date.
  o.dedupeKey = sha256(JSON.stringify([o.series, o.country, o.field, o.value, o.valueHigh,
    o.currency, o.unit, o.effectiveDate, o.sourceName, o.sourceUrl, o.quoteHash]));
  return o;
}

// One costs fuel row -> observations. Stored values are per litre by
// construction (check-costs enforces it), including tier rows: a tier's
// value/range is the per-litre figure, its label names the tier.
export function fuelObservations(cc, fuel) {
  if (!fuel || typeof fuel !== "object") return [];
  const eff = parseEffectiveDate(fuel.date);
  if (!eff || !fuel.cur) return [];
  const base = {
    series: "fuel", country: cc, currency: fuel.cur, unit: "litre",
    effectiveDate: eff.date, datePrecision: eff.precision,
    sourceName: fuel.src || null, sourceUrl: fuel.url || null,
    quoteHash: fuel.quote ? sha256(fuel.quote) : null,
  };
  const out = [];
  for (const field of ["petrol95", "diesel", "lpg", "kerosene"]) {
    const o = obs(base, field, fuel[field]);
    if (o) out.push(o);
  }
  for (const t of Array.isArray(fuel.tiers) ? fuel.tiers : []) {
    if (!t || !t.label) continue;
    const extra = { currency: t.cur || fuel.cur };
    const o = Array.isArray(t.range)
      ? obs(base, `tier:${t.label}`, t.range[0], { ...extra, valueHigh: t.range[1] })
      : obs(base, `tier:${t.label}`, t.value, extra);
    if (o) out.push(o);
  }
  return out;
}

// One gold-premium board row -> observations. Board gram prices are stored
// as printed: per gram, or per tola when quotedUnit declares it (PK) — the
// unit column says which, values are never silently converted. The
// evidenced making-charge range is its own field pair with its own source.
export function goldObservations(cc, row) {
  if (!row || typeof row !== "object") return [];
  const eff = parseEffectiveDate(row.date);
  if (!eff || !row.cur) return [];
  const base = {
    series: "gold_board", country: cc, currency: row.cur,
    unit: row.quotedUnit === "tola" ? "tola" : "gram",
    effectiveDate: eff.date, datePrecision: eff.precision,
    sourceName: row.src || null, sourceUrl: row.url || null,
    quoteHash: row.quote ? sha256(row.quote) : null,
  };
  const out = [];
  for (const [karat, v] of Object.entries(row.grams || {})) {
    if (!/^\d{1,2}$/.test(karat)) continue;
    const o = obs(base, `karat${karat}_sell`, v);
    if (o) out.push(o);
  }
  for (const [karat, v] of Object.entries(row.buyGrams || {})) {
    if (!/^\d{1,2}$/.test(karat)) continue;
    const o = obs(base, `karat${karat}_buy`, v);
    if (o) out.push(o);
  }
  const r = row.range;
  if (r && typeof r.min === "number" && Number.isFinite(r.min) && r.min >= 0
      && typeof r.max === "number" && Number.isFinite(r.max) && r.max >= r.min) {
    const rEff = parseEffectiveDate(r.date) || eff;
    const rBase = { ...base, series: "gold_making_range", unit: r.unit || "per_gram",
      effectiveDate: rEff.date, datePrecision: rEff.precision,
      sourceName: r.src || base.sourceName, sourceUrl: r.url || base.sourceUrl,
      quoteHash: r.quote ? sha256(r.quote) : base.quoteHash };
    const o = obs(rBase, "range", r.min, { valueHigh: r.max, allowZero: true });
    if (o) out.push(o);
  }
  return out;
}

function readJson(rel) {
  try { return JSON.parse(readFileSync(new URL(rel, DATA), "utf8")); } catch { return null; }
}
function readDirJsons(rel) {
  const out = {};
  let names = [];
  try { names = readdirSync(new URL(rel, DATA)); } catch { return out; }
  for (const f of names) {
    const m = f.match(/^([A-Z]{2})\.json$/);
    if (!m) continue;
    const d = readJson(`${rel}${f}`);
    if (d) out[m[1]] = d;
  }
  return out;
}

// Every current local row, resolved with the site's own precedence
// (web/src/data/costs.ts): automated EU bulletin rows win, then
// costs-extra/<CC>.json, then costs-manual.json.
export function collectObservations() {
  const costs = readJson("costs.json") || {};
  const manual = readJson("costs-manual.json") || {};
  const extra = readDirJsons("costs-extra/");
  const gold = readDirJsons("gold-premium/");
  const fuelRows = {};
  for (const [cc, row] of Object.entries(manual)) if (row?.fuel) fuelRows[cc] = row.fuel;
  for (const [cc, row] of Object.entries(extra)) if (row?.fuel) fuelRows[cc] = row.fuel;
  for (const [cc, fuel] of Object.entries(costs.fuel || {})) fuelRows[cc] = fuel;
  const observations = [];
  for (const [cc, fuel] of Object.entries(fuelRows)) observations.push(...fuelObservations(cc, fuel));
  for (const [cc, row] of Object.entries(gold)) observations.push(...goldObservations(cc, row));
  return {
    observations,
    census: {
      fuelCountries: Object.keys(fuelRows).length,
      goldCountries: Object.keys(gold).length,
      observations: observations.length,
    },
  };
}

export async function ensureLocalHistoryTable(sql) {
  await sql`CREATE TABLE IF NOT EXISTS local_price_observations (
    id BIGSERIAL PRIMARY KEY,
    series TEXT NOT NULL,
    country TEXT NOT NULL,
    field TEXT NOT NULL,
    value DOUBLE PRECISION NOT NULL,
    value_high DOUBLE PRECISION,
    currency TEXT NOT NULL,
    unit TEXT NOT NULL,
    effective_date DATE NOT NULL,
    date_precision TEXT NOT NULL DEFAULT 'day',
    source_name TEXT,
    source_url TEXT,
    quote_hash TEXT,
    dedupe_key TEXT NOT NULL UNIQUE,
    origin TEXT NOT NULL DEFAULT 'capture',
    observed_at TIMESTAMPTZ NOT NULL DEFAULT now())`;
  await sql`CREATE INDEX IF NOT EXISTS local_price_obs_lookup
    ON local_price_observations (country, series, field, effective_date DESC, observed_at DESC)`;
}

// Append observations; returns how many were newly inserted. Idempotent:
// ON CONFLICT (dedupe_key) DO NOTHING, so backfill and every later capture
// run can overlap freely. Chunked unnest insert, same pattern as bulkDaily.
export async function insertObservations(sql, observations, origin) {
  if (!sql || !observations.length) return 0;
  let inserted = 0;
  for (let i = 0; i < observations.length; i += 200) {
    const chunk = observations.slice(i, i + 200);
    const col = (k) => chunk.map((o) => o[k]);
    let res;
    try {
      res = await sql`INSERT INTO local_price_observations
      (series, country, field, value, value_high, currency, unit, effective_date,
       date_precision, source_name, source_url, quote_hash, dedupe_key, origin)
      SELECT s, c, f, v, vh, cur, u, d::date, dp, sn, su, qh, dk, ${origin}
      FROM unnest(${col("series")}::text[], ${col("country")}::text[], ${col("field")}::text[],
        ${col("value")}::float8[], ${col("valueHigh")}::float8[], ${col("currency")}::text[],
        ${col("unit")}::text[], ${col("effectiveDate")}::text[], ${col("datePrecision")}::text[],
        ${col("sourceName")}::text[], ${col("sourceUrl")}::text[], ${col("quoteHash")}::text[],
        ${col("dedupeKey")}::text[])
      AS t(s, c, f, v, vh, cur, u, d, dp, sn, su, qh, dk)
      ON CONFLICT (dedupe_key) DO NOTHING RETURNING 1`;
    } catch (e) {
      // One rejected chunk must not block every later chunk (and, via
      // the daily re-run, all history capture) — log and continue; the
      // idempotent dedupe key makes the next run retry exactly these.
      console.error("local-history chunk insert failed (continuing)", e.message || e);
      continue;
    }
    inserted += res.length;
  }
  return inserted;
}

// Boot/daily capture. First run against an empty table is the backfill
// (every current row lands with its own effective date); later runs append
// only what changed. Never throws: a history failure must not break serving.
//
// opts.localGap ({ goldUsdPerOz, globalDate, fxPerUsd, fxDate }) is the
// live global leg for the append-only local-gap series snapshots
// (local-gap-snapshots.js), forwarded when the caller has it: the FX
// basket lives in server memory, so server.js builds it from the live
// GOLD entry + RATES (localGapGlobalInput, freshness-guarded, retried
// after boot). Without it the snapshot capture is an explicit skip — never a
// premium-only write that would burn a board country's daily slot.
export async function ingestLocalHistory(sql, opts = {}) {
  if (!sql) return { skipped: "no database" };
  try {
    await ensureLocalHistoryTable(sql);
    const existing = await sql`SELECT count(*)::int AS n FROM local_price_observations`;
    const origin = existing[0]?.n ? "capture" : "backfill";
    const { observations, census } = collectObservations();
    const inserted = await insertObservations(sql, observations, origin);
    const localGap = await ingestLocalGapSnapshots(sql, { global: opts.localGap, now: opts.now });
    const result = { origin, inserted, ...census, localGap };
    console.log("local-history ingest", JSON.stringify(result));
    return result;
  } catch (e) {
    console.error("local-history ingest failed (serving unaffected)", e.message || e);
    return { error: String(e.message || e) };
  }
}

// History for one country, newest effective date first. Optional series /
// field filters and an effective-date floor; limit is clamped by the route.
export async function localHistory(sql, { country, series, field, since, limit }) {
  if (!sql) return null;
  return sql`SELECT series, field, value, value_high AS "valueHigh", currency, unit,
      to_char(effective_date, 'YYYY-MM-DD') AS "effectiveDate", date_precision AS "datePrecision",
      source_name AS "sourceName", source_url AS "sourceUrl", observed_at AS "observedAt"
    FROM local_price_observations
    WHERE country = ${country}
      AND (${series || null}::text IS NULL OR series = ${series || null})
      AND (${field || null}::text IS NULL OR field = ${field || null})
      AND (${since || null}::text IS NULL OR effective_date >= ${since || null}::date)
    ORDER BY effective_date DESC, observed_at DESC, series, field
    LIMIT ${limit}`;
}
