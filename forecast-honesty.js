// Forecast-surface honesty (Phase 1): horizons expire, medians do not
// mix horizons.
//
// The gold forecast page computed one "median bank target" over all
// five tracked targets — Q4-average, H2, end-2026 and end-2027 mixed
// — a number no horizon owns, and kept computing implied upside for
// horizons already in the past (end-2026 targets shown as future
// upside in January 2027). Rules here, shared by the web page and
// /api/forecasts:
//   - every horizonKey has an end date; past it the entry is expired
//     and is never presented as a future target or in implied upside
//   - an unknown/unparseable horizon is treated as expired (cannot
//     claim a future we cannot date)
//   - median/dispersion are computed per horizon group only; the
//     headline summary is the largest current group (ties: earliest
//     horizon end), labelled with its horizon by the caller
//   - the median of an even count is the mean of the middle two,
//     not the upper element

export function horizonEndMs(horizonKey) {
  const k = String(horizonKey || "").toLowerCase().replace(/[^a-z0-9]/g, "");
  let m = k.match(/^end(\d{4})$/);
  if (m) return Date.UTC(Number(m[1]), 11, 31, 23, 59, 59);
  m = k.match(/^q([1-4])(\d{4})$/);
  if (m) return Date.UTC(Number(m[2]), Number(m[1]) * 3, 0, 23, 59, 59); // last day of quarter
  m = k.match(/^h([12])(\d{4})$/);
  if (m) return m[1] === "1" ? Date.UTC(Number(m[2]), 5, 30, 23, 59, 59) : Date.UTC(Number(m[2]), 11, 31, 23, 59, 59);
  m = k.match(/^(\d{4})$/);
  if (m) return Date.UTC(Number(m[1]), 11, 31, 23, 59, 59);
  return null;
}

export function isExpiredForecast(entry, now = Date.now()) {
  const end = horizonEndMs(entry?.horizonKey);
  return end == null || now > end;
}

export function partitionForecasts(entries, now = Date.now()) {
  const current = [], expired = [];
  for (const e of Array.isArray(entries) ? entries : []) {
    (isExpiredForecast(e, now) ? expired : current).push(e);
  }
  return { current, expired };
}

export function medianOf(values) {
  const v = (Array.isArray(values) ? values : []).filter((x) => typeof x === "number" && Number.isFinite(x)).sort((a, b) => a - b);
  if (!v.length) return null;
  const mid = Math.floor(v.length / 2);
  return v.length % 2 ? v[mid] : (v[mid - 1] + v[mid]) / 2;
}

// Per-horizon groups over CURRENT entries only, plus the headline
// group. Dispersion is (high-low)/median within that one horizon.
export function forecastSummary(entries, now = Date.now()) {
  const { current, expired } = partitionForecasts(entries, now);
  const groups = new Map();
  for (const e of current) {
    if (typeof e?.targetUSD !== "number" || !Number.isFinite(e.targetUSD)) continue;
    if (!groups.has(e.horizonKey)) groups.set(e.horizonKey, []);
    groups.get(e.horizonKey).push(e.targetUSD);
  }
  const byHorizon = [...groups.entries()].map(([horizonKey, targets]) => {
    const median = medianOf(targets);
    const low = Math.min(...targets), high = Math.max(...targets);
    return {
      horizonKey, count: targets.length, median, low, high,
      dispersionPct: targets.length > 1 && median ? ((high - low) / median) * 100 : null,
      horizonEndMs: horizonEndMs(horizonKey),
    };
  }).sort((a, b) => b.count - a.count || a.horizonEndMs - b.horizonEndMs);
  return { current, expired, byHorizon, headline: byHorizon[0] ?? null };
}
