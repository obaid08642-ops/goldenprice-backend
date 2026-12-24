// Shared-snapshot response cache (owner idea, 2026-12-10): one upstream
// pull / one in-memory snapshot serves the website AND external API users.
// Identical /v1 price queries inside a short TTL are answered from a
// pre-serialised, pre-gzipped buffer keyed by the query — no per-request
// scope filtering, JSON.stringify, DB history query or upstream fetch.
//
// Auth is NEVER cached: requireKey (key validity, plan, scopes, rate
// limits) runs before every lookup, and scope checks for single-symbol
// routes run before the cache is consulted. Cache keys carry every
// dimension that changes the body (plan, scopes, symbol, unit, currency,
// days/points, country/series/field/since/limit) and nothing else —
// never the API key itself, so two clients on the same plan+scopes share
// one entry, which is exactly the point.
//
// ETag/304: a client polling with If-None-Match pays headers only when
// the snapshot has not moved. Gzip: buffers are compressed once at build
// time (level 6) instead of relying on the platform load balancer, so
// the egress guard counts what actually leaves.
import crypto from "node:crypto";
import zlib from "node:zlib";
import { acceptsGzip } from "./api-limits.js";

// A cache bound must be a bound even when misconfigured: a non-finite cap
// falls back to the default, a negative one clamps to zero (retain
// nothing), never to "unlimited".
const capOf = (v, dflt) => (Number.isFinite(v) ? Math.max(0, Math.floor(v)) : dflt);
// 119: a TTL is a freshness bound, so it must be finite too. ttlMs
// Infinity pinned a snapshot forever (stale prices served as current
// until eviction), NaN produced expires=NaN and max-age=NaN. A
// non-finite or negative TTL means "do not retain freshness": 0.
const ttlOf = (v) => (Number.isFinite(v) ? Math.max(0, v) : 0);
const sizeOfSafe = (fn, value) => {
  try {
    const n = fn(value);
    return Number.isFinite(n) && n > 0 ? Math.ceil(n) : 0;
  } catch {
    return Number.POSITIVE_INFINITY; // unmeasurable: serve it, never retain it
  }
};

/** Entry- AND byte-bounded LRU for rendered response bodies (card PNGs,
 *  badge documents). The render caches this replaces were plain Maps with
 *  a freshness TTL but no eviction at all: an expired entry was only ever
 *  overwritten by the same key, so every distinct combination a crawler
 *  or caller ever asked for stayed in process memory for the life of the
 *  process. Here a hit refreshes recency, inserting evicts the coldest
 *  entries until BOTH caps hold, and a single body larger than the byte
 *  cap is served by the caller but never retained. */
export class BoundedLruCache {
  constructor({ maxEntries = 512, maxBytes = 32 * 1024 * 1024, sizeOf = (v) => v?.length ?? 0 } = {}) {
    this.map = new Map();
    this.sizes = new Map();
    this.maxEntries = capOf(maxEntries, 512);
    this.maxBytes = capOf(maxBytes, 32 * 1024 * 1024);
    this.sizeOf = sizeOf;
    this.bytes = 0;
  }
  get size() { return this.map.size; }
  get(key) {
    const value = this.map.get(key);
    if (value === undefined) return undefined;
    this.map.delete(key);
    this.map.set(key, value); // refresh LRU position
    return value;
  }
  set(key, value) {
    // 119: get() reports undefined as a miss, so retaining an
    // undefined value only created a phantom entry counting against
    // both caps and evicting real renders. Refuse it outright.
    if (value === undefined) { this.delete(key); return false; }
    this.delete(key);
    const size = sizeOfSafe(this.sizeOf, value);
    if (this.maxEntries < 1 || size > this.maxBytes) return false;
    this.map.set(key, value);
    this.sizes.set(key, size);
    this.bytes += size;
    while (this.map.size > this.maxEntries || this.bytes > this.maxBytes) {
      const oldest = this.map.keys().next().value;
      if (oldest === key) break; // unreachable given the checks above
      this.delete(oldest);
    }
    return true;
  }
  delete(key) {
    if (!this.map.has(key)) return false;
    this.bytes -= this.sizes.get(key) || 0;
    this.sizes.delete(key);
    return this.map.delete(key);
  }
  clear() {
    this.map.clear();
    this.sizes.clear();
    this.bytes = 0;
  }
  stats() {
    return { entries: this.map.size, bytes: this.bytes, maxEntries: this.maxEntries, maxBytes: this.maxBytes };
  }
}

export class SnapshotCache {
  // Entry-count bounded was not memory bounded: 512 retained snapshots of
  // a few hundred KB each (json + gz are both kept) held ~100 MB in a
  // local probe, and the key dimensions are caller-chosen, so filling the
  // cache with the largest bodies is exactly what heavy use does. The
  // byte cap below is the real bound; the entry cap stays as before.
  constructor({ maxEntries = 512, maxBytes = 32 * 1024 * 1024, now = () => Date.now() } = {}) {
    this.map = new Map();
    this.maxEntries = capOf(maxEntries, 512);
    this.maxBytes = capOf(maxBytes, 32 * 1024 * 1024);
    this.bytes = 0; // retained settled entries only (json + gz)
    this.now = now;
    this.hits = 0;
    this.misses = 0;
  }
  _drop(key) {
    const cur = this.map.get(key);
    if (!cur) return;
    if (!cur.pending) this.bytes -= cur.bytes || 0;
    this.map.delete(key);
  }
  _insert(key, entry) {
    this._drop(key);
    if (this.maxEntries < 1 || entry.bytes > this.maxBytes) return false;
    this.map.set(key, entry);
    this.bytes += entry.bytes;
    while (this.map.size > this.maxEntries || this.bytes > this.maxBytes) {
      // Never evict an in-flight build marker: its waiters hold the
      // promise, and dropping it would let a duplicate build start.
      // Settled entries are evicted around it; if every other entry is
      // pending, the entry cap can be exceeded only by builds already
      // in flight, which the parking bound below keeps finite.
      let victim = null;
      for (const k of this.map.keys()) {
        if (k !== key && !this.map.get(k).pending) { victim = k; break; }
      }
      if (victim === null) break;
      this._drop(victim);
    }
    return true;
  }
  /** get(key, ttlMs, build) -> { entry, hit }
   *  build() returns the JSON-able body (or throws {status,error} /
   *  Error — errors are never cached). Concurrent identical queries
   *  share one in-flight build. */
  async get(key, ttlMs, build) {
    ttlMs = ttlOf(ttlMs);
    const t = this.now();
    const cur = this.map.get(key);
    if (cur && cur.expires > t) {
      this.hits++;
      // Refresh LRU position.
      this.map.delete(key);
      this.map.set(key, cur);
      return { entry: cur, hit: true };
    }
    if (cur?.pending) {
      this.hits++;
      return { entry: await cur.pending, hit: true };
    }
    this.misses++;
    const marker = { pending: null, expires: 0 };
    const pending = (async () => {
      const body = await build();
      const json = Buffer.from(JSON.stringify(body));
      const gz = zlib.gzipSync(json, { level: 6 });
      const entry = {
        json,
        gz,
        bytes: json.length + gz.length,
        etag: '"' + crypto.createHash("sha1").update(json).digest("hex") + '"',
        expires: this.now() + ttlMs,
        builtAt: this.now(),
      };
      // Retain unless a fresher entry (or another build) for this key
      // landed while this one was in flight — that can only happen when
      // the parking bound below refused this build a marker. The caller
      // still receives this entry either way; only retention is skipped.
      const existing = this.map.get(key);
      if (!existing || existing === marker || (!existing.pending && existing.expires <= this.now())) {
        this._insert(key, entry);
      }
      return entry;
    })();
    marker.pending = pending;
    // Park the promise so a burst of identical queries builds once — but
    // parking itself was unbounded: every distinct key in flight added a
    // marker, and eviction only ran after a build completed, so a burst
    // of distinct slow queries grew the map without limit. Make room by
    // evicting cold settled entries first; if the map is full of builds
    // already in flight, this build simply is not parked (identical
    // concurrent queries then build separately, still correctly).
    if (cur && !cur.pending) this._drop(key); // expired settled entry
    while (this.map.size >= this.maxEntries) {
      let victim = null;
      for (const k of this.map.keys()) {
        if (!this.map.get(k).pending) { victim = k; break; }
      }
      if (victim === null) break;
      this._drop(victim);
    }
    if (this.map.size < this.maxEntries) this.map.set(key, marker);
    try {
      return { entry: await pending, hit: false };
    } catch (e) {
      if (this.map.get(key) === marker) this.map.delete(key);
      throw e;
    }
  }
  stats() {
    return { entries: this.map.size, bytes: this.bytes, maxEntries: this.maxEntries, maxBytes: this.maxBytes, hits: this.hits, misses: this.misses };
  }
}

/** Send a cached entry: 304 on If-None-Match, gzip when accepted.
 *  Cache-Control stays private (key-gated surface): shared caches in
 *  front must never store it; the sharing happens here, after auth. */
export function sendSnapshot(req, res, { entry, hit }, maxAgeSec) {
  res.set({
    "Cache-Control": `private, max-age=${Math.floor(ttlOf(maxAgeSec))}`,
    ETag: entry.etag,
    "Content-Type": "application/json; charset=utf-8",
    Vary: "Accept-Encoding",
    "X-Snapshot-Cache": hit ? "hit" : "miss",
  });
  const inm = req.headers["if-none-match"];
  // RFC 9110: If-None-Match: * matches any current representation.
  if (inm && inm.split(",").map((x) => x.trim().replace(/^W\//, "")).some((x) => x === "*" || x === entry.etag)) {
    return res.status(304).end();
  }
  // Report bytes actually sent for the per-key fair-use bandwidth cap
  // (#478): snapshot routes bypass res.json/gzipJson, so without this the
  // cap would miss overview/chart/rates/price/local entirely. A 304 above
  // sends no body and reports nothing.
  // acceptsGzip honours q values / "*" / identity: "gzip;q=0" is an
  // explicit refusal and gets the identity buffer, never entry.gz.
  // The ETag above is the identity body's hash for both variants and
  // Vary: Accept-Encoding is always sent, so a shared/private cache
  // can never replay the gzip variant to a client that refused it.
  if (acceptsGzip(req.headers["accept-encoding"]) && entry.gz.length < entry.json.length) {
    res.set({ "Content-Encoding": "gzip", "Content-Length": String(entry.gz.length) });
    req.onApiBytes?.(entry.gz.length);
    return res.end(entry.gz);
  }
  res.set("Content-Length", String(entry.json.length));
  req.onApiBytes?.(entry.json.length);
  return res.end(entry.json);
}

/** Route helper: build-or-serve with the {status,error} convention the
 *  /v1 handlers already use for client errors. */
export async function serveSnapshot(cache, req, res, key, ttlMs, build) {
  try {
    const got = await cache.get(key, ttlMs, build);
    // max-age counts from the response, not from the build: handing a
    // nearly-expired snapshot the full TTL let clients reuse it for up
    // to ~2x the TTL, past the freshness bound the entry itself obeys.
    // Send only the lifetime actually remaining (floored, so the client
    // copy never outlives entry.expires; under a second left means
    // max-age=0 and an ETag revalidation instead of a stale serve).
    const ttlSec = Math.floor(ttlOf(ttlMs) / 1000);
    const remainingSec = Number.isFinite(got.entry.expires)
      ? Math.max(0, Math.floor((got.entry.expires - cache.now()) / 1000))
      : ttlSec;
    return sendSnapshot(req, res, got, Math.min(ttlSec, remainingSec));
  } catch (e) {
    if (e && e.status && e.error) return res.status(e.status).json({ error: e.error });
    throw e;
  }
}
