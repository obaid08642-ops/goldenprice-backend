// Free public sources for metals that have no exchange feed on Yahoo (LME base metals, battery metals, uranium, iron ore, steel).
// Primary: Trading Economics commodity pages (near real-time, shown in the first sentence). Cross-check: Westmetall LME official cash prices (previous trading day).
// Both are public web pages: scraping is rate-limited (every few hours), attributed on the site, and can be switched off with INDUSTRIAL_SCRAPE=0. A paid feed is the clean long-term replacement.
import * as cheerio from "cheerio";
import { execFile } from "node:child_process";
import { fetchTextCached } from "./egress-fetch.js";
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";
const TE = { NICKEL: "nickel", ZINC: "zinc", LEAD: "lead", TIN: "tin", COBALT: "cobalt", LITHIUM: "lithium", URANIUM: "uranium", IRON: "iron-ore", STEEL: "steel" };
const num = (s) => Number(String(s).replace(/,/g, ""));
async function page(url) {
  // Conditional GET via egress-fetch: TE/Westmetall pages are the largest
  // bodies the backend pulls; a 304 revalidation costs headers only.
  const html = await fetchTextCached(url, { headers: { "User-Agent": UA, Accept: "text/html" }, signal: AbortSignal.timeout(30000) }, 0);
  return cheerio.load(html)("body").text().replace(/\s+/g, " ");
}
/** returns { SYM: { price, cur, unit } } in the page's own currency/unit */
export async function fetchTradingEconomics() {
  const out = {};
  for (const [sym, slug] of Object.entries(TE)) {
    try {
      const t = await page(`https://tradingeconomics.com/commodity/${slug}`);
      const m = /(?:rose|fell|climbed|dropped|increased|decreased|gained|slipped|edged|declined|advanced|surged|jumped|eased|held|traded|retreated|rebounded)[^.]{0,40}?\bto\s+([\d,.]+)\s+(USD|CNY)\/(T|Lbs)/i.exec(t);
      if (m) out[sym] = { price: num(m[1]), cur: m[2].toUpperCase(), unit: m[3] };
    } catch (e) { console.warn(`tradingeconomics ${slug}: ${e.message}`); }
    await new Promise((r) => setTimeout(r, 1500));
  }
  return out;
}
/** LME official cash settlement, USD per tonne (previous trading day) */
export async function fetchWestmetall() {
  const t = await page("https://www.westmetall.com/en/markdaten.php");
  const n = "([\\d,]+(?:\\.\\d+)?)";
  const m = new RegExp(`Copper\\s+${n}\\s+${n}\\s+Tin\\s+${n}\\s+${n}\\s+Lead\\s+${n}\\s+${n}\\s+Zinc\\s+${n}\\s+${n}\\s+Aluminium\\s+${n}\\s+${n}\\s+Nickel\\s+${n}`).exec(t);
  if (!m) throw new Error("westmetall layout changed");
  return { COPPER: num(m[1]), TIN: num(m[3]), LEAD: num(m[5]), ZINC: num(m[7]), ALUMINUM: num(m[9]), NICKEL: num(m[11]) };
}
const LB_PER_TONNE = 2204.6226218;
const posFinite = (v) => (typeof v === "number" && Number.isFinite(v) && v > 0 ? v : null);
/** Pure merge (exported for tests): USD per canonical unit (tonne, lb for
 * uranium). The page unit was previously ignored, so a quote flipping to
 * USD/Lbs for a tonne metal (or USD/T for uranium) was stored ~2204x off;
 * zero/non-finite prices and a poisoned CNY rate (0/negative/NaN/string)
 * likewise flowed through as prices or NaN. Unknown currency/unit pairs
 * are dropped rather than guessed. */
export function mergeIndustrial(te, lme, rates) {
  const out = {};
  const cny = posFinite(rates?.CNY);
  for (const sym of Object.keys(TE)) {
    const t = te?.[sym];
    let usd = null;
    const price = posFinite(t?.price);
    if (price != null && (t.cur === "USD" || (t.cur === "CNY" && cny != null))) {
      usd = t.cur === "CNY" ? price / cny : price;
      const unit = String(t.unit || "").toLowerCase();
      if (unit === "lbs" || unit === "lb") { if (sym !== "URANIUM") usd *= LB_PER_TONNE; }
      else if (unit === "t") { if (sym === "URANIUM") usd /= LB_PER_TONNE; }
      else usd = null;
      if (!Number.isFinite(usd) || usd <= 0) usd = null;
    }
    const ref = posFinite(lme?.[sym]);
    if (usd != null && ref != null && Math.abs(usd - ref) / ref > 0.12) { console.warn(`${sym}: Trading Economics ${usd} vs LME ${ref} differ >12%, skipped`); continue; }
    if (usd != null) out[sym] = { price: usd, src: ref != null ? "tradingeconomics+lme" : "tradingeconomics" };
    else if (ref != null) out[sym] = { price: ref, src: "lme:westmetall" };
  }
  return out;
}
/** merged result in USD per canonical unit (ton, lb for uranium); `rates` = USD base rates */
export async function fetchIndustrial(rates) {
  const [te, lme] = await Promise.all([fetchTradingEconomics().catch(() => ({})), fetchWestmetall().catch((e) => { console.warn("westmetall:", e.message); return {}; })]);
  return mergeIndustrial(te, lme, rates);
}
// Decoded-body caps for the three reads below. Each legitimate body is far
// smaller (FRED monthly CSV: hundreds of rows, tens of KB; FRED API JSON:
// the same points in verbose observation objects; Pink Sheet JSON: ~95 KB
// as built into data/pinksheet.json), so these caps leave >10x headroom for
// growth while staying well under the egress-fetch ceiling. Before this,
// r.text()/r.json() materialised a body of ANY size inside the 20 s timeout
// (a misbehaving upstream or a gzip bomb could OOM the backend); the reads
// now stream through fetchTextCached, which cancels the moment the cap is
// crossed. retries stays 0 exactly as before — fetchFred has its own
// fallback chain and the Pink Sheet caller catches — so an oversize body is
// never re-downloaded.
export const SOURCE_BODY_CAPS = {
  fredCsv: 1024 * 1024,
  fredApi: 2 * 1024 * 1024,
  pinksheet: 2 * 1024 * 1024,
};
function boundedText(url, cap, fetchFn) {
  return fetchTextCached(url, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(20000), maxResponseBytes: cap }, 0, fetchFn);
}
async function boundedJson(url, cap, fetchFn) {
  return JSON.parse(await boundedText(url, cap, fetchFn));
}
// Monthly IMF series from FRED (free CSV) for 5-year history of metals without a futures feed.
export const FRED = { NICKEL: "PNICKUSDM", ZINC: "PZINCUSDM", LEAD: "PLEADUSDM", TIN: "PTINUSDM", URANIUM: "PURANUSDM", IRON: "PIORECRUSDM" };
// Poisoned-row guard shared by all three monthly-history legs below (FRED
// CSV, FRED API, Pink Sheet fallback). monthly.js validates its own Pink
// Sheet points, but these legs passed upstream rows straight to bulkDaily:
// a null point / non-array series / null payload threw TypeError out of
// the fallback, and rollover days (2026-02-31), garbage days, future days,
// Infinity closes (JSON 1e999, CSV "Infinity"), `true` -> 1, [x] -> x and
// hex "0x10" -> 16 all passed the old `close > 0` filter — bulkDaily's
// d::date cast then throws the whole insert, or Infinity is stored as a
// close. Worse, 12 poison-only FRED rows satisfied the >=12 "usable"
// threshold, so the API/curl fallbacks never ran. One validator now:
// real ISO day (round-trip rejects rollover), not future-dated, finite
// positive decimal close (number or numeric string, the shapes these
// sources actually send; booleans/arrays/hex/Infinity rejected).
// Duplicate days resolve last-wins (an upstream correction; bulkDaily's
// ON CONFLICT DO NOTHING would otherwise keep whichever row the batch
// happened to insert first), output is ascending, and the row count is
// capped — a monthly series is hundreds of points (Pink Sheet: 203), so
// 2400 is 200 years, far above legitimate, while a body at the byte cap
// can otherwise carry ~100k rows into one bulk insert.
export const MAX_MONTHLY_ROWS = 2400;
const DECIMAL_CLOSE = /^[+-]?(\d+(\.\d*)?|\.\d+)([eE][+-]?\d+)?$/;
function cleanMonthlyRows(pairs, label) {
  const today = new Date().toISOString().slice(0, 10);
  const byDay = new Map();
  let dropped = 0;
  for (const pair of pairs) {
    const [day, value] = Array.isArray(pair) ? pair : [];
    if (typeof value === "string" && value.trim() === ".") continue; // FRED missing-month marker, not poison: skip silently
    const t = typeof day === "string" && /^\d{4}-\d{2}-\d{2}$/.test(day) ? Date.parse(day + "T00:00:00Z") : NaN;
    const close = typeof value === "number" ? value
      : typeof value === "string" && DECIMAL_CLOSE.test(value.trim()) ? Number(value.trim())
      : NaN;
    if (!Number.isFinite(t) || new Date(t).toISOString().slice(0, 10) !== day || day > today
      || !Number.isFinite(close) || close <= 0) { dropped++; continue; }
    if (byDay.has(day)) dropped++; // superseded duplicate, counted for the warning
    byDay.set(day, { day, close });
  }
  const rows = [...byDay.values()].sort((a, b) => (a.day < b.day ? -1 : 1));
  const out = rows.length > MAX_MONTHLY_ROWS ? rows.slice(-MAX_MONTHLY_ROWS) : rows;
  dropped += rows.length - out.length;
  if (dropped) console.warn(`${label}: dropped ${dropped} malformed/duplicate/excess monthly row(s), kept ${out.length}`);
  return out;
}
// A real monthly series has hundreds of points; anything shorter means the body
// was an error page or an empty response, not data — treat it as a failure so
// the caller can fall back instead of silently storing nothing. The count is
// of VALID rows: poison no longer satisfies the threshold.
function parseFredCsv(csv, id) {
  const pairs = String(csv).trim().split("\n").slice(1).map((l) => l.split(",").map((x) => x.trim()));
  const out = cleanMonthlyRows(pairs, `FRED ${id}`);
  if (out.length < 12) throw new Error(`FRED ${id}: unusable response (${out.length} rows parsed)`);
  return out;
}
// fetchFn/curlFn are injectable for tests (news.js getNews pattern); the
// production call fetchFred(id) is unchanged.
export async function fetchFred(id, fetchFn = fetch, curlFn = null) {
  const url = `https://fred.stlouisfed.org/graph/fredgraph.csv?id=${id}`;
  const fails = [];
  // 1) Node fetch. fred.stlouisfed.org stalls (connection hangs, no response)
  //    from some networks while other hosts work fine, so keep the timeout.
  //    fetchTextCached throws the same `HTTP <status>` on non-2xx as before.
  try {
    return parseFredCsv(await boundedText(url, SOURCE_BODY_CAPS.fredCsv, fetchFn), id);
  } catch (e) { fails.push(`fetch: ${e.message || e}`); }
  // 2) FRED API on api.stlouisfed.org — a different host that stays reachable
  //    when the graph host stalls. Only when the owner set a (free) API key.
  const key = process.env.FRED_API_KEY;
  if (key) {
    try {
      const u = `https://api.stlouisfed.org/fred/series/observations?series_id=${id}&api_key=${encodeURIComponent(key)}&file_type=json`;
      const j = await boundedJson(u, SOURCE_BODY_CAPS.fredApi, fetchFn);
      const observations = Array.isArray(j?.observations) ? j.observations : [];
      const out = cleanMonthlyRows(observations.map((o) => [o?.date, o?.value]), `FRED ${id} api`);
      if (out.length < 12) throw new Error(`unusable response (${out.length} rows)`);
      return out;
    } catch (e) { fails.push(`api: ${e.message || e}`); }
  }
  // 3) curl to the same graph host (IPv4 forced, one retry) as a last resort.
  //    Already bounded by maxBuffer; unchanged.
  try {
    const csv = curlFn
      ? await curlFn(url)
      : await new Promise((res, rej) => execFile("curl", ["-4", "-sL", "-m", "40", "--retry", "1", "-A", UA, url], { maxBuffer: 5e6 }, (e, out) => (e ? rej(e) : res(out))));
    return parseFredCsv(csv, id);
  } catch (e) { fails.push(`curl: exit ${e.code ?? e.message}`); }
  throw new Error(`FRED ${id} unreachable (${fails.join("; ")})`);
}
// Fallback monthly history on a different host: the World Bank Pink Sheet
// series this repo already builds into data/pinksheet.json (same role as the
// FRED path — monthly closes, close-only; never turned into daily OHLC).
// Covers the LME metals + iron ore; uranium is not in the Pink Sheet.
export async function fetchPinksheetMonthly(sym, fetchFn = fetch) {
  const url = process.env.PINKSHEET_URL || "https://raw.githubusercontent.com/obaid08642-ops/goldenprice-backend/main/data/pinksheet.json";
  let j;
  try {
    j = await boundedJson(url, SOURCE_BODY_CAPS.pinksheet, fetchFn);
  } catch (e) {
    // Preserve the historical error shape for HTTP failures; oversize and
    // parse errors propagate as-is (code ERR_RESPONSE_TOO_LARGE intact).
    if (e?.status) { const err = new Error(`pinksheet HTTP ${e.status}`); err.status = e.status; throw err; }
    throw e;
  }
  const pts = j && typeof j === "object" && Array.isArray(j.series?.[sym]) ? j.series[sym] : [];
  return cleanMonthlyRows(pts, `pinksheet ${sym}`);
}
