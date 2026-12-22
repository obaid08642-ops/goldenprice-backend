// Credit rate-limit accounting + origin gzip for the key-gated API (/v1, /mcp),
// plus the bounded response-body reader shared by server.js fetches whose
// upstream size is not trusted.
// Pure helpers (window/cap checks) are unit-tested in tests/api-limits.test.mjs;
// clients.js owns the per-key/per-IP state and persistence (db.js api_hits).
import zlib from "node:zlib";

// Numeric fail-closed rule (package 118): every count/cost/cap below is
// only meaningful as a finite non-negative number. A NaN cost or counter
// used to make every ">" comparison in checkCaps false, so a poisoned
// value silently opened the quota; a negative cost subtracted from the
// counters. Invalid input now rejects / is dropped, never passes.
const isCount = (v) => Number.isFinite(v) && v >= 0;
const windowOf = (windowMs) => (Number.isFinite(windowMs) && windowMs > 0 ? windowMs : 60000);
const nowOf = (now) => (Number.isFinite(now) ? now : Date.now());
// A timestamp far in the future is poisoned state, not a fresh entry: it
// used to satisfy now - t < windowMs forever, so pruneWindow retained it
// (and windowSum charged it) indefinitely. Small clock skew is allowed.
const MAX_FUTURE_SKEW_MS = 5 * 60 * 1000;
const entryLive = (e, now, windowMs) =>
  Array.isArray(e) && Number.isFinite(e[0]) && isCount(e[1]) &&
  now - e[0] < windowMs && e[0] - now <= MAX_FUTURE_SKEW_MS;

/** Sum of credit costs in a sliding window; entries are [timestampMs, cost]. */
export function windowSum(entries, now, windowMs = 60000) {
  const t = nowOf(now), w = windowOf(windowMs);
  let s = 0;
  for (const e of entries || []) if (entryLive(e, t, w)) s += e[1];
  return s;
}
export function pruneWindow(entries, now, windowMs = 60000) {
  const t = nowOf(now), w = windowOf(windowMs);
  return (entries || []).filter((e) => entryLive(e, t, w));
}

/**
 * Insert into a Map with a hard entry cap (LRU by insertion order).
 * Scale hardening (2026-12-21): the key/IP accounting maps in clients.js
 * were unbounded and keyed by caller-controlled values (any well-formed
 * API key, any source IP), so spraying unique keys grew process memory
 * without limit — the hourly sweeper could never reclaim key entries.
 * Evicting the least-recently-used entry bounds memory; onEvict lets the
 * caller drop companion per-key state so it cannot leak either.
 * Returns the evicted keys (usually []).
 */
export function boundedSet(map, key, value, maxEntries, onEvict) {
  // A non-finite cap (Infinity included) must never mean "unbounded".
  const cap = Number.isFinite(maxEntries) ? Math.max(1, Math.floor(maxEntries)) : 1;
  if (map.has(key)) map.delete(key); // refresh LRU position
  map.set(key, value);
  const evicted = [];
  while (map.size > cap) {
    const oldest = map.keys().next().value;
    if (oldest === key) break;
    map.delete(oldest);
    evicted.push(oldest);
    if (onEvict) onEvict(oldest);
  }
  return evicted;
}

/** Mark an existing entry as most-recently-used without changing it. */
export function touchEntry(map, key) {
  if (!map.has(key)) return false;
  const value = map.get(key);
  map.delete(key);
  map.set(key, value);
  return true;
}
/**
 * Decide whether one call may proceed. Nothing is charged on rejection —
 * the caller commits (window push + counters + persistence) only on ok.
 * limits: effectiveLimits() output. used: {day, month, monthBytes} credits/
 * bytes already consumed (persistent base + in-memory since refresh).
 * ipMinuteUsed: credits from this IP in the last minute across all keys —
 * a second, aggregate ceiling so one IP cannot multiply a key's burst by
 * rotating keys (cap = max(300, 3x the plan's per-minute credits)).
 */
export function checkCaps({ limits, cost, minuteUsed, ipMinuteUsed, used } = {}) {
  // Fail closed on any malformed number: NaN comparisons are all false,
  // so without this gate a poisoned cost/counter/limit passed every cap.
  // monthly/bandwidthMB keep their documented "0/null = no cap" meaning;
  // any other malformed value there is a zero cap, not an open one.
  const optCap = (v) => v == null || v === 0 || (Number.isFinite(v) && v > 0);
  if (!limits || typeof limits !== "object" ||
      !isCount(limits.perMin) || !isCount(limits.daily) ||
      !optCap(limits.monthly) || !optCap(limits.bandwidthMB) ||
      !isCount(cost) || !isCount(minuteUsed) || !isCount(ipMinuteUsed) ||
      !used || typeof used !== "object" ||
      !isCount(used.day) || !isCount(used.month) || !isCount(used.monthBytes))
    return { ok: false, scope: "invalid", error: "rate limit accounting unavailable" };
  if (minuteUsed + cost > limits.perMin)
    return { ok: false, scope: "minute", error: `rate limit: ${limits.perMin} credits per minute on the ${limits.name} plan (this call costs ${cost})` };
  const ipCap = Math.max(300, limits.perMin * 3);
  if (ipMinuteUsed + cost > ipCap)
    return { ok: false, scope: "ip-minute", error: `rate limit: ${ipCap} credits per minute per IP address` };
  if (used.day + cost > limits.daily)
    return { ok: false, scope: "day", error: `daily burst limit of ${limits.daily} credits reached on the ${limits.name} plan` };
  if (limits.monthly && used.month + cost > limits.monthly)
    return { ok: false, scope: "month", error: `monthly limit of ${limits.monthly} credits reached on the ${limits.name} plan` };
  if (limits.bandwidthMB && used.monthBytes >= limits.bandwidthMB * 1024 * 1024)
    return { ok: false, scope: "bandwidth", error: `monthly fair-use bandwidth limit of ${limits.bandwidthMB} MB reached on the ${limits.name} plan` };
  return { ok: true, ipCap };
}

/**
 * Gzip JSON responses at origin when the client accepts it. Render->client
 * egress is the binding cost (5 GB Hobby allowance), and /v1 is per-key so
 * no shared cache absorbs it; compressing here cuts overview/chart bytes
 * roughly 5x regardless of what any load balancer does downstream (a
 * downstream compressor sees Content-Encoding already set and passes it
 * through). Bodies under 1 KB are sent identity — gzip framing would not
 * pay. The exact byte count sent is reported via req.onApiBytes (set by
 * the key gate) for the fair-use bandwidth cap.
 */
/**
 * Accept-Encoding negotiation for the one coding this origin offers
 * besides identity: gzip (RFC 9110 §12.5.3). The regex this replaces
 * (/\bgzip\b/) served gzip to a client that had explicitly refused it
 * with "gzip;q=0", and ignored "*" entirely.
 *
 * Rules: an explicit gzip (or its x-gzip alias) entry wins over "*";
 * "*" supplies the q for any coding not listed, identity included;
 * q=0 is a refusal, and a refusal anywhere among duplicate entries
 * wins (fail closed). Gzip is chosen only when its effective q is
 * > 0 and not below identity's effective q when identity carries one
 * (explicitly or via "*") — an explicitly preferred identity is
 * honoured, a tie goes to gzip for the egress saving. A malformed q
 * fails closed to identity. An absent/empty header keeps the legacy
 * identity behaviour instead of RFC 9110's "any coding" reading.
 * When every coding is refused (e.g. "gzip;q=0, identity;q=0") the
 * caller still falls back to identity rather than answering 406 —
 * identity is the only other representation these routes have.
 */
export function acceptsGzip(acceptEncoding) {
  const header = Array.isArray(acceptEncoding) ? acceptEncoding.join(",") : String(acceptEncoding || "");
  const qByToken = new Map();
  for (const part of header.split(",")) {
    const [rawToken, ...params] = part.split(";");
    const token = rawToken.trim().toLowerCase();
    if (!token) continue;
    let q = 1;
    for (const param of params) {
      const m = /^\s*q\s*=\s*(.*?)\s*$/i.exec(param);
      if (!m) continue;
      const parsed = Number(m[1].replace(/^"|"$/g, ""));
      q = Math.min(q, Number.isFinite(parsed) ? Math.min(1, Math.max(0, parsed)) : 0);
    }
    // Duplicates: keep the lowest q so an explicit q=0 refusal is
    // never overridden by a second entry for the same coding.
    if (!qByToken.has(token) || q < qByToken.get(token)) qByToken.set(token, q);
  }
  const explicit = [qByToken.get("gzip"), qByToken.get("x-gzip")].filter((q) => q !== undefined);
  const gzipQ = explicit.length ? Math.min(...explicit) : qByToken.get("*");
  if (!gzipQ) return false; // unlisted without "*", or refused with q=0
  const identityQ = qByToken.has("identity") ? qByToken.get("identity") : qByToken.get("*");
  return identityQ === undefined || gzipQ >= identityQ;
}

export function gzipJson(req, res, next) {
  const origJson = res.json.bind(res);
  res.json = (body) => {
    let buf;
    try { buf = Buffer.from(JSON.stringify(body)); } catch { return origJson(body); }
    res.set("Vary", "Accept-Encoding");
    if (buf.length >= 1024 && acceptsGzip(req.headers?.["accept-encoding"]) && !res.get("Content-Encoding")) {
      const gz = zlib.gzipSync(buf);
      if (gz.length < buf.length) {
        res.set({ "Content-Type": "application/json; charset=utf-8", "Content-Encoding": "gzip", "Content-Length": String(gz.length) });
        req.onApiBytes?.(gz.length);
        return res.end(gz);
      }
    }
    res.set({ "Content-Type": "application/json; charset=utf-8", "Content-Length": String(buf.length) });
    req.onApiBytes?.(buf.length);
    return res.end(buf);
  };
  next();
}

/**
 * Drop an unread response body so its socket is released instead of being
 * held by a body nobody will consume (error/wrong-type/oversize exits).
 * Works for both body shapes this codebase sees: web ReadableStream
 * (global fetch) and Node streams (node-fetch in server.js).
 */
export function discardResponseBody(response) {
  try {
    const body = response?.body;
    if (!body) return;
    if (typeof body.cancel === "function") {
      const p = body.cancel();
      if (p && typeof p.catch === "function") p.catch(() => {});
    } else if (typeof body.destroy === "function") body.destroy();
  } catch { /* already gone — discarding is best-effort */ }
}

/**
 * Read a fetch response body into a Buffer with a hard byte cap enforced
 * WHILE streaming: the moment the running total passes maxBytes the body
 * is cancelled/destroyed and an error with status 413 is thrown, so at
 * most maxBytes + one chunk is ever held. This is the bound the admin
 * telegram-video URL fetch was missing: it checked Content-Length (absent
 * on chunked responses, and the compressed size when gzip is in play) and
 * then arrayBuffer()'d the whole body before comparing against its 50 MB
 * cap — an 80 MiB chunked video/mp4 was loaded in full before the 413,
 * and an endless one grew memory until the process died. A body of
 * exactly maxBytes still passes, preserving the caller's cap semantics.
 */
export async function readResponseBodyCapped(response, maxBytes) {
  // Infinity/NaN cap = retain nothing, never an unbounded read.
  const cap = Number.isFinite(maxBytes) ? Math.max(0, Math.floor(maxBytes)) : 0;
  const body = response?.body;
  if (!body) return Buffer.alloc(0);
  const chunks = [];
  let total = 0;
  const push = (chunk) => {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buf.length;
    if (total > cap) {
      const err = new Error("file too large");
      err.status = 413;
      throw err;
    }
    chunks.push(buf);
  };
  if (typeof body.getReader === "function") {
    const reader = body.getReader();
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) push(value);
      }
    } catch (e) {
      try { await reader.cancel(); } catch { /* upstream already gone */ }
      throw e;
    } finally {
      try { reader.releaseLock(); } catch { /* lock already released */ }
    }
  } else {
    // Node stream (node-fetch): throwing out of for-await destroys it.
    for await (const chunk of body) push(chunk);
  }
  return Buffer.concat(chunks, total);
}
