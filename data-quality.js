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

// Staleness windows (single source; server.js imports this): everything
// else is stale after 3 days. A monthly point is stamped with the FIRST
// day of its data month, so a flat 45-day window from that stamp flags
// the newest possible value stale from ~16 December for November data —
// weeks before a December average can even exist. The 45 days are the
// publication grace AFTER the data month completes, so the window runs
// to month-end + 45 days. (The public /status page applies a stricter
// 15-minute "fresh" display rule; that is a display rule, not the
// data-status taxonomy.)
// BTC/ETH are advertised on a 15-second cadence, so their honesty window
// is 60 seconds — the flat 3-day window below reported a 21–26 minute
// freeze as stale:false / "real-time" (measured live 2026-12-24). The
// stream source tag only ever carries the two majors, so it implies the
// same window even where the caller has no symbol at hand.
export const CRYPTO_MAJOR_STALE_MS = 60_000;
export function staleWindowMs(entry, sym = null) {
  if (sym === "BTC" || sym === "ETH" || String(entry?.src || "").startsWith("binancews")) return CRYPTO_MAJOR_STALE_MS;
  if (!/pinksheet|monthly/i.test(entry?.src || "")) return 3 * 24 * 3600 * 1000;
  const t = Number(entry?.t);
  if (!Number.isFinite(t) || t <= 0) return 45 * 24 * 3600 * 1000;
  const d = new Date(t);
  const daysInMonth = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  return (daysInMonth - 1 + 45) * 24 * 3600 * 1000;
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
  if (src.startsWith("rates-cross")) return "derived";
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

// Exchange status is stated ONLY where a rule is safe: crypto and spot FX
// trade continuously; monthly benchmarks have no session; exchange-traded
// classes are closed on weekends. Everything else is "unknown" — this
// platform keeps no holiday calendar, so it never claims "open" (§5.1:
// exchange status "where relevant", stated honestly or not at all).
export function exchangeStatus(entry, c, now = Date.now()) {
  if (!c || !entry) return "unknown";
  if (c.monthly) return "not-applicable";
  if (c.kind === "crypto") return "always-open";
  const day = new Date(now).getUTCDay(); // 0 Sun, 6 Sat
  if (day === 0 || day === 6) return "closed-weekend";
  if (c.kind === "forex") return "always-open";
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
export function validatePrice(c, value, { prev = null, src = "", unit = null, maxJump = 0.3 } = {}) {
  const reasons = [];
  const v = Number(value);
  if (value == null || value === "" || !Number.isFinite(v)) reasons.push("missing-or-non-numeric");
  if (reasons.length) return { ok: false, reasons };
  if (src !== "manual" && c) {
    if (c.min != null && (v < c.min || v > c.max)) reasons.push("out-of-range");
    const expectedUnit = c.kind === "forex" ? "rate" : c.index ? "points" : c.nativeCur ? c.nativeCur.toLowerCase() : "usd";
    if (unit != null && unit !== expectedUnit) reasons.push("unit-mismatch");
    if (prev && prev.price != null && prev.src !== "manual" && Math.abs(v - prev.price) / prev.price > maxJump) reasons.push("abnormal-jump");
  }
  return { ok: reasons.length === 0, reasons };
}

// Timestamp sanity for any externally supplied timestamp (history
// backfill rows, monthly data points): a real timestamp is a finite epoch
// ms not in the future (beyond a 5-minute clock-skew allowance) and not
// before 1990-01-01.
export function validTimestamp(t, now = Date.now()) {
  const v = Number(t);
  return Number.isFinite(v) && v >= Date.UTC(1990, 0, 1) && v <= now + 5 * 60 * 1000;
}
