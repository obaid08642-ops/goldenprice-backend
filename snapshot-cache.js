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

export class SnapshotCache {
  constructor({ maxEntries = 512, now = () => Date.now() } = {}) {
    this.map = new Map();
    this.maxEntries = maxEntries;
    this.now = now;
    this.hits = 0;
    this.misses = 0;
  }
  /** get(key, ttlMs, build) -> { entry, hit }
   *  build() returns the JSON-able body (or throws {status,error} /
   *  Error — errors are never cached). Concurrent identical queries
   *  share one in-flight build. */
  async get(key, ttlMs, build) {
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
    const pending = (async () => {
      const body = await build();
      const json = Buffer.from(JSON.stringify(body));
      const entry = {
        json,
        gz: zlib.gzipSync(json, { level: 6 }),
        etag: '"' + crypto.createHash("sha1").update(json).digest("hex") + '"',
        expires: this.now() + ttlMs,
        builtAt: this.now(),
      };
      this.map.set(key, entry);
      while (this.map.size > this.maxEntries) {
        const oldest = this.map.keys().next().value;
        if (oldest === key) break;
        this.map.delete(oldest);
      }
      return entry;
    })();
    // Park the promise so a burst of identical queries builds once.
    this.map.set(key, { pending, expires: 0 });
    try {
      return { entry: await pending, hit: false };
    } catch (e) {
      if (this.map.get(key)?.pending === pending) this.map.delete(key);
      throw e;
    }
  }
  stats() {
    return { entries: this.map.size, hits: this.hits, misses: this.misses };
  }
}

/** Send a cached entry: 304 on If-None-Match, gzip when accepted.
 *  Cache-Control stays private (key-gated surface): shared caches in
 *  front must never store it; the sharing happens here, after auth. */
export function sendSnapshot(req, res, { entry, hit }, maxAgeSec) {
  res.set({
    "Cache-Control": `private, max-age=${maxAgeSec}`,
    ETag: entry.etag,
    "Content-Type": "application/json; charset=utf-8",
    Vary: "Accept-Encoding",
    "X-Snapshot-Cache": hit ? "hit" : "miss",
  });
  const inm = req.headers["if-none-match"];
  if (inm && inm.split(",").map((x) => x.trim().replace(/^W\//, "")).includes(entry.etag)) {
    return res.status(304).end();
  }
  // Report bytes actually sent for the per-key fair-use bandwidth cap
  // (#478): snapshot routes bypass res.json/gzipJson, so without this the
  // cap would miss overview/chart/rates/price/local entirely. A 304 above
  // sends no body and reports nothing.
  if (/\bgzip\b/.test(String(req.headers["accept-encoding"] || "")) && entry.gz.length < entry.json.length) {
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
    return sendSnapshot(req, res, got, Math.max(0, Math.floor(ttlMs / 1000)));
  } catch (e) {
    if (e && e.status && e.error) return res.status(e.status).json({ error: e.error });
    throw e;
  }
}
