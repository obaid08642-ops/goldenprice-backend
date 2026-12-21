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
  }
  get size() { return this.fails.size; }
  // True while this IP is locked out. Expired records are dropped on sight
  // (previously sub-threshold records were kept forever).
  locked(ip, now = Date.now()) {
    now = stamp(now);
    const rec = this.fails.get(ip);
    if (!rec) return false;
    if (now >= rec.until) { this.fails.delete(ip); return false; }
    return rec.n >= this.threshold;
  }
  recordFailure(ip, now = Date.now()) {
    now = stamp(now);
    let rec = this.fails.get(ip);
    if (rec && now >= rec.until) { this.fails.delete(ip); rec = null; }
    if (!rec) {
      if (this.fails.size >= this.maxKeys) {
        // Evict the oldest record. Insertion order is expiry order
        // (until = creation + windowMs, and a refreshed record
        // re-inserts at the end), so the oldest is also the earliest
        // to expire: an expired record, if any, is evicted first,
        // exactly as the old prefer-expired scan chose. Scanning the
        // whole map for one made every sprayed new IP at the cap pay
        // O(maxKeys) CPU (~0.5ms/req at 10k keys) — the bound itself
        // became the DoS. Bounded memory wins, in O(1).
        this.fails.delete(this.fails.keys().next().value);
      }
      rec = { n: 0, until: now + this.windowMs };
      this.fails.set(ip, rec);
    }
    rec.n += 1;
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
