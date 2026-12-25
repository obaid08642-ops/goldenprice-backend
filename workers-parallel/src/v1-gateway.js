// Radar Price — /v1 READ-ONLY gateway slice (slice 2, 2026-12-25).
//
// Scope: authenticated GET /v1/* reads only, in front of the current
// backend origin. Nothing here writes, charges, issues keys or sends
// anything: every write/money path is refused 501 and every non-GET/HEAD
// method on a read path is refused 405, before auth, so a routing mistake
// can never turn this layer into a write path. Not routed to production
// (wrangler.toml has no production route); merging/deploying alone changes
// nothing live.
//
// Contract fidelity: success bodies are the origin's own JSON passed
// through field-for-field (only provider-naming keys are stripped — owner
// rule: outputs never name upstream providers), and every error is the
// current backend's exact shape { "error": "<message>" } with the current
// messages/statuses for missing/invalid key (401), inactive key (401),
// per-minute/daily/monthly limits (429), unknown symbol (404) and
// out-of-scope symbol (403). Rate headers mirror the origin's X-Plan /
// X-RateLimit-Limit-Day / X-RateLimit-Remaining-Day; Retry-After and
// x-parallel-cache are additive only.
//
// Auth: the raw key exists only in the request header. It is verified by
// HMAC-SHA256(env.V1_KEY_PEPPER, key) -> keyId; the key directory holds
// ONLY those hashes, never plaintext keys, and no key or hash is in code.
// Directory sources, in order:
//   1. env.V1_KEYS binding (KV-shaped: get(keyId, "json")) — production.
//   2. env.V1_KEY_HASHES — JSON object { "<hmac-hex>": {record}, ... }
//      (secret/env supplied by the owner; compared timing-safe).
// Record: { status:"approved", plan, planName?, scopes:["all"|"kind:x"|
//   "sym:SYM"], limits:{perMin,daily,monthly?}, freshnessSec?, expiresAt? }
// Missing pepper or directory = fail closed 503, never allow.
//
// Rate limit: per keyId (hash, never the raw key), sliding minute + UTC
// day (+ UTC month when the record carries a monthly cap). Auth and the
// limit debit run on EVERY request, cache HITs included (polling is
// usage, same policy as the origin). The default limiter is isolate-local
// memory: exact within one isolate, approximate across colos/isolates.
// For exact global counting inject deps.limiter (e.g. a Durable Object
// stub adapter with the same check() shape) — see README slice-2 section.
//
// Cache: Cache API, short TTL, ONLY for bodies that are identical for
// every in-scope key (price/chart after the scope check, rates,
// currencies). Scope-personalized bodies (overview, symbols, usage,
// local*) are never shared-cached. Cache keys contain path + allowlisted
// params only — never the key, keyId, scope or tracking params — and TTL
// never exceeds the origin's own s-maxage. The origin marks every /v1
// response `private` (for clients/shared CDNs); this trusted edge cache
// deliberately overrides that ONLY for the scope-independent routes above,
// because auth+scope+limit already ran before any HIT is served. An
// origin `no-store` is always respected and never stored.
import { SYMBOLS, KIND_OF } from "./catalog-symbols.js";

const enc = new TextEncoder();
export const KEY_RE = /^gp_[0-9a-f]{36}$/; // same format the backend issues
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");

async function hmacHex(secret, msg) {
  const k = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return hex(await crypto.subtle.sign("HMAC", k, enc.encode(msg)));
}
/** Directory key for a raw API key. The raw key is never stored anywhere. */
export const keyIdFor = (pepper, apiKey) => hmacHex(pepper, apiKey);

/** Constant-time compare for equal-length hex strings (hash lookup). */
export function timingSafeEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

// Read routes: pattern -> { ttl (edge seconds, 0 = never shared-cache),
// params (allowlisted query), symbol (validate+scope-check capture) }.
export const V1_ROUTES = [
  { re: /^\/v1\/overview$/, ttl: 0, params: [] },
  { re: /^\/v1\/price\/([A-Za-z0-9]+)$/, ttl: 10, params: ["unit", "currency"], symbol: true },
  { re: /^\/v1\/rates$/, ttl: 30, params: [] },
  { re: /^\/v1\/currencies$/, ttl: 30, params: [] },
  { re: /^\/v1\/symbols$/, ttl: 0, params: [] },
  { re: /^\/v1\/chart\/([A-Za-z0-9]+)$/, ttl: 60, params: ["days", "points"], symbol: true },
  { re: /^\/v1\/local$/, ttl: 0, params: [] },
  { re: /^\/v1\/local\/([A-Za-z]{2})$/, ttl: 0, params: [] },
  { re: /^\/v1\/local\/([A-Za-z]{2})\/history$/, ttl: 0, params: ["days", "limit"] },
  { re: /^\/v1\/usage$/, ttl: 0, params: [], edgeUsage: true },
];
// Money / write / identity surfaces under /v1: refused outright, any method.
const V1_DENY = /^\/v1\/(?:billing|checkout|subscribe|keys?|alerts?|push|admin|contact|webhooks?|payments?|orders?|account)(?:\/|$)/;

export function matchV1Route(pathname) {
  for (const r of V1_ROUTES) {
    const m = r.re.exec(pathname);
    if (m) return { route: r, capture: m[1] || null };
  }
  return null;
}

const inScope = (scopes, sym) =>
  Array.isArray(scopes) &&
  (scopes.includes("all") || scopes.includes(`kind:${KIND_OF.get(sym)}`) || scopes.includes(`sym:${sym}`));

function err(status, message, extra = {}) {
  return new Response(JSON.stringify({ error: message }), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...extra },
  });
}

// Strip provider-naming keys at any depth; every other field passes
// through untouched (field-for-field fidelity is tested).
const PROVIDER_KEY = /provider|vendor|upstream/i;
export function stripProviderKeys(value) {
  if (Array.isArray(value)) return value.map(stripProviderKeys);
  if (value && typeof value === "object") {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      if (PROVIDER_KEY.test(k)) continue;
      out[k] = stripProviderKeys(v);
    }
    return out;
  }
  return value;
}

// ---------- per-key rate limiter (isolate-local default) ----------
export function createLimiter() {
  const state = new Map(); // keyId -> {minute:[ts], day:{date,n}, month:{ym,n}}
  return {
    check(keyId, limits, nowMs) {
      const d = new Date(nowMs).toISOString().slice(0, 10);
      const ym = d.slice(0, 7);
      let s = state.get(keyId);
      if (!s) { s = { minute: [], day: { date: d, n: 0 }, month: { ym, n: 0 } }; state.set(keyId, s); }
      if (s.day.date !== d) s.day = { date: d, n: 0 };
      if (s.month.ym !== ym) s.month = { ym, n: 0 };
      s.minute = s.minute.filter((t) => nowMs - t < 60000);
      const retryAfterSec = s.minute.length
        ? Math.max(1, Math.ceil((s.minute[0] + 60000 - nowMs) / 1000)) : 60;
      if (limits.perMin && s.minute.length + 1 > limits.perMin)
        return { ok: false, reason: "minute", retryAfterSec, usedDay: s.day.n, remainingDay: limits.daily ? limits.daily - s.day.n : null };
      if (limits.daily && s.day.n + 1 > limits.daily)
        return { ok: false, reason: "day", retryAfterSec: 3600, usedDay: s.day.n, remainingDay: 0 };
      if (limits.monthly && s.month.n + 1 > limits.monthly)
        return { ok: false, reason: "month", retryAfterSec: 3600, usedDay: s.day.n, remainingDay: limits.daily ? limits.daily - s.day.n : null };
      s.minute.push(nowMs); s.day.n += 1; s.month.n += 1;
      return { ok: true, usedDay: s.day.n, usedMonth: s.month.n, remainingDay: limits.daily ? limits.daily - s.day.n : null };
    },
    peek(keyId, nowMs) {
      const s = state.get(keyId);
      const d = new Date(nowMs).toISOString().slice(0, 10);
      if (!s || s.day.date !== d) return { usedDay: 0, usedMonth: 0 };
      return { usedDay: s.day.n, usedMonth: s.month.ym === d.slice(0, 7) ? s.month.n : 0 };
    },
  };
}
const defaultLimiter = createLimiter();

// Exact global limiter via the COORDINATOR Durable Object when bound.
// Fail-closed: any DO error denies (429 unavailable) rather than letting
// requests through uncounted. Without the binding the isolate-local
// default above is used (shadow/local behaviour unchanged).
export function createDoLimiter(env) {
  const stub = () => {
    const ns = env && env.COORDINATOR;
    if (!ns || typeof ns.idFromName !== "function") throw new Error("COORDINATOR binding missing");
    return ns.get(ns.idFromName("global"));
  };
  const call = async (path, body) => {
    const res = await stub().fetch(`https://coordinator.internal${path}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => null);
    if (!data || data.ok !== true && res.status !== 429) throw new Error(`coordinator ${res.status}`);
    return data;
  };
  return {
    async check(keyId, limits, nowMs) {
      try {
        return await call("/rate-limit/multi", { key: keyId, limits, nowMs });
      } catch {
        return { ok: false, reason: "unavailable", retryAfterSec: 60, usedDay: 0, remainingDay: null };
      }
    },
    async peek(keyId, nowMs) {
      try {
        return await call("/rate-limit/peek", { key: keyId, nowMs });
      } catch {
        return { usedDay: 0, usedMonth: 0 };
      }
    },
  };
}

async function lookupRecord(env, keyId) {
  if (env && env.V1_KEYS && typeof env.V1_KEYS.get === "function") {
    return (await env.V1_KEYS.get(keyId, "json")) || null;
  }
  if (env && env.V1_KEY_HASHES) {
    let table;
    try { table = typeof env.V1_KEY_HASHES === "string" ? JSON.parse(env.V1_KEY_HASHES) : env.V1_KEY_HASHES; }
    catch { return null; }
    for (const [hash, rec] of Object.entries(table || {})) {
      if (timingSafeEqual(hash, keyId)) return rec;
    }
    return null;
  }
  return undefined; // no directory configured -> fail closed
}

export async function handleV1(request, env, deps = {}) {
  const url = new URL(request.url);
  const path = url.pathname;
  const fetchFn = deps.fetch || fetch;
  const cache = deps.cache !== undefined ? deps.cache : (typeof caches !== "undefined" ? caches.default : null);
  const limiter = deps.limiter || (env && env.COORDINATOR ? createDoLimiter(env) : defaultLimiter);
  const nowMs = deps.now ? deps.now() : Date.now();
  const origin = (env && env.ORIGIN_URL) || "https://api.radarprice.org";

  // 1) Write/money surfaces: 501 any method, before auth (no debit).
  if (V1_DENY.test(path)) return err(501, "not served by parallel read layer");
  const matched = matchV1Route(path);
  if (!matched) return err(404, "not found");
  if (request.method !== "GET" && request.method !== "HEAD") {
    return err(405, "method not allowed", { allow: "GET, HEAD" });
  }
  const { route, capture } = matched;

  // 2) Auth by hash. Header only: a ?key= query key would leak into logs
  //    and cache keys, so it is deliberately not accepted here (the origin
  //    still accepts it until cutover; see README).
  if (!env || !env.V1_KEY_PEPPER) return err(503, "gateway not configured");
  const key = request.headers.get("x-api-key") || "";
  if (!KEY_RE.test(key)) return err(401, "missing or invalid x-api-key");
  const keyId = await keyIdFor(env.V1_KEY_PEPPER, key);
  const rec = await lookupRecord(env, keyId);
  if (rec === undefined) return err(503, "gateway not configured");
  if (!rec || rec.status !== "approved" || (rec.expiresAt && Date.parse(rec.expiresAt) <= nowMs)) {
    return err(401, "key not active (pending, expired or disabled)");
  }

  // 3) Per-key rate limit debit (every request, HITs included).
  const limits = {
    perMin: rec.limits?.perMin ?? Number(env.V1_DEFAULT_PER_MIN || 10),
    daily: rec.limits?.daily ?? Number(env.V1_DEFAULT_DAILY || 200),
    monthly: rec.limits?.monthly ?? null,
  };
  const planName = rec.planName || rec.plan || "Free";
  const lim = await limiter.check(keyId, limits, nowMs);
  const rateHeaders = {
    "x-plan": planName,
    "x-ratelimit-limit-day": String(limits.daily ?? ""),
    "x-ratelimit-remaining-day": String(lim.remainingDay ?? ""),
  };
  if (!lim.ok) {
    const msg = lim.reason === "minute"
      ? `rate limit: ${limits.perMin} requests per minute on the ${planName} plan`
      : lim.reason === "month"
        ? `monthly limit of ${limits.monthly} requests reached on the ${planName} plan`
        : `daily limit of ${limits.daily} requests reached on the ${planName} plan`;
    return err(429, msg, { ...rateHeaders, "retry-after": String(lim.retryAfterSec || 60) });
  }

  // 4) Symbol validation + scope, before any cache/origin touch.
  let sym = "";
  if (route.symbol) {
    sym = String(capture || "").toUpperCase();
    if (!SYMBOLS.has(sym)) return err(404, "unknown symbol", rateHeaders);
    if (!inScope(rec.scopes, sym)) return err(403, "symbol not included in your key scope", rateHeaders);
  }

  const finish = (status, bodyText, headers) => new Response(
    request.method === "HEAD" ? null : bodyText, { status, headers });

  // 5) /v1/usage answered at the edge, exact current field shape.
  if (route.edgeUsage) {
    const peek = limiter.peek ? await limiter.peek(keyId, nowMs) : { usedDay: lim.usedDay };
    const body = JSON.stringify({
      plan: rec.plan, scopes: rec.scopes, usedToday: peek.usedDay,
      dailyLimit: limits.daily ?? null, perMinute: limits.perMin ?? null,
      expiresAt: rec.expiresAt || null,
    });
    return finish(200, body, {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "private, no-store", ...rateHeaders,
    });
  }

  // 6) Shared Cache API (scope-independent bodies only, short TTL).
  const cacheableRoute = route.ttl > 0;
  let cacheReq = null;
  if (cacheableRoute && cache) {
    const u = new URL("https://v1-cache.invalid" + path);
    for (const p of [...route.params].sort()) {
      const v = url.searchParams.get(p);
      if (v !== null) u.searchParams.set(p, v);
    }
    if (sym) u.searchParams.set("__sym", sym);
    cacheReq = new Request(u.toString(), { method: "GET" });
    const hit = await cache.match(cacheReq);
    if (hit) {
      const h = new Headers(hit.headers);
      for (const [k, v] of Object.entries(rateHeaders)) h.set(k, v);
      h.set("x-parallel-cache", "HIT");
      h.set("cache-control", `private, max-age=${rec.freshnessSec || 60}`);
      return finish(hit.status, await hit.text(), h);
    }
  }

  // 7) Origin fetch. Raw key is forwarded ONLY to our own origin (it
  //    re-authenticates there today); when env.V1_ORIGIN_SECRET is set we
  //    instead send an HMAC proxy signature and never forward the key —
  //    that mode needs the matching backend check before cutover.
  const originUrl = new URL(path, origin);
  for (const p of route.params) {
    const v = url.searchParams.get(p);
    if (v !== null) originUrl.searchParams.set(p, v);
  }
  const headers = { accept: "application/json", "x-parallel-layer": "1" };
  if (env.V1_ORIGIN_SECRET) {
    const ts = String(Math.floor(nowMs / 1000));
    const bodyHash = hex(await crypto.subtle.digest("SHA-256", enc.encode("")));
    headers["x-gateway-ts"] = ts;
    headers["x-gateway-proxy-sig"] = await hmacHex(env.V1_ORIGIN_SECRET, `${ts}.PROXY.${path}.${bodyHash}`);
  } else {
    headers["x-api-key"] = key;
  }
  let upstream;
  try {
    upstream = await fetchFn(originUrl.toString(), { method: "GET", headers });
  } catch {
    return err(502, "origin unreachable", rateHeaders);
  }

  const rawText = await upstream.text();
  let bodyText = rawText;
  let parsed = null;
  try { parsed = JSON.parse(rawText); } catch { /* non-JSON handled below */ }
  if (parsed === null || typeof parsed !== "object") {
    // Never relay origin HTML/error pages (they can name providers/hosts).
    return err(502, "origin unreachable", rateHeaders);
  }
  bodyText = JSON.stringify(stripProviderKeys(parsed));

  const cc = upstream.headers.get("cache-control") || "";
  const sMax = /s-maxage=(\d+)/.exec(cc);
  const ttl = Math.min(route.ttl, sMax ? Number(sMax[1]) : route.ttl);
  const store = cacheableRoute && cache && upstream.status === 200 && ttl > 0 && !/no-store/.test(cc);
  if (store) {
    const stored = new Response(bodyText, {
      status: 200,
      headers: { "content-type": "application/json; charset=utf-8", "cache-control": `public, max-age=${ttl}` },
    });
    if (deps.waitUntil) deps.waitUntil(cache.put(cacheReq, stored));
    else await cache.put(cacheReq, stored);
  }

  const outHeaders = {
    "content-type": "application/json; charset=utf-8",
    "cache-control": `private, max-age=${rec.freshnessSec || 60}`,
    "x-parallel-cache": cacheableRoute ? "MISS" : "BYPASS",
    ...rateHeaders,
  };
  const etag = upstream.headers.get("etag");
  if (etag) outHeaders.etag = etag;
  return finish(upstream.status, bodyText, outHeaders);
}
