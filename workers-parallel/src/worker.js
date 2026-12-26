// Radar Price — PARALLEL Cloudflare Workers read layer (slice 1, 2026-12-25).
//
// What this is: a separate, deployable-but-NOT-routed Worker that mirrors the
// public read surface of the current backend (Render) byte-for-byte, serving
// from the Cloudflare Cache API with per-route TTLs taken from the origin's
// own Cache-Control contract, and falling back to the origin on a miss.
// What this is NOT: a replacement backend yet. Slice 2 adds, all disabled
// by default: price-source fetch adapters + sweep (src/adapters.js,
// FEED_SWEEP_ENABLED), batched writes (src/write-batch.js,
// WRITE_TRANSPORT=off) and the authenticated /v1 READ gateway
// (src/v1-gateway.js, hashed keys only). Admin, billing, keys, alerts,
// push, MCP, telegram, cards and video stay on the current backend and
// are refused here. Merging this directory changes nothing live: there is
// no production route in wrangler.toml (see README-AR.md cutover plan).
//
// Asset-mixup guard: every symbol-bearing route is validated against the
// exact 157-symbol catalog (src/catalog-symbols.js, generated from
// catalog.js) BEFORE any origin fetch or cache lookup, and the cache key
// contains the validated symbol, so BTC can never be served ETH's body.
import { SYMBOLS, KIND_OF } from "./catalog-symbols.js";
import { scheduledFeed } from "./fetch-sweep.js";
import { handleV1 } from "./v1-gateway.js";
import { WriteBuffer } from "./write-batch.js";
import { transportFromEnv, writeConfigStatus } from "./write-transport.js";
import { scheduledTelegram } from "./jobs/telegram.mjs";
import { isBillingPath, billingRefusal } from "./jobs/payments.mjs";
import { scheduledVideo, videoConfigStatus } from "./jobs/video.mjs";
import { dispatchAlerts } from "./jobs/alerts.mjs";
import { validateEnv, featureReady } from "./env.js";
import { acquireLease, releaseLease } from "./coordinator.js";

// Durable Object class bound as COORDINATOR in wrangler.toml. The export
// name must match class_name exactly; the DO is reachable only via its
// stub, never via a public route.
export { Coordinator } from "./do/coordinator.mjs";

// Slice 2 batched writes: isolate-local buffer drained by scheduled().
// Default WRITE_TRANSPORT=off => flush is a declared no-op.
export const writeBuffer = new WriteBuffer();

// Route table: path pattern -> { ttlSec (edge), params (allowlisted query) }.
// TTLs mirror the origin headers observed in server.js (s-maxage values):
// overview/crypto-board 10-30s, generic /api 60s, rates 300s, history 300s.
export const ROUTES = [
  { re: /^\/api\/overview$/, ttl: 10, params: ["lite", "since"] },
  { re: /^\/api\/crypto-board$/, ttl: 30, params: [] },
  { re: /^\/api\/crypto(?:\/bitcoin|\/ethereum|\/silverx)?$/, ttl: 10, params: [] },
  { re: /^\/api\/(?:gold|silver|metals|energy|fx|symbols|freshness|forecasts|brief|news|status|cache)$/, ttl: 60, params: [] },
  { re: /^\/api\/rates$/, ttl: 300, params: [] },
  { re: /^\/api\/oilgas\/(?:brent|wti|gas)$/, ttl: 60, params: [] },
  { re: /^\/api\/metals\/([a-z]+)$/, ttl: 60, params: [], metal: true },
  { re: /^\/api\/(?:history|chart|ticks|change)\/([A-Za-z0-9]+)$/, ttl: 300, params: ["range", "days", "limit"], symbol: true },
  { re: /^\/openapi\.json$/, ttl: 3600, params: [] },
  { re: /^\/v1\/plans$/, ttl: 300, params: [] },
];
const METALS = { gold: "GOLD", silver: "SILVER", platinum: "PLATINUM", palladium: "PALLADIUM", copper: "COPPER" };
// Fail-closed: anything stateful/authenticated is explicitly refused here so
// a future route mistake can never silently proxy it through a shared cache.
const DENY = /^\/(?:api\/(?:admin|billing|keys|alerts|push|contact|hit|partners\/click)|mcp|api\/telegram)(?:\/|$)/;

export function matchRoute(pathname) {
  for (const r of ROUTES) {
    const m = r.re.exec(pathname);
    if (m) return { route: r, capture: m[1] || null };
  }
  return null;
}

export function validateSymbol(route, capture) {
  if (route.symbol) {
    const sym = String(capture || "").toUpperCase();
    return SYMBOLS.has(sym) ? sym : null;
  }
  if (route.metal) {
    const sym = METALS[String(capture || "").toLowerCase()];
    return sym && KIND_OF.has(sym) ? sym : null;
  }
  return "";
}

// Normalized cache key: allowlisted params only, sorted; tracking params and
// cache-busters can never fragment or poison the shared entry.
export function cacheKeyUrl(url, route, sym) {
  const u = new URL(url.origin + url.pathname);
  for (const p of [...route.params].sort()) {
    const v = url.searchParams.get(p);
    if (v !== null) u.searchParams.set(p, v);
  }
  if (sym) u.searchParams.set("__sym", sym);
  return u.toString();
}

function json(status, body, extra = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...extra },
  });
}

export async function handle(request, env, deps = {}) {
  const url = new URL(request.url);
  const fetchFn = deps.fetch || fetch;
  const cache = deps.cache !== undefined ? deps.cache : (typeof caches !== "undefined" ? caches.default : null);
  const origin = (env && env.ORIGIN_URL) || "https://api.radarprice.org";

  // Health = process up + safe config summary (never secret values).
  // Readiness = 503 when any enabled feature is misconfigured, so a
  // half-configured shadow deploy can never look ready. Neither
  // endpoint touches the origin or any binding.
  if (url.pathname === "/__parallel/health" || url.pathname === "/__parallel/ready") {
    if (request.method !== "GET" && request.method !== "HEAD") {
      return json(405, { error: "method not allowed" }, { allow: "GET, HEAD" });
    }
    const v = validateEnv(env || {});
    const body = {
      ok: v.ok, layer: "workers-parallel", symbols: SYMBOLS.size, routes: ROUTES.length,
      features: v.features, errors: v.errors, warnings: v.warnings,
      write: { ...writeConfigStatus(env || {}), buffered: writeBuffer.size },
      jobs: { telegram: (env||{}).TELEGRAM_PARALLEL_ENABLED === "1", video: videoConfigStatus(env || {}),
        alerts: (env||{}).ALERTS_PARALLEL_ENABLED === "1", payments: "refused-501" },
      ts: Date.now(),
    };
    const status = url.pathname === "/__parallel/ready" && !v.ok ? 503 : 200;
    return request.method === "HEAD"
      ? new Response(null, { status, headers: { "cache-control": "no-store" } })
      : json(status, body);
  }
  if (isBillingPath(url.pathname)) return billingRefusal();
  // Fail-closed config gate: a broken origin config is a declared 503,
  // never an uncaught throw (500) per request.
  const validation = validateEnv(env || {});
  if (!featureReady(validation, "origin")) {
    return json(503, { error: "parallel layer misconfigured" });
  }
  // Authenticated /v1 reads -> slice-2 gateway (money/write refused there).
  // /v1/plans stays public below (no key, as on the origin today).
  if ((url.pathname === "/v1" || url.pathname.startsWith("/v1/")) && url.pathname !== "/v1/plans") {
    // Exact global limiting: the gateway selects its COORDINATOR DO
    // limiter itself when the binding exists (slice 4), else the
    // isolate-local limiter; deps.limiter still wins if given.
    return handleV1(request, env, deps);
  }
  if (DENY.test(url.pathname)) return json(501, { error: "not served by parallel read layer" });
  const matched = matchRoute(url.pathname);
  if (!matched) return json(404, { error: "not found" });
  if (request.method !== "GET" && request.method !== "HEAD") {
    return json(405, { error: "method not allowed" }, { allow: "GET, HEAD" });
  }
  const sym = validateSymbol(matched.route, matched.capture);
  if (sym === null) return json(404, { error: "unknown symbol" });

  // A request carrying credentials must never read or write the shared cache.
  const credentialed = request.headers.has("authorization") || request.headers.has("x-api-key") || request.headers.has("cookie");
  const key = cacheKeyUrl(url, matched.route, sym);
  const cacheReq = new Request(key, { method: "GET" });

  if (cache && !credentialed) {
    const hit = await cache.match(cacheReq);
    if (hit) {
      const h = new Headers(hit.headers);
      h.set("x-parallel-cache", "HIT");
      return new Response(request.method === "HEAD" ? null : hit.body, { status: hit.status, headers: h });
    }
  }

  const originUrl = new URL(url.pathname, origin);
  for (const p of matched.route.params) {
    const v = url.searchParams.get(p);
    if (v !== null) originUrl.searchParams.set(p, v);
  }
  let upstream;
  try {
    upstream = await fetchFn(originUrl.toString(), {
      method: "GET",
      headers: { accept: "application/json", "x-parallel-layer": "1" },
      cf: { cacheTtl: matched.route.ttl, cacheEverything: true },
    });
  } catch {
    if (cache && !credentialed) {
      const stale = await cache.match(cacheReq, { ignoreMethod: true });
      if (stale) {
        const h = new Headers(stale.headers);
        h.set("x-parallel-cache", "STALE-IF-ERROR");
        return new Response(stale.body, { status: stale.status, headers: h });
      }
    }
    return json(502, { error: "origin unreachable" });
  }

  const body = await upstream.arrayBuffer();
  const headers = new Headers();
  for (const name of ["content-type", "etag", "last-modified"]) {
    const v = upstream.headers.get(name);
    if (v) headers.set(name, v);
  }
  // Never widen freshness beyond the origin's own s-maxage.
  const cc = upstream.headers.get("cache-control") || "";
  const sMax = /s-maxage=(\d+)/.exec(cc);
  const ttl = Math.min(matched.route.ttl, sMax ? Number(sMax[1]) : matched.route.ttl);
  const cacheable = upstream.status === 200 && !credentialed && !/no-store|private/.test(cc);
  headers.set("cache-control", cacheable ? `public, max-age=0, s-maxage=${ttl}, stale-while-revalidate=${ttl * 3}` : "no-store");
  headers.set("x-parallel-cache", "MISS");
  if (sym) headers.set("x-parallel-symbol", sym);

  const response = new Response(body, { status: upstream.status, headers });
  if (cache && cacheable) {
    const stored = new Response(body, { status: 200, headers: { ...Object.fromEntries(headers), "cache-control": `public, max-age=${ttl}` } });
    if (deps.waitUntil) deps.waitUntil(cache.put(cacheReq, stored));
    else await cache.put(cacheReq, stored);
  }
  return request.method === "HEAD" ? new Response(null, { status: response.status, headers }) : response;
}

// Cron warm-up (every minute in wrangler.toml): keeps the three hottest
// public payloads resident per colo so first-hit latency after TTL expiry
// is paid by cron, not by a visitor. 3 fetches/min = 129,600 origin
// fetches/month worst case if every colo ran it; in practice cron runs in
// one colo, so ~4,320/month per payload — see tools/load-model.mjs.
export const WARM_PATHS = ["/api/overview", "/api/rates", "/api/symbols"];
export async function scheduled(env, deps = {}) {
  const validation = validateEnv(env || {});
  // Single-runner lease when the coordinator is bound (dedicated
  // "cron-lease" DO instance, src/coordinator.js); a second colo's
  // cron tick becomes a declared skip instead of a double sweep/flush.
  // Unbound = today's isolate-local behaviour. Coordinator failure
  // fails closed: skip the tick rather than risk a double run.
  const holder = deps.holder || `cron-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  let lease = null;
  try { lease = await acquireLease(env || {}, holder, deps.leaseTtlMs || 600_000); }
  catch { lease = { acquired: false, reason: "coordinator-unreachable" }; }
  if (lease && !lease.acquired) {
    return { skipped: "lease-held", warmed: [], feed: null, write: null, jobs: null };
  }
  try {
    return await scheduledInner(env, deps, validation);
  } finally {
    if (lease && lease.acquired) { try { await releaseLease(env || {}, lease.token); } catch { /* lease expires */ } }
  }
}

async function scheduledInner(env, deps, validation) {
  const origin = (env && env.ORIGIN_URL) || "https://api.radarprice.org";
  for (const p of WARM_PATHS) {
    await handle(new Request(new URL(p, "https://parallel.invalid").toString()), { ...env, ORIGIN_URL: origin }, deps);
  }
  // Slice 2 price-source sweep: no-op unless FEED_SWEEP_ENABLED="1" and
  // FEED_SLOTS_JSON is configured (src/fetch-sweep.js).
  // A feed config/sweep error is reported, never thrown: it must not
  // block the write flush or the slice-5 jobs below.
  let feed;
  if (!featureReady(validation, "feed")) {
    feed = { enabled: false, reason: "config-error",
             errors: validation.errors.filter((e) => e.feature === "feed").map((e) => e.code) };
  } else {
    try { feed = await scheduledFeed(env || {}, deps.feedDeps || {}); }
    catch (e) { feed = { enabled: true, reason: "sweep-error", error: String(e.message || e) }; }
  }
  // Slice 2 batched-write flush: one batch = one DB statement. Off unless
  // WRITE_TRANSPORT configured; failure reported, never breaks warming.
  let write;
  try {
    if (!featureReady(validation, "write")) {
      // Includes dry-run without ALLOW_DRY_RUN=1: refuse, drop nothing.
      write = { status: "config-error",
                errors: validation.errors.filter((e) => e.feature === "write").map((e) => e.code),
                buffered: (deps.writeBuffer || writeBuffer).size, statementsUpperBound: 0 };
    } else {
      const transport = deps.writeTransport !== undefined
        ? deps.writeTransport : transportFromEnv(env || {}, deps);
      const buffer = deps.writeBuffer || writeBuffer;
      // Wire the sweep into the write buffer (previously unwired: feed
      // results were counted and discarded). Only when a transport is
      // configured, so an off write path never accumulates stale rows.
      let enqueued = null;
      if (transport && feed && Array.isArray(feed.results)) {
        enqueued = buffer.enqueueMany(
          feed.results.filter((r) => r.ok)
            .map((r) => ({ symbol: r.symbol, price: r.price, ts: r.ts, sourceSlot: r.sourceSlot })),
          deps.nowMs ?? Date.now(),
        );
      }
      write = transport
        ? { ...(await buffer.flush(transport, { sleep: deps.sleep, rng: deps.rng })), enqueued }
        : { status: "off", buffered: buffer.size, statementsUpperBound: 0 };
    }
  } catch (e) {
    write = { status: "config-error", error: String(e.message || e), statementsUpperBound: 0 };
  }
  // Slice 5 jobs: all OFF by default (env-gated), failure never breaks cron.
  const jobs = {};
  for (const [name, fn] of [["telegram", scheduledTelegram], ["video", scheduledVideo], ["alerts", dispatchAlerts]]) {
    try { jobs[name] = await fn(env || {}, (deps.jobsDeps || {})[name] || {}); }
    catch (e) { jobs[name] = { status: "error", error: String(e.message || e) }; }
  }
  // Feed results can carry prices; the scheduled summary stays counts-only.
  const { results: _results, ...feedSummary } = feed || {};
  return { warmed: WARM_PATHS, feed: feedSummary, write, jobs };
}

export default {
  fetch(request, env, ctx) {
    return handle(request, env, { waitUntil: ctx && ctx.waitUntil ? ctx.waitUntil.bind(ctx) : null });
  },
  scheduled(_event, env, ctx) {
    ctx.waitUntil(scheduled(env));
  },
};
