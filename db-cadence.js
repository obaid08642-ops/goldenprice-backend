// db-cadence.js — database touch cadence: aligned snapshot caches, batched
// writes and touch accounting.
//
// Why: the database compute only scales to zero after an idle tail
// (modelled as 5 minutes). Touching it every 60 s (cache warming) or every
// 5 min (alert scans) keeps it awake around the clock: ~730 active hours a
// month at the 0.25 CU floor is ~183 CU-hours, over the 100 CU-hour free
// allowance, and the repeated overview query set dominates egress.
//
// The redesign keeps every user-visible cadence unchanged (overview rebuild
// 10 s, alert evaluation 5 min, live prices in memory) but moves the
// DATABASE touches into one aligned window every 15 minutes:
//   - read snapshots (overview stats, alert lists, history, ticks) are
//     served from memory and refreshed at most once per window;
//   - writes (price ticks + daily OHLC, page hits, API hits) accumulate in
//     memory and flush as a few multi-row statements in the same window;
//   - mutations made by this process update/invalidate their snapshot
//     immediately, so a newly created alert is never hidden by the cache.
// Model: 4 wakes/hour x 24 x 30.44 days = 2,922 wakes; each wake costs the
// ~5 min idle tail (+ seconds of query time) at 0.25 CU, i.e. ~61-67
// CU-hours/month, leaving headroom for user-driven touches (history/chart
// cache misses, alert creation, admin actions). See cuModel() below and
// tests/db-cadence.test.mjs.
//
// Rollback lever: DB_CADENCE_WINDOW_MIN=1 restores near-immediate
// flush/refresh behaviour without a code change (clamped to 1..60).

export const DEFAULT_WINDOW_MS = 15 * 60 * 1000;

// Emergency egress saver (2026-12-12): Neon free plan public network
// transfer (5 GB/project/month) hit 100%. Public transfer is data Neon
// SENDS to Render, so the lever is fewer/smaller DB reads, not writes.
// ON by default until the owner upgrades or the month resets; set
// DB_EGRESS_SAVER=0 on Render to restore normal cadence. Windows stretch
// only read snapshots whose inputs change at most daily (overview stats,
// history, symbols) or slowly (alert lists); live prices never come from
// the DB, so displayed prices/poll cadence are unchanged.
export function egressSaverFromEnv(env = process.env) {
  const enabled = String(env.DB_EGRESS_SAVER ?? "1") !== "0";
  const H = 60 * 60 * 1000;
  return {
    enabled,
    overviewWindowMs: enabled ? 6 * H : DEFAULT_WINDOW_MS,
    historyWindowMs: enabled ? 6 * H : DEFAULT_WINDOW_MS,
    ticksWindowMs: enabled ? H : DEFAULT_WINDOW_MS,
    alertsWindowMs: enabled ? H : DEFAULT_WINDOW_MS,
    symbolsWindowMs: enabled ? 6 * H : DEFAULT_WINDOW_MS,
    maxHistoryDays: enabled ? 3650 : 36500,
    pageHits: !enabled, // nonessential analytics writes paused while saving
    prune: !enabled, // retention sweep paused; resumes when saver is off
  };
}

export function windowMsFromEnv(env = process.env) {
  const min = Number(env.DB_CADENCE_WINDOW_MIN);
  if (!Number.isFinite(min) || min <= 0) return DEFAULT_WINDOW_MS;
  return Math.min(60, Math.max(1, min)) * 60 * 1000;
}

// Integer range for history/ticks lookbacks, normalised at the database
// boundary (db.js dailyHistory/recentTicks) before the value reaches a
// keyed-cache key or an `::int` SQL parameter. The public routes only
// capped the top (Math.min(720, Number(req.query.hours))), so fractional
// spellings (24.5, 24.500001, ...), NaN (hours=abc) and negatives flowed
// through verbatim: each fractional spelling minted a distinct
// ticksCache/historyCache key — one database query per spelling and
// eviction of legitimate entries, defeating the cadence cache — and a
// non-integer/NaN was bound to an ::int cast. Floor (never fetch more
// than asked), clamp to [1, max], and fall back on missing/malformed/0
// exactly as dailyHistory's old `Number(days) || 365` did.
export function clampIntRange(value, fallback, max) {
  const cap = Math.max(1, Math.floor(Number(max)) || 1);
  const n = Number(value);
  if (Number.isNaN(n) || n === 0) return Math.min(cap, Math.max(1, Math.floor(Number(fallback)) || 1));
  return Math.min(cap, Math.max(1, Math.floor(n)));
}

// Next epoch-aligned window boundary strictly after `now`. Alignment is the
// point: independent 15-minute TTLs expiring at scattered offsets would
// wake the compute every few minutes and defeat scale-to-zero.
export function nextWindowBoundary(now, windowMs = DEFAULT_WINDOW_MS) {
  return (Math.floor(now / windowMs) + 1) * windowMs;
}

// A value loaded at `loadedAt` stays valid until the first window boundary
// at least `minAgeMs` later, so refreshes cluster on boundaries while a
// value loaded just before a boundary is not instantly stale.
export function alignedExpiry(loadedAt, windowMs = DEFAULT_WINDOW_MS, minAgeMs = windowMs * 2 / 3) {
  let exp = nextWindowBoundary(loadedAt, windowMs);
  while (exp - loadedAt < minAgeMs) exp += windowMs;
  return exp;
}

// Single-value snapshot cache: single-flight loads, stale-on-error (a
// database outage serves the last good snapshot instead of hammering the
// database on every caller), immediate invalidation/mutation for writes
// made by this process.
export class CadenceCache {
  constructor({ load, windowMs = DEFAULT_WINDOW_MS, now = () => Date.now() } = {}) {
    if (typeof load !== "function") throw new TypeError("CadenceCache needs a load function");
    this.load = load;
    this.windowMs = windowMs;
    this.now = now;
    this.value = undefined;
    this.hasValue = false;
    this.loadedAt = 0;
    this.expiresAt = 0;
    this.inflight = null;
    this.generation = 0;
    this.loads = 0;
    this.hits = 0;
    this.errors = 0;
    this.retryAt = 0; // negative-cache deadline after a failed load with no stale value
    this.lastError = null;
  }
  async get() {
    const t = this.now();
    if (this.hasValue && t < this.expiresAt) { this.hits++; return this.value; }
    // Circuit breaker: with no stale value to serve, a failing database
    // (e.g. Neon transfer quota exhausted) must not be retried by every
    // caller — overview rebuilds every 10 s and each attempt is 8 queries.
    // Re-throw the cached error until the backoff deadline, then retry once.
    if (!this.hasValue && this.lastError && t < this.retryAt) throw this.lastError;
    if (this.inflight) return this.inflight;
    const gen = this.generation;
    const p = (async () => {
      try {
        const v = await this.load();
        this.loads++;
        this.lastError = null; this.retryAt = 0;
        // A mutation invalidated us mid-load: the loaded value may predate
        // it, so return it to this caller but do not cache it.
        if (gen === this.generation) {
          this.value = v; this.hasValue = true;
          this.loadedAt = this.now();
          this.expiresAt = alignedExpiry(this.loadedAt, this.windowMs);
        }
        return v;
      } catch (e) {
        this.errors++;
        this.lastError = e;
        // Backoff: at least a minute, at most 15, never longer than the
        // snapshot window itself.
        this.retryAt = this.now() + Math.min(15 * 60 * 1000, Math.max(60 * 1000, this.windowMs));
        if (this.hasValue) {
          // Serve stale and retry next window, not on every caller.
          this.expiresAt = alignedExpiry(this.now(), this.windowMs);
          return this.value;
        }
        throw e;
      }
    })();
    this.inflight = p;
    // Clear on settle via a handler registered before any caller can
    // await p, so awaiters never observe a stale inflight. (A finally
    // inside the IIFE ran before this assignment when load() threw
    // synchronously, leaving a settled promise in `inflight` forever —
    // which would also wedge KeyedCadenceCache admission below.)
    const clear = () => { if (this.inflight === p) this.inflight = null; };
    p.then(clear, clear);
    return p;
  }
  invalidate() {
    this.generation++;
    this.expiresAt = 0;
    this.retryAt = 0;
    this.lastError = null;
  }
  // Apply a local mutation to the cached snapshot (e.g. drop a fired alert)
  // without a database round-trip. No-op when nothing is cached yet: the
  // first load will read the post-mutation state from the database.
  mutate(fn) {
    if (!this.hasValue) return false;
    const next = fn(this.value);
    if (next !== undefined) this.value = next;
    return true;
  }
  removeWhere(pred) {
    return this.mutate((v) => (Array.isArray(v) ? v.filter((x) => !pred(x)) : v));
  }
  stats() {
    const t = this.now();
    return {
      cached: this.hasValue,
      ageSec: this.hasValue ? Math.max(0, Math.round((t - this.loadedAt) / 1000)) : null,
      expiresInSec: this.hasValue ? Math.max(0, Math.round((this.expiresAt - t) / 1000)) : null,
      loads: this.loads, hits: this.hits, errors: this.errors,
    };
  }
}

// Keyed variant (per symbol / per symbol+range) with a hard key cap so a
// scan of distinct keys cannot grow memory without bound. The cap must
// bound concurrent loads too, not just retained entries: an in-flight
// entry has expiresAt 0, so soonest-expiry eviction used to evict
// in-flight entries first — a scan of N distinct keys (e.g. push
// endpoints) then ran N concurrent database loads despite maxKeys, and
// re-asking an evicted in-flight key started a duplicate load. Now
// in-flight entries are never evicted; when every slot is in flight a
// new key waits (FIFO, one admission per settled load) instead of
// starting an unbounded extra load.
//
// The admission queue itself must be bounded too: it was not, so a flood
// of distinct keys while loads block (slow/down database) retained one
// waiter closure per caller — key + loader closure included — without
// limit (probe: maxKeys 2, 5,000 distinct keys -> 4,998 waiting), and
// Array.shift() made draining that queue O(n^2). Now at most maxWaiters
// callers queue (default 8 per load slot); excess callers are rejected
// immediately with a 503-coded error — the same failure shape a database
// error already gives these callers — instead of being retained until
// memory or the request timeout decides for them. The queue drains via a
// head index, so waking a waiter is amortized O(1).
export class KeyedCadenceCache {
  constructor({ windowMs = DEFAULT_WINDOW_MS, now = () => Date.now(), maxKeys = 512, maxWaiters } = {}) {
    this.windowMs = windowMs;
    this.now = now;
    this.maxKeys = Number.isFinite(maxKeys) ? Math.max(1, Math.floor(maxKeys)) : 512;
    this.maxWaiters = Number.isFinite(maxWaiters)
      ? Math.max(0, Math.floor(maxWaiters))
      : this.maxKeys * 8;
    this.entries = new Map(); // key -> CadenceCache
    this.waiters = []; // FIFO admission queue while all slots are in flight
    this.waiterHead = 0; // index of the oldest live waiter in `waiters`
    this.rejectedWaiters = 0;
  }
  get waiting() { return this.waiters.length - this.waiterHead; }
  // Wake one waiter when a load settles (or a cached hit returns): the
  // waiter re-checks, evicting a now-idle entry if it still needs a slot.
  #track(p) {
    return p.finally(() => {
      if (this.waiterHead >= this.waiters.length) return;
      const wake = this.waiters[this.waiterHead];
      this.waiters[this.waiterHead++] = undefined; // release the closure
      if (this.waiterHead >= this.waiters.length) {
        this.waiters.length = 0; this.waiterHead = 0;
      } else if (this.waiterHead > 1024 && this.waiterHead * 2 >= this.waiters.length) {
        this.waiters = this.waiters.slice(this.waiterHead); this.waiterHead = 0;
      }
      wake();
    });
  }
  async get(key, load) {
    for (;;) {
      let e = this.entries.get(key);
      if (e) {
        e.load = load; // loader closure may capture fresher parameters
        return this.#track(e.get());
      }
      if (this.entries.size >= this.maxKeys) {
        // Evict the idle entry expiring soonest (oldest snapshot first).
        let worstKey = null, worstExp = Infinity;
        for (const [k, v] of this.entries) {
          if (!v.inflight && v.expiresAt < worstExp) { worstExp = v.expiresAt; worstKey = k; }
        }
        if (worstKey == null) {
          if (this.waiting >= this.maxWaiters) {
            this.rejectedWaiters++;
            const err = new Error(
              `keyed cache admission queue full (${this.maxWaiters} waiting, ${this.maxKeys} loads in flight)`);
            err.code = "KEYED_CACHE_QUEUE_FULL";
            err.status = 503;
            throw err;
          }
          await new Promise((resolve) => this.waiters.push(resolve));
          continue; // re-check: the key may exist now, or a slot freed
        }
        this.entries.delete(worstKey);
      }
      // Check-and-insert with no await between, so concurrent waiters
      // waking together cannot both claim the same freed slot.
      e = new CadenceCache({ load, windowMs: this.windowMs, now: this.now });
      this.entries.set(key, e);
      return this.#track(e.get());
    }
  }
  invalidateAll() { for (const e of this.entries.values()) e.invalidate(); }
  stats() {
    let loads = 0, hits = 0, errors = 0;
    for (const e of this.entries.values()) { loads += e.loads; hits += e.hits; errors += e.errors; }
    return {
      keys: this.entries.size, waiting: this.waiting, maxWaiters: this.maxWaiters,
      rejectedWaiters: this.rejectedWaiters, loads, hits, errors,
    };
  }
}

// One aligned flusher for every write batch: the first queued item arms a
// timer for the next window boundary; at the boundary all non-empty queues
// flush sequentially inside the same database wake.
export class WindowFlusher {
  constructor({ windowMs = DEFAULT_WINDOW_MS, now = () => Date.now(), setTimer = setTimeout, clearTimer = clearTimeout } = {}) {
    this.windowMs = windowMs;
    this.now = now;
    this.setTimer = setTimer;
    this.clearTimer = clearTimer;
    this.queues = new Map(); // name -> { size(), flush(), oldestAt() }
    this.timer = null;
    this.inflight = null;
    this.lastFlushAt = 0;
    this.flushes = 0;
    this.failures = 0;
    this.lastError = null;
  }
  register(name, hooks) { this.queues.set(name, hooks); }
  poke() {
    if (this.timer || this.inflight) return;
    const delay = Math.max(0, nextWindowBoundary(this.now(), this.windowMs) - this.now());
    this.timer = this.setTimer(() => { this.timer = null; this.flushNow("window").catch(() => {}); }, delay);
    this.timer?.unref?.();
  }
  async flushNow(reason = "manual") {
    if (this.inflight) {
      // A caller that needs exactness NOW (force tick, shutdown, stats)
      // joining an in-flight window flush used to resolve when that
      // flush finished — but items queued after its batches left the
      // queues were not in it, so "force" ticks waited a full window
      // and shutdown could exit with them still queued. Ask the
      // in-flight flush for one more pass over what arrived meanwhile.
      if (reason !== "window") this._extraPass = true;
      return this.inflight;
    }
    if (this.timer) { this.clearTimer(this.timer); this.timer = null; }
    this.inflight = (async () => {
      let flushed = 0;
      let failed = new Set();
      // Extra passes only on explicit request (above), capped so a
      // continuous producer cannot keep shutdown/force looping, and a
      // queue that just failed is never tight-retried in the same wake.
      for (let pass = 0; pass < 5; pass++) {
        this._extraPass = false;
        const skip = failed;
        failed = new Set();
        for (const [name, q] of this.queues) {
          if (skip.has(name) || !q.size()) continue;
          try { flushed += await q.flush(reason); }
          catch (e) {
            // The queue hook is responsible for re-queueing its items; record
            // and keep flushing the other queues in this wake.
            this.failures++;
            failed.add(name);
            this.lastError = `${name}: ${e?.message || e}`;
          }
        }
        this.flushes++;
        this.lastFlushAt = this.now();
        if (!this._extraPass) break;
        if (![...this.queues].some(([name, q]) => !failed.has(name) && q.size())) break;
      }
      return flushed;
    })();
    try { return await this.inflight; }
    finally {
      this.inflight = null;
      // Items queued during the flush (or re-queued after a failure) wait
      // for the next window, never a tight retry loop.
      for (const q of this.queues.values()) if (q.size()) { this.poke(); break; }
    }
  }
  stats() {
    const t = this.now();
    const queues = {};
    let queued = 0, oldestAt = 0;
    for (const [name, q] of this.queues) {
      const size = q.size();
      const old = size && q.oldestAt ? q.oldestAt() : 0;
      queues[name] = { queued: size, oldestAgeSec: old ? Math.max(0, Math.round((t - old) / 1000)) : null };
      queued += size;
      if (old && (!oldestAt || old < oldestAt)) oldestAt = old;
    }
    return {
      windowMin: this.windowMs / 60000,
      queued,
      oldestQueuedAgeSec: oldestAt ? Math.max(0, Math.round((t - oldestAt) / 1000)) : null,
      lastFlushAt: this.lastFlushAt || null,
      lastFlushAgeSec: this.lastFlushAt ? Math.max(0, Math.round((t - this.lastFlushAt) / 1000)) : null,
      flushes: this.flushes, failures: this.failures, lastError: this.lastError,
      queues,
    };
  }
}

// Counts every SQL call issued through the wrapped client so /api/health
// can report touches/hour and last-touch age without touching the database.
//
// The retained window is bounded by a head index, not head removal:
// record() runs on every SQL call, and splicing the oldest entry off a
// full 20,000-entry array made every touch past the cap pay O(cap)
// element moves (probe: 20k records 3.2 ms before the cap, 611 ms
// after), while stats() pruning with one shift() per expired entry was
// O(n^2) (204 ms blocking prune of a full buffer). Advancing `head`
// and compacting only once the dead prefix is both large and at least
// half the array keeps record/stats amortized O(1) with the retained
// window, capped flag and counts unchanged. A non-finite cap falls
// back to the default: `length > NaN/Infinity` is never true, so it
// used to disable the bound and grow `times` without limit.
export class TouchTracker {
  constructor({ now = () => Date.now(), cap = 20000 } = {}) {
    this.now = now;
    this.cap = Number.isFinite(cap) ? Math.max(0, Math.ceil(cap)) : 20000;
    this.times = [];
    this.head = 0; // index of the oldest retained touch in `times`
    this.total = 0;
    this.capped = false;
  }
  #compact() {
    if (this.head >= this.times.length) { this.times.length = 0; this.head = 0; }
    else if (this.head > 1024 && this.head * 2 >= this.times.length) {
      this.times = this.times.slice(this.head); this.head = 0;
    }
  }
  record() {
    const t = this.now();
    this.total++;
    this.times.push(t);
    const retained = this.times.length - this.head;
    if (retained > this.cap) { this.head += retained - this.cap; this.capped = true; this.#compact(); }
  }
  stats() {
    const t = this.now();
    const cutoff24 = t - 24 * 3600 * 1000;
    while (this.head < this.times.length && this.times[this.head] < cutoff24) this.head++;
    this.#compact();
    const cutoff1 = t - 3600 * 1000;
    let lastHour = 0;
    for (let i = this.times.length - 1; i >= this.head && this.times[i] >= cutoff1; i--) lastHour++;
    const retained = this.times.length - this.head;
    const last = retained ? this.times[this.times.length - 1] : 0;
    return {
      touchesLastHour: lastHour,
      touchesLast24h: retained,
      totalTouches: this.total,
      capped: this.capped,
      lastTouchAt: last || null,
      lastTouchAgeSec: last ? Math.max(0, Math.round((t - last) / 1000)) : null,
    };
  }
}

// Group queued ticks into one daily-OHLC row per symbol+UTC day, preserving
// arrival order for open/close. Ticks: {symbol, price, src, ts(ms)}.
export function aggregateTicks(ticks) {
  const by = new Map();
  for (const tk of [...ticks].sort((a, b) => a.ts - b.ts)) {
    const day = new Date(tk.ts).toISOString().slice(0, 10);
    const key = `${tk.symbol}|${day}`;
    let r = by.get(key);
    if (!r) {
      r = { symbol: tk.symbol, day, open: tk.price, high: tk.price, low: tk.price, close: tk.price, n: 0, src: tk.src || "" };
      by.set(key, r);
    }
    r.high = Math.max(r.high, tk.price);
    r.low = Math.min(r.low, tk.price);
    r.close = tk.price;
    r.src = tk.src || r.src;
    r.n++;
  }
  return [...by.values()];
}

// Merge not-yet-flushed ticks into a recentTicks() result so the ticks
// endpoint is exact even inside the batch window. Rows: {ts, value}.
export function mergeQueuedTicks(rows, queued, symbol, sinceMs) {
  const fresh = (rows || []).filter((r) => new Date(r.ts).getTime() >= sinceMs);
  const seen = new Set(fresh.map((r) => `${new Date(r.ts).getTime()}|${r.value}`));
  const extra = queued
    .filter((tk) => tk.symbol === symbol && tk.ts >= sinceMs && !seen.has(`${tk.ts}|${tk.price}`))
    .map((tk) => ({ ts: new Date(tk.ts).toISOString(), value: tk.price }));
  return [...fresh, ...extra].sort((a, b) => new Date(a.ts) - new Date(b.ts));
}

// Fold not-yet-flushed ticks into dailyHistory() rows so chart/history show
// today's true high/low/close inside the batch window. Queued ticks are by
// construction newer than the last flush, so their close wins; `n` grows by
// the queued count exactly as the per-tick upsert would have incremented it.
export function applyQueuedDaily(rows, queued, symbol) {
  const mine = aggregateTicks(queued.filter((tk) => tk.symbol === symbol));
  if (!mine.length) return rows;
  const out = (rows || []).map((r) => ({ ...r }));
  for (const agg of mine) {
    const row = out.find((r) => r.date === agg.day);
    if (row) {
      row.high = Math.max(row.high ?? agg.high, agg.high);
      row.low = Math.min(row.low ?? agg.low, agg.low);
      row.value = agg.close;
      if ("close" in row) row.close = agg.close;
      if (typeof row.n === "number") row.n += agg.n;
      row.src = agg.src || row.src;
    } else {
      out.push({ date: agg.day, value: agg.close, open: agg.open, high: agg.high, low: agg.low, src: agg.src });
    }
  }
  return out.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}

// Compute-hour model. `tailMin` is the idle time before scale-to-zero;
// `workMin` is the query time inside one wake. Extra isolated wakes are
// user-driven touches landing outside a window (each pays a full tail).
export function cuModel({ cu = 0.25, windowMin = 15, tailMin = 5, workMin = 0.5, daysPerMonth = 30.44, extraWakesPerDay = 0 } = {}) {
  const hoursPerMonth = 24 * daysPerMonth;
  const wakes = (60 / windowMin) * hoursPerMonth + extraWakesPerDay * daysPerMonth;
  const activeHours = Math.min(hoursPerMonth, wakes * (tailMin + workMin) / 60);
  return {
    cu, windowMin, tailMin, workMin,
    wakesPerMonth: Math.round(wakes),
    activeHours: Math.round(activeHours * 10) / 10,
    cuHours: Math.round(activeHours * cu * 10) / 10,
    alwaysOnCuHours: Math.round(hoursPerMonth * cu * 10) / 10,
  };
}
