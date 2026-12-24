// Bounded in-process abuse state + explicit HTTP server timeouts.
//
// The public rate-limit buckets and the admin failure counters key on
// client IP. Both maps were unbounded: a spray of distinct (or spoofed
// X-Forwarded-For) IPs grew them without limit, and the bucket limiter
// rebuilt/filtered a timestamp array of up to `max` entries on every
// request (3000 for the overview/rates buckets), so hot paths paid
// O(max) allocation per request. These helpers keep the exact
// sliding-window semantics with amortized O(1) work and hard key caps.

const posInt = (v, fallback) => (Number.isFinite(v) && v >= 1 ? Math.floor(v) : fallback);
const posMs = (v, fallback) => (Number.isFinite(v) && v > 0 ? v : fallback);
const stamp = (v) => (Number.isFinite(v) ? v : Date.now());

export class SlidingWindowLimiter {
  constructor({ maxKeys = 50000 } = {}) {
    // A NaN/non-positive cap made `size >= maxKeys` always false: the map
    // grew without limit, defeating the bound this class exists for.
    this.maxKeys = posInt(maxKeys, 50000);
    this.buckets = new Map(); // key -> { times: number[], head: number }
  }
  get size() { return this.buckets.size; }
  // Returns true when the caller is over `max` hits inside `windowMs`.
  limited(key, max, windowMs, now = Date.now()) {
    // NaN windowMs made cutoff NaN: nothing ever expired and each key's
    // timestamp array grew per request forever. Invalid inputs fall back
    // to the strictest sane reading instead of disabling the limit.
    max = posInt(max, 1);
    windowMs = posMs(windowMs, 60000);
    now = stamp(now);
    let b = this.buckets.get(key);
    if (!b) {
      if (this.buckets.size >= this.maxKeys) {
        // Evict the least-recently-inserted key: bounded memory wins over
        // remembering a cold bucket. A spray can only evict other spray.
        this.buckets.delete(this.buckets.keys().next().value);
      }
      b = { times: [], head: 0 };
      this.buckets.set(key, b);
    } else {
      // Refresh recency so active legitimate buckets survive eviction.
      this.buckets.delete(key);
      this.buckets.set(key, b);
    }
    const cutoff = now - windowMs;
    while (b.head < b.times.length && b.times[b.head] <= cutoff) b.head += 1;
    if (b.head > 1024 && b.head * 2 >= b.times.length) {
      b.times = b.times.slice(b.head);
      b.head = 0;
    }
    if (b.times.length - b.head >= max) return true;
    b.times.push(now);
    return false;
  }
  prune(maxAgeMs, now = Date.now()) {
    maxAgeMs = posMs(maxAgeMs, 60000);
    now = stamp(now);
    for (const [k, b] of this.buckets) {
      if (!b.times.length || now - b.times[b.times.length - 1] > maxAgeMs) this.buckets.delete(k);
    }
  }
}

export class AdminFailTracker {
  constructor({ maxKeys = 10000, threshold = 10, windowMs = 15 * 60 * 1000 } = {}) {
    this.maxKeys = posInt(maxKeys, 10000);
    this.threshold = posInt(threshold, 10);
    this.windowMs = posMs(windowMs, 15 * 60 * 1000);
    this.fails = new Map(); // ip -> { n, until }
    // Eviction order, split by lock state, so the cap can prefer
    // dropping a sub-threshold record over unlocking a locked IP —
    // in O(1), with no scan. Both sets hold keys of `fails` only.
    this._subThreshold = new Set(); // insertion order
    this._locked = new Set(); // promotion (threshold-reached) order
  }
  get size() { return this.fails.size; }
  _drop(ip) {
    this.fails.delete(ip);
    this._subThreshold.delete(ip);
    this._locked.delete(ip);
  }
  // Free one slot at the cap: an expired locked record first, then the
  // oldest sub-threshold record, and only when every record is locked
  // (and unexpired) the earliest-promoted locked one. Evicting strictly
  // by insertion order let ONE new IP at the cap unlock the oldest
  // record even when it was the locked one and newer records were
  // still sub-threshold — the spray undid the lockout it exists for.
  _evictOne(now) {
    const lockedIt = this._locked.values().next();
    if (!lockedIt.done) {
      const rec = this.fails.get(lockedIt.value);
      if (rec && now >= rec.until) return this._drop(lockedIt.value);
    }
    const subIt = this._subThreshold.values().next();
    if (!subIt.done) return this._drop(subIt.value);
    if (!lockedIt.done) return this._drop(lockedIt.value);
    this.fails.delete(this.fails.keys().next().value);
  }
  // True while this IP is locked out. Expired records are dropped on sight
  // (previously sub-threshold records were kept forever).
  locked(ip, now = Date.now()) {
    now = stamp(now);
    const rec = this.fails.get(ip);
    if (!rec) return false;
    if (now >= rec.until) { this._drop(ip); return false; }
    return rec.n >= this.threshold;
  }
  recordFailure(ip, now = Date.now()) {
    now = stamp(now);
    let rec = this.fails.get(ip);
    if (rec && now >= rec.until) { this._drop(ip); rec = null; }
    if (!rec) {
      // Bounded memory, in O(1): scanning the whole map for a victim
      // made every sprayed new IP at the cap pay O(maxKeys) CPU
      // (~0.5ms/req at 10k keys) — the bound itself became the DoS.
      // _evictOne keeps the O(1) bound without unlocking a locked IP
      // while a sub-threshold record could be dropped instead.
      if (this.fails.size >= this.maxKeys) this._evictOne(now);
      rec = { n: 0, until: now + this.windowMs };
      this.fails.set(ip, rec);
      this._subThreshold.add(ip);
    }
    rec.n += 1;
    if (rec.n >= this.threshold && this._subThreshold.delete(ip)) this._locked.add(ip);
    return rec.n;
  }
}

// Explicit timeouts instead of Node defaults (headers 60s, request 300s,
// socket inactivity 0 = never). Slow-loris header/body trickles and idle
// sockets must not pin connections on a small instance. Values stay well
// above every legitimate route: bodies are capped at 256kb JSON, and no
// route streams; long admin work happens after the request is received.
export const HTTP_TIMEOUTS = Object.freeze({
  headersTimeout: 15 * 1000,
  requestTimeout: 60 * 1000,
  keepAliveTimeout: 5 * 1000,
  timeout: 120 * 1000,
});
export function applyHttpTimeouts(server) {
  server.headersTimeout = HTTP_TIMEOUTS.headersTimeout;
  server.requestTimeout = HTTP_TIMEOUTS.requestTimeout;
  server.keepAliveTimeout = HTTP_TIMEOUTS.keepAliveTimeout;
  server.timeout = HTTP_TIMEOUTS.timeout;
  return server;
}
