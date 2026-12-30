// Phase 5 (§5.1/§5.2/§5.4) — the standard data model, the data-status
// taxonomy and the unified price-validation rules, as one pure module so
// the rules are testable without the server (tests/data-quality.test.mjs)
// and shared by every write path and read surface in server.js.
//
// A stored price entry is { price, unit, src, t } where `t` is the epoch-ms
// the value was received AND validated by this server (writes only happen
// through the validated gates, so received == validated; the two are kept
// as separate fields on the API surfaces for the day a source timestamp
// exists). Monthly entries are the one exception: their `t` is the data
// month (see monthly.js), which is exactly why they classify "periodic".
import { BY_SYM } from "./catalog.js";

// Owner rule (2026-12-10): upstream providers are never named in any
// public payload. Internal src tags ("provider:detail") stay in the
// cache/DB for operations; serialisation maps them to neutral values.
// Semantic classes the UI honestly needs (manual / history / monthly /
// derived cross-rate / estimate) are kept — they name no provider.
export function publicSrc(src) {
  const s = String(src || "");
  if (!s) return null;
  if (s === "manual") return "manual";
  if (s.startsWith("history")) return "history";
  if (/pinksheet|monthly/i.test(s)) return "monthly";
  if (s.startsWith("rates-cross")) return "rates-cross";
  if (s.startsWith("estimate")) return "estimate";
  return "radarprice";
}
export function publicEntry(entry) {
  if (!entry) return entry;
  return { ...entry, src: publicSrc(entry.src) };
}

export const DATA_STATUSES = ["real-time", "near-real-time", "delayed", "periodic", "indicative", "derived", "estimated", "unavailable"];

// Staleness windows (single source; server.js imports this) are
// CADENCE-AWARE (Phase 1 data honesty): a live price may only call
// itself near-real-time for 3x its promised refresh interval. The old
// flat 3-day window labelled a gold price frozen Friday 16:00 CT as
// near-real-time / stale:false all weekend and into Monday, and a
// 2.9-day-old stock the same. Now: BTC/ETH (15 s cadence) 60 s,
// GOLD/SILVER/alt-crypto (5 min) 15 min, catalog/energy/forex/index/
// stock (15 min) 45 min, manual-scrape industrials (3 h) 9 h. Past the
// window the status degrades to "delayed" AND stale:true — including
// weekends: a closed market's last close is a delayed price, stated
// as such, never dressed as near-real-time.
// Exceptions keep their own truth: monthly (below), manual admin
// entries (indicative; stale after 48 h, the re-check promise),
// recorded history closes (delayed by class; stale after 3 days),
// derived cross-rates (the FX table is daily: stale after 36 h).
// A monthly point is stamped with the FIRST day of its data month, so
// a flat 45-day window from that stamp flags the newest possible
// value stale weeks before the next average can exist. The 45 days
// are the publication grace AFTER the data month completes, so the
// window runs to month-end + 45 days.
// The stream source tag only ever carries the two majors, so it
// implies their window even where the caller has no symbol at hand.
export const CRYPTO_MAJOR_STALE_MS = 60_000;
const DAY_MS = 24 * 3600 * 1000;
export function staleWindowMs(entry, sym = null) {
  const src = String(entry?.src || "");
  if (sym === "BTC" || sym === "ETH" || src.startsWith("binancews")) return CRYPTO_MAJOR_STALE_MS;
  if (/pinksheet|monthly/i.test(src)) {
    const t = Number(entry?.t);
    if (!Number.isFinite(t) || t <= 0) return 45 * DAY_MS;
    const d = new Date(t);
    const daysInMonth = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
    return (daysInMonth - 1 + 45) * DAY_MS;
  }
  if (src === "manual") return 2 * DAY_MS;
  if (src.startsWith("history")) return 3 * DAY_MS;
  if (src.startsWith("rates-cross")) return 36 * 3600 * 1000;
  const c = sym ? BY_SYM[sym] : null;
  if (c?.monthly) return staleWindowMs({ ...entry, src: "monthly" }, sym);
  const interval = updateIntervalSec(c, src);
  if (interval) return Math.max(3 * interval * 1000, CRYPTO_MAJOR_STALE_MS);
  // Non-catalog tracked symbols (e.g. the USD/EGP table echo): the FX
  // table is a daily source fetched 3x/day, so 36 h is its honesty bound.
  return 36 * 3600 * 1000;
}

// Expected refresh cadence in seconds, by feed class — the intervals the
// loops in server.js actually run on (Yahoo catalog/energy 15 min, silver
// scrape 5 min, industrial scrape 3 h, metals.dev 8 h, FX basket 1–2 h,
// Pink Sheet monthly). `null` where no cadence is promised (manual entry).
export function updateIntervalSec(c, src = "") {
  src = String(src || ""); // a non-string src from a poisoned entry crashed priceModel
  if (!c) return null;
  if (c.monthly || /pinksheet/i.test(src)) return 30 * 24 * 3600;
  if (src.startsWith("binancews") || c.sym === "BTC" || c.sym === "ETH") return 15; // streamed majors publish every 15 s
  if (c.kind === "crypto") return 300;
  if (c.sym === "SILVER") return 300;
  if (c.sym === "GOLD") return 300;
  if (c.manual) return 3 * 3600;
  if (c.kind === "energy") return 900;
  return 900;
}

// §5.2 taxonomy. Order matters: the most specific truth wins. A price is
// NEVER classified real-time/near-real-time when it is stale, monthly,
// manual or carried over from recorded history — the previous UI labelled
// every price "live", which is the defect this taxonomy exists to fix.
// A price is a positive finite number (a numeric string from a JSON
// round-trip is tolerated). Number() coercion alone classified true,
// "" and [] as a live price of 1/0, and negative/zero prices as
// near-real-time — a poisoned cache/DB row must read "unavailable",
// never live. (validatePrice's write gate is a separate lane.)
const validPrice = (p) =>
  (typeof p === "number" || (typeof p === "string" && p.trim() !== "")) &&
  Number.isFinite(Number(p)) && Number(p) > 0;
// A receipt stamp in the future (beyond the 5-minute clock-skew
// allowance validTimestamp grants) is poisoned, not fresh: it read
// "real-time" and stale:false forever, since now - t stayed negative.
const validStamp = (t, now) =>
  (typeof t === "number" || (typeof t === "string" && t.trim() !== "")) &&
  Number.isFinite(Number(t)) && Number(t) > 0 && Number(t) <= now + 5 * 60 * 1000;

export function classifyStatus(entry, c, now = Date.now()) {
  if (!entry || !validPrice(entry.price)) return "unavailable";
  const src = String(entry.src || "");
  if (c?.monthly || /pinksheet|monthly/i.test(src)) return "periodic";
  if (src === "manual") return "indicative";
  if (src.startsWith("history")) return "delayed";
  if (src.startsWith("rates-cross")) {
    // A cross-rate derived from a days-old FX table is delayed, not
    // freshly derived; the stale flag in priceModel says the same.
    return validStamp(entry.t, now) && now - Number(entry.t) <= staleWindowMs(entry, c?.sym) ? "derived" : "delayed";
  }
  if (src.startsWith("estimate")) return "estimated";
  if (!validStamp(entry.t, now) || now - Number(entry.t) > staleWindowMs(entry, c?.sym)) return "delayed";
  if (src.startsWith("binancews")) return "real-time";
  return "near-real-time";
}

export function delayStatus(status) {
  switch (status) {
    case "real-time":
    case "near-real-time":
    case "derived":
      return "none";
    case "delayed":
    case "indicative":
    case "estimated":
      return "delayed";
    case "periodic":
      return "periodic";
    default:
      return "not-applicable";
  }
}

// Exchange status is stated ONLY where a rule is safe: crypto trades
// continuously; monthly benchmarks have no session; exchange-traded
// classes are closed on weekends. Spot FX is NOT "always-open": it
// closes Fri ~17:00–Sun ~17:00 New York and on holidays, and this
// platform keeps no holiday/session calendar, so weekday FX is
// "unknown", never a claim of open (§5.1: stated honestly or not at all).
export function exchangeStatus(entry, c, now = Date.now()) {
  if (!c || !entry) return "unknown";
  if (c.monthly) return "not-applicable";
  if (c.kind === "crypto") return "always-open";
  const day = new Date(now).getUTCDay(); // 0 Sun, 6 Sat
  if (day === 0 || day === 6) return "closed-weekend";
  return "unknown";
}

// The full §5.1 field set for one stored price, as exposed by
// /api/overview and /api/freshness. Fields the platform does not have are
// null, never invented.
export function priceModel(sym, entry, now = Date.now()) {
  const c = BY_SYM[sym];
  const status = classifyStatus(entry, c, now);
  return {
    assetId: sym,
    assetName: c?.name ?? null,
    price: entry?.price ?? null,
    currency: c?.index ? null : c?.nativeCur ?? (entry?.unit === "rate" ? null : "USD"),
    unit: entry?.unit ?? null,
    market: c?.kind ?? null,
    benchmark: null, // upstream benchmark symbology is never exposed (owner rule); field kept for API compatibility
    provider: entry?.src ? "Radar Price" : null, // neutralised (owner rule); field kept for API compatibility
    sourceTimestamp: c?.monthly && entry?.t ? entry.t : null,
    receivedTimestamp: entry?.t ?? null,
    validatedTimestamp: entry?.t ?? null,
    updateIntervalSec: updateIntervalSec(c, entry?.src || ""),
    dataStatus: status,
    delayStatus: delayStatus(status),
    exchangeStatus: exchangeStatus(entry, c, now),
    stale: !validStamp(entry?.t, now) || now - Number(entry.t) > staleWindowMs(entry, sym),
  };
}

// §5.4 unified validation. Returns { ok, reasons } — reasons drawn from the
// plan's check list: missing values, abnormal price jumps, stale data,
// incorrect units, currency mismatches, invalid timestamps, incorrect
// conversion factors (the catalog factor is applied
// before this gate; an out-of-range result is what a wrong factor looks
// like here, and the range check is what catches it). Source outages are
// a monitoring concern (§5.6), not a per-price check.
// `manual` writes (admin entry) are exempt from range/jump rejection —
// the admin is the correction path — but never from the finite check.
// Duplicate records are prevented at the storage layer, not here: a
// repeated report of an unchanged price is fresh data, while
// price_daily upserts ON CONFLICT (symbol, day) and put() keeps exactly
// one history entry per day, so no duplicate record can be stored.
// Effective sanity band for every catalog asset. 101 of 157 entries
// (all crypto/index/stock/forex) carry no catalog min/max, so the old
// range check was a no-op for them and a x1000 micro-cap tick or a
// points-as-currency index value sailed through. Catalog bands win
// where present; otherwise a wide kind band (plausibility, not a
// forecast) plus named majors. The jump gate below is the tight check.
const KIND_BANDS = {
  crypto: [0, 2_000_000], // per coin; micro-prices are >0, majors capped
  index: [10, 500_000], // points
  stock: [0.01, 2_000_000], // native currency (KRW/JPY listings, BRK-class)
  forex: [0.0001, 10_000], // pair rate or DXY points
  precious: [0.1, 100_000], industrial: [0.01, 1_000_000],
  energy: [0.01, 10_000], agri: [0.001, 100_000],
};
const SYM_BANDS = {
  BTC: [1_000, 2_000_000], ETH: [50, 100_000],
  FX_USD_EGP: [5, 500], SLX: [0, 1_000],
};
export function effectiveRange(c, sym = null) {
  if (c && c.min != null && c.max != null) return [c.min, c.max];
  if (sym && SYM_BANDS[sym]) return SYM_BANDS[sym];
  if (c?.sym && SYM_BANDS[c.sym]) return SYM_BANDS[c.sym];
  return c ? KIND_BANDS[c.kind] ?? null : null;
}
// Jump threshold by class: a >10% FX-pair move between polls, or >20%
// on flagship/energy, is a bad tick until proven; crypto/index/stock
// gaps of 30% happen on real news, so they get the wider gate (still
// agreement-gated in evaluateWrite below).
export function maxJumpFor(c, sym = null) {
  if (!c) return sym === "FX_USD_EGP" ? 0.1 : 0.5;
  if (c.kind === "forex") return 0.1;
  if (c.kind === "energy" || c.kind === "precious") return 0.2;
  return 0.3;
}

export function validatePrice(c, value, { prev = null, src = "", unit = null, maxJump = null, sym = null } = {}) {
  const reasons = [];
  const v = Number(value);
  if (value == null || value === "" || typeof value === "boolean" || !Number.isFinite(v)) reasons.push("missing-or-non-numeric");
  else if (v <= 0) reasons.push("non-positive");
  if (reasons.length) return { ok: false, reasons };
  if (src !== "manual") {
    const band = effectiveRange(c, sym ?? c?.sym);
    if (band && (v < band[0] || v > band[1])) reasons.push("out-of-range");
    if (c) {
      const expectedUnit = c.kind === "forex" ? "rate" : c.index ? "points" : c.nativeCur ? c.nativeCur.toLowerCase() : "usd";
      if (unit != null && unit !== expectedUnit) reasons.push("unit-mismatch");
    }
    const jump = maxJump ?? maxJumpFor(c, sym ?? c?.sym);
    if (prev && Number(prev.price) > 0 && prev.src !== "manual" && Math.abs(v - prev.price) / prev.price > jump) reasons.push("abnormal-jump");
  }
  return { ok: reasons.length === 0, reasons };
}

// Unified write gate (Phase 1): EVERY feed path ends in server.js
// put(), so the gate lives here and put() consults it — direct-put
// paths (crypto majors/alts, streamed majors, energy, legacy FX
// pairs, SLX) get the same range+jump protection putCatalog always
// had. A jump candidate is HELD, not published and not forgotten:
// it is accepted only after 3 reports AGREEING within 2% of each
// other (the old counter accepted the 3rd report whatever its value,
// so 100 -> 140 -> 190 -> 260 ratcheted +160% in with no two reports
// agreeing). A disagreeing candidate restarts the count. Pending
// candidates expire after 6 h so a stale hold cannot bless a later
// unrelated tick. Manual/forced writes bypass (admin correction
// path). A prev older than 30 days does not jump-gate: after a month
// dark the level may legitimately be a new regime (range still gates).
export const JUMP_AGREEMENTS_REQUIRED = 3;
export const JUMP_AGREE_TOLERANCE = 0.02;
export const JUMP_PENDING_TTL_MS = 6 * 3600 * 1000;
export function evaluateWrite({ c = null, sym = null, value, unit = null, src = "", prev = null, pending = null, now = Date.now(), maxJump = null, force = false } = {}) {
  if (force || src === "manual") return { action: "accept", reasons: [], pending: null };
  const verdict = validatePrice(c, value, { prev, src, unit, maxJump, sym });
  const hard = verdict.reasons.filter((r) => r !== "abnormal-jump");
  if (hard.length) return { action: "reject", reasons: hard, pending };
  if (!verdict.reasons.includes("abnormal-jump")) return { action: "accept", reasons: [], pending: null };
  if (prev && Number(prev.t) > 0 && now - Number(prev.t) > 30 * DAY_MS) {
    return { action: "accept", reasons: [], pending: null };
  }
  const v = Number(value);
  const live = pending && now - pending.lastAt <= JUMP_PENDING_TTL_MS ? pending : null;
  const agrees = live && Math.abs(v - live.value) / live.value <= JUMP_AGREE_TOLERANCE;
  const next = agrees
    ? { value: v, count: live.count + 1, firstAt: live.firstAt, lastAt: now }
    : { value: v, count: 1, firstAt: now, lastAt: now };
  if (next.count >= JUMP_AGREEMENTS_REQUIRED) return { action: "accept", reasons: [], pending: null, confirmedJump: true };
  return { action: "hold", reasons: ["abnormal-jump"], pending: next };
}

// Timestamp sanity for any externally supplied timestamp (history
// backfill rows, monthly data points): a real timestamp is a finite epoch
// ms not in the future (beyond a 5-minute clock-skew allowance) and not
// before 1990-01-01.
export function validTimestamp(t, now = Date.now()) {
  const v = Number(t);
  return Number.isFinite(v) && v >= Date.UTC(1990, 0, 1) && v <= now + 5 * 60 * 1000;
}
