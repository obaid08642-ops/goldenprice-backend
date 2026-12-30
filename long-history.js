// Phase 7 slice D — long-history (up to 10 years where data exists),
// historical lookup by date, CSV export and the admin data-quality
// report. Pure functions over daily rows {date, value, open, high, low,
// src} so every rule is testable without the server/DB.
//
// Honesty rules (owner law): coverage is stated from the rows that
// actually exist, never from the requested window; gaps are listed,
// never interpolated; a date lookup returns the last close ON OR
// BEFORE the date with the distance stated, never a future row and
// never a fabricated exact-day value.

export const MAX_HISTORY_YEARS = 10;
const DAY = 86400000;
const iso = (t) => new Date(t).toISOString().slice(0, 10);
export const isIsoDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || "")) && !Number.isNaN(Date.parse(s + "T00:00:00Z")) && iso(Date.parse(s + "T00:00:00Z")) === s;

// Normalise + sort + dedupe (last row wins per day), dropping invalid
// rows but COUNTING them so quality reporting can see the damage.
export function cleanRows(rows) {
  const byDay = new Map();
  let invalid = 0, duplicates = 0;
  for (const r of rows || []) {
    const date = String(r?.date || "").slice(0, 10);
    const value = Number(r?.value ?? r?.close);
    if (!isIsoDate(date) || !Number.isFinite(value) || value <= 0) { invalid++; continue; }
    if (byDay.has(date)) duplicates++;
    const num = (x) => (Number.isFinite(Number(x)) && Number(x) > 0 ? Number(x) : null);
    byDay.set(date, { date, value, open: num(r.open), high: num(r.high), low: num(r.low), src: r.src ?? null });
  }
  return { rows: [...byDay.values()].sort((a, b) => (a.date < b.date ? -1 : 1)), invalid, duplicates };
}

// Requested window: ?years=1|5|10|max (capped at 10y of daily data —
// older than that is not promised) or explicit from/to. Returns
// {from, to, years} ISO dates; invalid input throws RangeError with a
// client-safe message.
export function parseWindow(query = {}, now = Date.now()) {
  const today = iso(now);
  let to = query.to ? String(query.to) : today;
  if (!isIsoDate(to)) throw new RangeError("to must be YYYY-MM-DD");
  if (to > today) to = today;
  let from;
  if (query.from) {
    from = String(query.from);
    if (!isIsoDate(from)) throw new RangeError("from must be YYYY-MM-DD");
  } else {
    const y = query.years == null ? MAX_HISTORY_YEARS : query.years === "max" ? MAX_HISTORY_YEARS : Number(query.years);
    if (!Number.isFinite(y) || y <= 0) throw new RangeError("years must be a positive number or max");
    const years = Math.min(y, MAX_HISTORY_YEARS);
    from = iso(Date.parse(to + "T00:00:00Z") - Math.round(years * 365.25) * DAY);
    if (from > to) from = to;
    return { from, to, years };
  }
  if (from > to) throw new RangeError("from must be on or before to");
  const spanYears = (Date.parse(to) - Date.parse(from)) / (365.25 * DAY);
  if (spanYears > MAX_HISTORY_YEARS + 0.02) throw new RangeError(`window exceeds ${MAX_HISTORY_YEARS} years`);
  return { from, to, years: Number(spanYears.toFixed(2)) };
}

export function filterWindow(rows, { from, to }) {
  return rows.filter((r) => r.date >= from && r.date <= to);
}

// Downsample for long ranges: weekly/monthly keep the LAST close of
// each bucket (a real recorded close, never an average dressed as a
// price) and state the bucket in `period`.
export function downsample(rows, interval = "daily") {
  if (interval === "daily") return rows;
  if (interval !== "weekly" && interval !== "monthly") throw new RangeError("interval must be daily, weekly or monthly");
  const buckets = new Map();
  for (const r of rows) {
    let key;
    if (interval === "monthly") key = r.date.slice(0, 7);
    else { const t = Date.parse(r.date + "T00:00:00Z"); const dow = (new Date(t).getUTCDay() + 6) % 7; key = iso(t - dow * DAY); }
    const prev = buckets.get(key);
    buckets.set(key, {
      date: r.date, period: key, value: r.value, src: r.src,
      open: prev?.open ?? r.open, high: Math.max(prev?.high ?? -Infinity, r.high ?? r.value),
      low: Math.min(prev?.low ?? Infinity, r.low ?? r.value), days: (prev?.days || 0) + 1,
    });
  }
  return [...buckets.values()];
}

// Coverage truth for a row set: actual span, gaps > gapDays listed
// (capped), largest gap, flat-candle share (open=high=low=close —
// close-only backfill fingerprint), invalid/duplicate counts.
export function summarize(rows, { invalid = 0, duplicates = 0, gapDays = 14, now = Date.now() } = {}) {
  if (!rows.length) return { points: 0, firstDay: null, lastDay: null, spanYears: 0, gaps: [], gapCount: 0, largestGapDays: 0, flatShare: null, invalid, duplicates, lastAgeDays: null };
  const gaps = [];
  let largest = 0;
  for (let i = 1; i < rows.length; i++) {
    const span = Math.round((Date.parse(rows[i].date) - Date.parse(rows[i - 1].date)) / DAY);
    if (span > largest) largest = span;
    if (span > gapDays) gaps.push({ from: rows[i - 1].date, to: rows[i].date, days: span });
  }
  const withOhlc = rows.filter((r) => r.open != null && r.high != null && r.low != null);
  const flat = withOhlc.filter((r) => r.open === r.high && r.high === r.low && r.low === r.value).length;
  return {
    points: rows.length,
    firstDay: rows[0].date, lastDay: rows[rows.length - 1].date,
    spanYears: Number(((Date.parse(rows[rows.length - 1].date) - Date.parse(rows[0].date)) / (365.25 * DAY)).toFixed(2)),
    gaps: gaps.slice(0, 50), gapCount: gaps.length, largestGapDays: largest,
    flatShare: withOhlc.length ? Number((flat / withOhlc.length).toFixed(4)) : null,
    invalid, duplicates,
    lastAgeDays: Math.max(0, Math.round((now - Date.parse(rows[rows.length - 1].date + "T00:00:00Z")) / DAY)),
  };
}

// Historical lookup: exact day if recorded, else last close before it
// with daysBefore stated; null before the first recorded day.
export function lookupOnDate(rows, date) {
  if (!isIsoDate(date)) throw new RangeError("date must be YYYY-MM-DD");
  let best = null;
  for (const r of rows) { if (r.date <= date) best = r; else break; }
  if (!best) return null;
  return { ...best, requestedDate: date, exact: best.date === date, daysBefore: Math.round((Date.parse(date) - Date.parse(best.date)) / DAY) };
}

const csvCell = (v) => {
  if (v == null) return "";
  const s = String(v);
  return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
};
export function toCsv(rows, symbol) {
  const lines = ["symbol,date,open,high,low,close,source"];
  for (const r of rows) lines.push([symbol, r.date, r.open ?? "", r.high ?? "", r.low ?? "", r.value, r.src ?? ""].map(csvCell).join(","));
  return lines.join("\n") + "\n";
}

// Admin data-quality classification per symbol from summarize() output
// + catalog expectation. Grades are about HISTORY depth/freshness,
// stated with reasons — never a single opaque score.
export function qualityGrade(summary, { monthly = false } = {}) {
  const reasons = [];
  if (!summary.points) return { grade: "missing", reasons: ["no daily rows stored"] };
  const staleLimit = monthly ? 75 : 7;
  if (summary.lastAgeDays > staleLimit) reasons.push(`last row ${summary.lastAgeDays}d old (limit ${staleLimit}d)`);
  if (summary.gapCount) reasons.push(`${summary.gapCount} gap(s) >14d, largest ${summary.largestGapDays}d`);
  if (summary.invalid) reasons.push(`${summary.invalid} invalid row(s) dropped`);
  if (summary.flatShare != null && summary.flatShare > 0.5) reasons.push(`${Math.round(summary.flatShare * 100)}% flat candles (close-only backfill)`);
  let grade = "good";
  if (summary.lastAgeDays > staleLimit * 4 || summary.spanYears < 0.1) grade = "poor";
  else if (reasons.length) grade = "fair";
  if (summary.spanYears >= 9.5 && grade === "good") grade = "excellent-10y";
  return { grade, reasons };
}

export function qualityReport(entries) {
  // entries: [{symbol, summary, monthly}]
  const rows = entries.map((e) => ({ symbol: e.symbol, ...e.summary, ...qualityGrade(e.summary, e) }));
  const byGrade = {};
  for (const r of rows) byGrade[r.grade] = (byGrade[r.grade] || 0) + 1;
  return {
    symbols: rows.length, byGrade,
    with10y: rows.filter((r) => r.spanYears >= 9.5).length,
    with5y: rows.filter((r) => r.spanYears >= 4.9).length,
    attention: rows.filter((r) => r.grade === "poor" || r.grade === "missing"),
    rows: rows.sort((a, b) => a.spanYears - b.spanYears),
  };
}
