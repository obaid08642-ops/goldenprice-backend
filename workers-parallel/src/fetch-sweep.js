// Scheduled multi-source sweep over the catalog (Workers cron).
//
// NOT production-enabled: scheduledFeed() is a no-op unless the owner sets
// FEED_SWEEP_ENABLED="1" AND configures FEED_SLOTS_JSON (src/adapters.js).
// This slice persists nothing (no KV/D1/DB binding yet): last-run and
// last-good state are isolate-local, results are returned/logged as counts.
// Persistence + serving from the sweep is the next slice, deliberately.
//
// Strategy defaults: quorum (reject disagreement > tolerance, default
// 0.5%) where independent live slots realistically agree tick-for-tick —
// majors, crypto, precious, forex, energy. Alternating (rotate + fail
// over) for index/stock/agri/industrial/monthly, where delayed/monthly
// second slots would make a 0.5% quorum reject healthy data; owners can
// override per kind via FEED_STRATEGY_JSON / FEED_TOLERANCE_JSON, or
// globally via FEED_STRATEGY / FEED_TOLERANCE_PCT.
import { SYMBOLS, KIND_OF } from "./catalog-symbols.js";
import { FEED } from "./feed-symbols.js";
import { fetchAsset, cadenceOf } from "./sources.js";
import { createSlotFetcher, FeedError } from "./adapters.js";

const STRATEGIES = new Set(["alternating", "parallel-race", "parallel-quorum"]);
const DEFAULT_STRATEGY = {
  majors: "parallel-quorum", crypto: "parallel-quorum", precious: "parallel-quorum",
  forex: "parallel-quorum", energy: "parallel-quorum",
  index: "alternating", stock: "alternating", agri: "alternating", industrial: "alternating",
};

function envJson(env, name) {
  const raw = env?.[name];
  if (!raw) return {};
  if (typeof raw === "object") return raw;
  try { return JSON.parse(raw); } catch { throw new FeedError("config-invalid"); }
}
const classOf = (sym) => (sym === "BTC" || sym === "ETH" ? "majors" : KIND_OF.get(sym));

export function strategyFor(sym, env = {}) {
  const perKind = envJson(env, "FEED_STRATEGY_JSON");
  const s = perKind[classOf(sym)] || perKind[KIND_OF.get(sym)] || env.FEED_STRATEGY || DEFAULT_STRATEGY[classOf(sym)];
  if (!STRATEGIES.has(s)) throw new FeedError("config-invalid");
  return s;
}
export function toleranceFor(sym, env = {}) {
  const perKind = envJson(env, "FEED_TOLERANCE_JSON");
  const t = Number(perKind[classOf(sym)] ?? perKind[KIND_OF.get(sym)] ?? env.FEED_TOLERANCE_PCT ?? 0.5);
  if (!Number.isFinite(t) || t < 0) throw new FeedError("config-invalid");
  return t;
}

// Assets whose cadence has elapsed since their last sweep attempt.
// Shortest-cadence first, so a capped sweep never starves BTC/ETH.
export function dueAssets(nowMs, lastRun = {}) {
  return [...SYMBOLS]
    .filter((sym) => nowMs - (lastRun[sym] ?? -Infinity) >= cadenceOf(sym) * 1000)
    .sort((a, b) => cadenceOf(a) - cadenceOf(b) || a.localeCompare(b));
}

export async function sweepOnce(env = {}, deps = {}) {
  const nowMs = deps.nowMs ?? Date.now();
  if (!env.FEED_SLOTS_JSON && !deps.config) {
    return { enabled: false, reason: "not-configured", ts: nowMs, results: [], summary: null };
  }
  const fetcher = deps.fetcher || createSlotFetcher(env, deps);
  const lastRun = deps.lastRun || {};
  const lastGood = deps.lastGood || new Map();
  const maxAssets = Math.min(500, Math.max(1, Number(env.FEED_MAX_ASSETS_PER_SWEEP) || 200));
  const concurrency = Math.min(16, Math.max(1, Number(env.FEED_CONCURRENCY) || 8));
  const due = deps.symbols ? [...deps.symbols] : dueAssets(nowMs, lastRun);
  for (const sym of due) if (!SYMBOLS.has(sym)) throw new FeedError("config-invalid");
  const batch = due.slice(0, maxAssets);
  const deferred = due.length - batch.length;
  const httpBefore = fetcher.stats.httpRequests;

  const results = new Array(batch.length);
  const strategiesUsed = new Array(batch.length);
  let cursor = 0;
  async function worker() {
    while (cursor < batch.length) {
      const i = cursor++;
      const sym = batch[i];
      lastRun[sym] = nowMs;
      strategiesUsed[i] = strategyFor(sym, env);
      const r = await fetchAsset(sym, {
        strategy: strategiesUsed[i],
        tolerancePct: toleranceFor(sym, env),
        fetchSlot: fetcher.fetchSlot,
        nowMs,
      });
      if (r.ok) {
        lastGood.set(sym, { price: r.price, ts: r.ts });
        results[i] = { ...r, keptLastGood: false };
      } else {
        const kept = lastGood.get(sym);
        results[i] = kept
          ? { ...r, keptLastGood: true, lastGoodPrice: kept.price, lastGoodTs: kept.ts }
          : { ...r, keptLastGood: false };
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, batch.length) }, worker));

  const byReason = {}, byStrategy = {};
  let ok = 0;
  results.forEach((r, i) => {
    if (r.ok) ok++;
    else byReason[r.reason] = (byReason[r.reason] || 0) + 1;
    byStrategy[strategiesUsed[i]] = (byStrategy[strategiesUsed[i]] || 0) + 1;
  });
  return {
    enabled: true, ts: nowMs, results,
    summary: {
      due: due.length, attempted: batch.length, deferred, ok,
      failed: batch.length - ok, byReason, byStrategy,
      httpRequests: fetcher.stats.httpRequests - httpBefore,
      monthlyDue: batch.filter((s) => FEED[s].monthly).length,
    },
  };
}

// Isolate-local state for the cron handler (reset on cold start; a cold
// isolate re-sweeps everything due — bounded by FEED_MAX_ASSETS_PER_SWEEP).
const isolateState = { lastRun: {}, lastGood: new Map() };
export function resetFeedStateForTests() {
  isolateState.lastRun = {};
  isolateState.lastGood = new Map();
}

export async function scheduledFeed(env = {}, deps = {}) {
  if (env.FEED_SWEEP_ENABLED !== "1") return { enabled: false, reason: "disabled" };
  const out = await sweepOnce(env, {
    lastRun: isolateState.lastRun, lastGood: isolateState.lastGood, ...deps,
  });
  // Counts only in logs: no prices, slots, URLs or keys.
  if (out.summary) console.log(JSON.stringify({ feedSweep: out.summary }));
  return out;
}
