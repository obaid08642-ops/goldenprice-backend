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

// ---------- Phase 1 security slice B ----------
// Client IP: the ONLY trustworthy source is Express's req.ip, which is
// derived from the socket peer plus exactly `trust proxy` hops of
// X-Forwarded-For. Reading the raw header's first entry (the old code)
// let any direct caller forge a fresh identity per request and rotate
// past every rate limit and the admin lockout. Chain in production:
// client -> Cloudflare (api.radarprice.org, proxied) -> Render proxy ->
// app, i.e. two appending proxies; but the Render hostname is also
// reachable directly, where only one proxy appends. Trusting 2 hops
// while direct access exists re-opens forgery (attacker sends
// "X-Forwarded-For: spoofed", Render appends the real IP, hop-2 picks
// the spoof). So the safe default is 1 hop (identity = the address
// Render saw: the real client direct, or the Cloudflare edge when
// proxied — coarser buckets, never forgeable). Set TRUST_PROXY_HOPS=2
// ONLY once direct-to-Render access is blocked (e.g. Cloudflare
// Authenticated Origin Pulls / IP allowlist), which makes the
// Cloudflare-appended client IP trustworthy and restores per-user
// buckets behind the CDN. Values outside 0..3 fall back to 1.
export function parseTrustProxyHops(raw) {
  if (raw === undefined || raw === null || raw === "") return 1;
  const n = Number(raw);
  return Number.isInteger(n) && n >= 0 && n <= 3 ? n : 1;
}
const IPV4_RE = /^(?:\d{1,3}\.){3}\d{1,3}$/;
export function normalizeIp(v) {
  let s = String(v || "").trim().toLowerCase();
  if (s.startsWith("::ffff:") && IPV4_RE.test(s.slice(7))) s = s.slice(7);
  if (IPV4_RE.test(s) && s.split(".").every((o) => Number(o) <= 255)) return s;
  if (/^[0-9a-f:]+$/.test(s) && s.includes(":")) return s; // IPv6 literal
  return "";
}
// Never reads x-forwarded-for / cf-connecting-ip directly: req.ip is
// already the trust-proxy-resolved value; the socket peer is the
// fallback when Express has not populated it (unit tests, raw calls).
export function resolveClientIp(req) {
  return normalizeIp(req?.ip) ||
    normalizeIp(req?.socket?.remoteAddress) ||
    normalizeIp(req?.connection?.remoteAddress) || "unknown";
}

// Async handler safety (Express 4): a rejected promise from a route
// handler is not forwarded to error middleware and, with Node's
// default, terminates the process. Wrap every handler registered on
// the app (including later mount* calls, which register through the
// same app methods) so rejections and sync throws reach next(err).
// Error handlers (4-arity) and non-functions pass through untouched.
export function asyncHandler(fn) {
  if (typeof fn !== "function" || fn.length >= 4) return fn;
  return function wrappedHandler(req, res, next) {
    try {
      const out = fn(req, res, next);
      if (out && typeof out.catch === "function") return out.catch(next);
      return out;
    } catch (e) { return next(e); }
  };
}
export function wrapAsyncHandlers(app) {
  for (const method of ["get", "post", "put", "patch", "delete", "all", "use"]) {
    const orig = app[method]?.bind(app);
    if (!orig) continue;
    app[method] = (...args) => orig(...args.map((a) =>
      Array.isArray(a) ? a.map(asyncHandler) : asyncHandler(a)));
  }
  return app;
}
// Last-resort guard for rejections outside request handling (timers,
// fire-and-forget sends): log and keep serving instead of dying.
// Deliberately no uncaughtException swallow — unknown state after a
// sync crash should still restart the process.
export function installRejectionGuard(log = console.error, proc = process) {
  const handler = (reason) => {
    try { log("unhandledRejection (process kept alive):", reason?.message || String(reason)); } catch {}
  };
  proc.on("unhandledRejection", handler);
  return handler;
}

// Web-push endpoint allowlist (stored-SSRF fix): a subscription
// endpoint is later POSTed to by this server, so only real browser
// push services may be stored — FCM (Chrome/Edge/Brave), Mozilla
// autopush (Firefox), Apple (Safari), WNS (legacy Edge). HTTPS only,
// default port only, no credentials, no IP literals, exact host or
// dot-suffix match (evil-fcm.googleapis.com.attacker.test fails).
const PUSH_HOST_SUFFIXES = [
  "fcm.googleapis.com",
  "push.services.mozilla.com",
  "push.apple.com",
  "notify.windows.com",
  "wns.windows.com",
];
export function isAllowedPushEndpoint(u) {
  if (typeof u !== "string" || u.length < 32 || u.length > 1024) return false;
  let url;
  try { url = new URL(u); } catch { return false; }
  if (url.protocol !== "https:" || url.username || url.password) return false;
  if (url.port && url.port !== "443") return false;
  const host = url.hostname.toLowerCase();
  if (!host || IPV4_RE.test(host) || host.includes(":")) return false;
  return PUSH_HOST_SUFFIXES.some((s) => host === s || host.endsWith("." + s));
}

// Security headers per surface. HSTS only on requests that arrived
// over HTTPS (req.secure under trust proxy); browsers ignore it over
// HTTP anyway, and local dev stays clean. CSP: JSON APIs get
// default-src 'none'; the admin page still uses one inline script and
// style block, so its policy allows inline but locks framing, base,
// form and connect targets to self (removing inline is a follow-up);
// embed/widget surfaces must stay iframable/scriptable cross-site, so
// they get frame-ancestors * and no default-src lockdown.
export function securityHeadersFor(pathname, { secure = false } = {}) {
  const p = String(pathname || "");
  const headers = { "X-Content-Type-Options": "nosniff" };
  if (secure) headers["Strict-Transport-Security"] = "max-age=31536000; includeSubDomains";
  if (p === "/admin.html") {
    headers["Content-Security-Policy"] =
      "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; " +
      "img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'self'; " +
      "form-action 'self'; frame-ancestors 'none'";
    headers["X-Frame-Options"] = "DENY";
    headers["Referrer-Policy"] = "no-referrer";
    headers["Cross-Origin-Resource-Policy"] = "same-site";
  } else if (p.startsWith("/api/") || p.startsWith("/v1/") || p === "/v1" || p === "/mcp" || p === "/openapi.json" || p === "/csp-report") {
    headers["Content-Security-Policy"] = "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'";
    headers["X-Frame-Options"] = "DENY";
    headers["Referrer-Policy"] = "no-referrer";
    headers["Cross-Origin-Resource-Policy"] = "same-site";
  } else if (p.startsWith("/embed") || p === "/widget.js" || p === "/oembed") {
    headers["Content-Security-Policy"] = "frame-ancestors *";
    headers["Referrer-Policy"] = "no-referrer";
  }
  return headers;
}
