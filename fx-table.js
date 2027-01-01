// FX rate-table acceptance gate (Phase 1 data honesty).
//
// The table multiplies into every local price and the paid API, yet it
// used to be published on shape alone (EUR+EGP present, >100 keys) and
// cross-checked only afterwards, alarm-only. A corrupt EGP=480 instead
// of 48 would have priced a 24K gram at 69,446 instead of 6,945 EGP
// everywhere until the next fetch. Now a candidate table is validated
// BEFORE it can replace the last good one:
//   - shape: object, >100 currencies, EUR+EGP present, USD == 1
//   - every rate a real number (no strings/booleans), finite, >0,
//     inside a wide plausibility band
//   - pegged currencies inside 1% of their peg reference, always
//   - deviation vs the previous accepted table: >20% on any currency
//     (10% on majors) HOLDS the table. A held table is not lost: if a
//     second source (or the next fetch) agrees with it within 1% on
//     the deviating legs, the move is real (e.g. a devaluation) and
//     the confirming table is accepted — see fxTablesAgree.
//   - coverage: losing >10% of the previous currencies holds the table
// The caller keeps serving the last good table while a candidate is
// held, and stamps the table with the SOURCE's own update time, never
// the fetch time (a day-old daily table must not read fresh).

export const FX_PEG_REFERENCE = { SAR: 3.75, AED: 3.6725, KWD: 0.3094 };
const FX_MAJORS = new Set(["EUR", "GBP", "JPY", "CHF", "CAD", "AUD", "CNY", "EGP"]);
const RATE_MIN = 0.0001; // strongest currency per USD is ~0.31 (KWD)
const RATE_MAX = 100_000_000; // IRR crossed 1e6/USD in 2026; a 1e6 cap rejected the whole table
const FX_CRITICAL = new Set(["USD", "EUR", "EGP"]); // a bad critical rate holds the table

export function validateFxTable(candidate, previous = null) {
  const reasons = [];
  const breaches = [];
  const dropped = [];
  if (!candidate || typeof candidate !== "object" || Array.isArray(candidate)) {
    return { ok: false, rates: null, reasons: ["not-an-object"], breaches, dropped };
  }
  const keys = Object.keys(candidate);
  if (keys.length <= 100) reasons.push(`too-few-currencies:${keys.length}`);
  for (const must of ["EUR", "EGP"]) if (!(must in candidate)) reasons.push(`missing:${must}`);
  const rates = {};
  // One corrupt/odd currency must not kill the whole 166-currency table
  // (live 2026-12-31: IRR > 1e6 made every source fail the gate and
  // /api/rates sat at 503, breaking Pages builds). Non-critical bad
  // entries are dropped and reported; critical ones still hold.
  for (const [cur, raw] of Object.entries(candidate)) {
    const bad = !/^[A-Z]{3}$/.test(cur) ? `bad-code:${cur}`
      : (typeof raw !== "number" || !Number.isFinite(raw) || raw <= 0) ? `bad-rate:${cur}`
      : (raw < RATE_MIN || raw > RATE_MAX) ? `out-of-band:${cur}` : null;
    if (bad) { (FX_CRITICAL.has(cur) ? reasons : dropped).push(bad); continue; }
    rates[cur] = raw;
  }
  if (keys.length && dropped.length / keys.length > 0.1) reasons.push(`too-many-dropped:${dropped.length}/${keys.length}`);
  if (rates.USD != null && Math.abs(rates.USD - 1) > 1e-9) reasons.push("usd-not-one");
  rates.USD = 1;
  for (const [cur, peg] of Object.entries(FX_PEG_REFERENCE)) {
    if (rates[cur] != null && Math.abs(rates[cur] - peg) / peg > 0.01) {
      breaches.push({ cur, rate: rates[cur], reference: peg, devPct: ((rates[cur] - peg) / peg) * 100, kind: "peg" });
    }
  }
  if (previous && typeof previous === "object") {
    const prevKeys = Object.keys(previous).filter((k) => /^[A-Z]{3}$/.test(k));
    const lost = prevKeys.filter((k) => !(k in rates));
    if (prevKeys.length && lost.length / prevKeys.length > 0.1) {
      reasons.push(`coverage-loss:${lost.length}/${prevKeys.length}`);
    }
    for (const cur of Object.keys(rates)) {
      const prev = previous[cur];
      if (typeof prev !== "number" || !(prev > 0) || cur === "USD") continue;
      const dev = Math.abs(rates[cur] - prev) / prev;
      const limit = FX_MAJORS.has(cur) ? 0.1 : 0.2;
      if (dev > limit) breaches.push({ cur, rate: rates[cur], reference: prev, devPct: ((rates[cur] - prev) / prev) * 100, kind: "deviation" });
    }
  }
  const ok = reasons.length === 0 && breaches.length === 0;
  return { ok, rates: reasons.length ? null : rates, reasons, breaches, dropped };
}

// Two tables agree when every currency present in both is within 1% —
// the confirmation test for a held (deviating) table. Peg breaches
// never confirm: a peg break needs a human, not a second feed echo.
export function fxTablesAgree(a, b, tolerance = 0.01) {
  if (!a || !b) return false;
  let compared = 0;
  for (const cur of Object.keys(a)) {
    if (typeof b[cur] !== "number" || !(b[cur] > 0)) continue;
    compared++;
    if (Math.abs(a[cur] - b[cur]) / b[cur] > tolerance) return false;
  }
  return compared > 100;
}

// Source timestamp extraction, generic over the daily-table payload
// shapes: unix seconds fields or an ISO date. Returns epoch ms or
// null; a future stamp beyond clock skew is rejected, not trusted.
export function fxSourceUpdatedAt(payload, now = Date.now()) {
  if (!payload || typeof payload !== "object") return null;
  for (const k of ["time_last_update_unix", "time_last_updated", "timestamp", "updated_at"]) {
    const v = payload[k];
    if (typeof v === "number" && Number.isFinite(v) && v > 0) {
      const ms = v < 1e12 ? v * 1000 : v;
      if (ms <= now + 5 * 60 * 1000 && ms >= Date.UTC(2020, 0, 1)) return ms;
    }
    if (typeof v === "string" && v.trim()) {
      const ms = Date.parse(v);
      if (Number.isFinite(ms) && ms <= now + 5 * 60 * 1000 && ms >= Date.UTC(2020, 0, 1)) return ms;
    }
  }
  if (typeof payload.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(payload.date)) {
    const ms = Date.parse(`${payload.date}T00:00:00Z`);
    if (Number.isFinite(ms) && ms <= now + 5 * 60 * 1000) return ms;
  }
  return null;
}

// Public FX health (2027-01-02): the table is a DAILY source, so its
// source stamp (`updated`) is routinely 12–24 h old on a perfectly
// healthy fetch — the old health rule degraded on source age > 6 h,
// i.e. almost always, masking real outages. Degraded now means exactly
// one of: no accepted table, no accepted fetch for > 12 h (fetches /
// gate failing — same bound the freshness monitor alarms on), or a
// source table > 36 h old (a daily table that missed a whole cycle).
// `ageSec` keeps its long-standing meaning (source age) for existing
// consumers; received/source ages are also stated separately. A
// missing receivedAt (pre-field restored table) cannot prove a recent
// accepted fetch, so it degrades rather than reading fresh.
export const FX_RECEIVED_MAX_AGE_SEC = 12 * 3600;
export const FX_SOURCE_MAX_AGE_SEC = 36 * 3600;

export function fxHealthState(ratesState, now = Date.now()) {
  const ageOf = (stamp) => (typeof stamp === "number" && Number.isFinite(stamp) && stamp > 0
    ? Math.max(0, Math.round((now - stamp) / 1000)) : null);
  const sourceAgeSec = ageOf(ratesState?.updated);
  const receivedAgeSec = ageOf(ratesState?.receivedAt);
  const ready = !!ratesState?.updated;
  const degraded = !ready
    || receivedAgeSec == null || receivedAgeSec > FX_RECEIVED_MAX_AGE_SEC
    || sourceAgeSec == null || sourceAgeSec > FX_SOURCE_MAX_AGE_SEC;
  return {
    ready,
    ageSec: sourceAgeSec,
    sourceAgeSec,
    receivedAgeSec,
    currencies: Object.keys(ratesState?.rates || {}).length,
    degraded,
  };
}
