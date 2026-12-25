// Multi-source price fetching for the parallel backend — source SLOTS, not
// named providers (owner rule: upstream names never appear anywhere).
// Each asset class gets >=2 independent slots. Strategies:
//  - "alternating": round-robin primary, fail over to next slot on error/
//    stale/invalid (spreads quota, one subrequest in the happy path).
//  - "parallel-race": all slots at once, first VALID answer wins (lowest
//    latency, costs N subrequests — Workers Paid allows 10,000/invocation,
//    Free only 50, so race is Paid-only for wide fan-outs).
//  - "parallel-quorum": all slots, require >=2 valid answers agreeing
//    within tolerance, return the median (strongest anti-mixup/anti-glitch;
//    disagreement beyond tolerance = reject all, keep last good, alarm).
// A quote is valid only if: symbol echoes exactly the requested symbol
// (anti-mixup), price is finite > 0, and age <= maxAgeSec for its class.
import { SYMBOLS, KIND_OF } from "./catalog-symbols.js";
import { FEED } from "./feed-symbols.js";

// Cadence classes from live /api/freshness (2026-12-25): BTC/ETH 15s,
// crypto 300s, most 900s, industrial 10,800s, monthly periodic.
export const CLASS_CADENCE_SEC = {
  majors: 15, crypto: 300, precious: 300, energy: 900, industrial: 10800,
  agri: 900, index: 900, stock: 900, forex: 900,
};
export function cadenceOf(sym) {
  if (sym === "BTC" || sym === "ETH") return CLASS_CADENCE_SEC.majors;
  // Monthly series and manual industrial pages have no live tick: their
  // cadence is the publication period, not the kind class (a monthly point
  // would otherwise always read "stale" against a 900s class).
  const feed = FEED[sym];
  if (feed?.monthly) return 35 * 86400;
  if (feed?.manual) return 2 * 86400;
  return CLASS_CADENCE_SEC[KIND_OF.get(sym)] ?? 900;
}
// Slot assignment per kind: two independent slots minimum everywhere;
// majors/crypto get three (they move fastest and are most quoted).
export function slotsFor(sym) {
  const kind = KIND_OF.get(sym);
  if (!kind) return null;
  if (sym === "BTC" || sym === "ETH" || kind === "crypto") return ["slot-a", "slot-b", "slot-c"];
  return ["slot-a", "slot-b"];
}

export function validateQuote(sym, q, nowMs = Date.now()) {
  if (!q || q.symbol !== sym) return { ok: false, reason: "symbol-mismatch" };
  if (!Number.isFinite(q.price) || q.price <= 0) return { ok: false, reason: "bad-price" };
  const maxAgeMs = cadenceOf(sym) * 2 * 1000; // stale = older than 2 cadences
  if (!Number.isFinite(q.ts) || nowMs - q.ts > maxAgeMs) return { ok: false, reason: "stale" };
  if (q.ts - nowMs > 5 * 60 * 1000) return { ok: false, reason: "future-ts" };
  return { ok: true };
}

// Adapter failure codes allowed into attempt records (public-safe: no URLs,
// hosts, provider names or key material ever ride along in a reason).
export const REASON_CODES = new Set([
  "slot-not-configured", "key-missing", "config-invalid", "timeout",
  "http-429", "http-5xx", "http-4xx", "network-error", "parse-fail",
  "symbol-mismatch", "out-of-range", "body-too-large", "not-applicable", "rate-missing",
]);
const rrState = new Map(); // per-symbol round-robin cursor (isolate-local)
export async function fetchAsset(sym, { strategy = "alternating", fetchSlot, nowMs = Date.now(), tolerancePct = 0.5 } = {}) {
  if (!SYMBOLS.has(sym)) return { ok: false, symbol: sym, reason: "unknown-symbol", attempts: [] };
  if (!Number.isFinite(tolerancePct) || tolerancePct < 0) return { ok: false, symbol: sym, reason: "bad-tolerance", attempts: [] };
  const slots = slotsFor(sym);
  const attempts = [];
  const trySlot = async (slot) => {
    try {
      const q = await fetchSlot(slot, sym);
      const v = validateQuote(sym, q, nowMs);
      attempts.push({ slot, ok: v.ok, reason: v.reason || null });
      return v.ok ? { slot, ...q } : null;
    } catch (e) {
      attempts.push({ slot, ok: false, reason: REASON_CODES.has(e?.code) ? e.code : "fetch-error" });
      return null;
    }
  };

  if (strategy === "alternating") {
    const start = (rrState.get(sym) || 0) % slots.length;
    rrState.set(sym, start + 1);
    for (let i = 0; i < slots.length; i++) {
      const got = await trySlot(slots[(start + i) % slots.length]);
      if (got) return { ok: true, symbol: sym, price: got.price, ts: got.ts, sourceSlot: got.slot, strategy, attempts };
    }
    return { ok: false, symbol: sym, reason: "all-slots-failed", attempts };
  }

  if (strategy === "parallel-race") {
    // First VALID answer wins; slower slots are abandoned, not awaited
    // (their fetches still finish in the background and are discarded).
    const got = await new Promise((resolve) => {
      let settled = 0;
      for (const slot of slots) {
        trySlot(slot).then((r) => {
          settled++;
          if (r) resolve(r);
          else if (settled === slots.length) resolve(null);
        });
      }
    });
    if (!got) return { ok: false, symbol: sym, reason: "all-slots-failed", attempts };
    return { ok: true, symbol: sym, price: got.price, ts: got.ts, sourceSlot: got.slot, strategy, attempts: [...attempts] };
  }

  if (strategy === "parallel-quorum") {
    const results = (await Promise.all(slots.map(trySlot))).filter(Boolean);
    if (!results.length) return { ok: false, symbol: sym, reason: "all-slots-failed", attempts };
    if (results.length < 2) return { ok: false, symbol: sym, reason: "quorum-not-met", attempts };
    const prices = results.map((r) => r.price).sort((a, b) => a - b);
    const mid = Math.floor(prices.length / 2);
    const median = prices.length % 2 ? prices[mid] : (prices[mid - 1] + prices[mid]) / 2;
    const spreadPct = ((prices[prices.length - 1] - prices[0]) / median) * 100;
    if (spreadPct > tolerancePct) {
      return { ok: false, symbol: sym, reason: "source-disagreement", spreadPct, attempts };
    }
    return { ok: true, symbol: sym, price: median, ts: Math.max(...results.map((r) => r.ts)), sourceSlot: "quorum:" + results.map((r) => r.slot).join("+"), strategy, spreadPct, attempts };
  }
  return { ok: false, symbol: sym, reason: "unknown-strategy", attempts };
}

// Whole-catalog sweep plan: subrequest + DB-op accounting per strategy.
// One batched DB write per sweep-minute = 43,200 ops/month (see load model);
// per-asset writes would be 6,782,400 — never do that.
export function sweepPlan(strategy) {
  let subrequests = 0;
  for (const sym of SYMBOLS) {
    subrequests += strategy === "alternating" ? 1 : slotsFor(sym).length;
  }
  return { assets: SYMBOLS.size, strategy, subrequestsPerSweep: subrequests, dbOpsPerMonthBatched: 43_200 };
}
