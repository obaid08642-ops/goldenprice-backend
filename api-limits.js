// Credit rate-limit accounting + origin gzip for the key-gated API (/v1, /mcp).
// Pure helpers (window/cap checks) are unit-tested in tests/api-limits.test.mjs;
// clients.js owns the per-key/per-IP state and persistence (db.js api_hits).
import zlib from "node:zlib";

/** Sum of credit costs in a sliding window; entries are [timestampMs, cost]. */
export function windowSum(entries, now, windowMs = 60000) {
  let s = 0;
  for (const [t, c] of entries || []) if (now - t < windowMs) s += c;
  return s;
}
export function pruneWindow(entries, now, windowMs = 60000) {
  return (entries || []).filter(([t]) => now - t < windowMs);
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
  const cap = Math.max(1, Math.floor(maxEntries) || 1);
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
export function checkCaps({ limits, cost, minuteUsed, ipMinuteUsed, used }) {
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
export function gzipJson(req, res, next) {
  const origJson = res.json.bind(res);
  res.json = (body) => {
    let buf;
    try { buf = Buffer.from(JSON.stringify(body)); } catch { return origJson(body); }
    const accept = String(req.headers?.["accept-encoding"] || "");
    res.set("Vary", "Accept-Encoding");
    if (buf.length >= 1024 && /\bgzip\b/.test(accept) && !res.get("Content-Encoding")) {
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
