// Shared Cache API (caches.default) discipline for the public proxy
// Functions (oembed, embed, widget.js, openapi.json), mirroring the
// card proxy's edge cache. Verified live 2027-01-02: a Cloudflare
// cache rule in front of Pages does NOT front-cache Function
// responses (repeat requests stayed DYNAMIC/MISS), so every repeat
// re-invoked the Function AND re-fetched the Render backend. A
// caches.default hit still runs the Function (the invocation itself
// is not saved — only a CDN hit in front of the Function could do
// that), but it answers from the edge copy: no backend fetch, no
// Render egress/limiter pressure, and edge latency instead of a
// backend round-trip. The s-maxage below additionally lets any
// shared cache that CAN sit in front (the zone cache rule, other
// CDNs) reuse the response without invoking at all.
//
// Safety contract, same as card:
//   * GET only — HEAD/POST/etc. never read or write the cache;
//   * only 200s with a public shared-cache Cache-Control are stored
//     (errors, redirects, private/no-store/no-cache never enter);
//   * requests carrying Authorization/Cookie or conditional
//     validators (If-None-Match/If-Modified-Since) bypass lookup, so
//     auth-scoped or revalidation semantics can never be answered
//     from a shared copy;
//   * the key is host + canonical path/query only (each caller
//     canonicalises its query first), so invented parameters cannot
//     fragment entries and one domain's copy never serves the other;
//   * a hit is re-validated (status, content-type predicate the
//     caller enforces on fresh 200s, s-maxage present, no
//     set-cookie/refresh/clear-site-data) before it is served, so an
//     entry stored by older code cannot resurrect stripped headers;
//   * every cache operation failure is swallowed — a broken cache
//     degrades to the plain proxy path, never to a 502.

// Pinned shared-cache policy for cacheable 200s: browsers keep the
// documented 300 s max-age; shared caches get the same 300 s as
// s-maxage plus a bounded stale window so a repeat during backend
// slowness/outage still answers instead of stampeding Render.
export const SHARED_CACHE_CONTROL =
  "public, max-age=300, s-maxage=300, stale-while-revalidate=600, stale-if-error=86400";

// Augment an upstream Cache-Control for shared caching, or return
// null when the upstream forbids it (private/no-store/no-cache —
// the caller then leaves the header untouched and stores nothing).
// Absent header -> the pinned policy. Present header -> the
// backend's own max-age is respected as the s-maxage too, and the
// stale directives are appended only when missing.
export function sharedCacheControl(existing) {
  if (!existing) return SHARED_CACHE_CONTROL;
  const cc = existing.toLowerCase();
  if (/(^|,)\s*(private|no-store|no-cache)\b/.test(cc)) return null;
  const maxAge = /(?:^|,)\s*max-age=(\d+)/.exec(cc);
  const parts = [existing.replace(/,\s*$/, "")];
  if (!/(^|,)\s*public\b/.test(cc)) parts.unshift("public");
  if (!/(^|,)\s*s-maxage=/.test(cc))
    parts.push(`s-maxage=${maxAge ? maxAge[1] : 300}`);
  if (!/(^|,)\s*stale-while-revalidate=/.test(cc))
    parts.push("stale-while-revalidate=600");
  if (!/(^|,)\s*stale-if-error=/.test(cc))
    parts.push("stale-if-error=86400");
  return parts.join(", ");
}

const FORBIDDEN_HIT_HEADERS = ["set-cookie", "refresh", "clear-site-data"];

// Look up the canonical key. Returns { cache, key, hit } — cache/key
// are null when this request must not use the cache at all (non-GET,
// auth/cookie/validators, no Cache API in this runtime); hit is the
// validated stored Response or null. `validType(response)` is the
// caller's fresh-200 content-type gate, re-applied to the hit.
export async function edgeCacheLookup(context, keyPath, validType) {
  const none = { cache: null, key: null, hit: null };
  const { request } = context;
  if (request.method !== "GET") return none;
  if (request.headers.has("authorization") || request.headers.has("cookie") ||
      request.headers.has("if-none-match") || request.headers.has("if-modified-since"))
    return none;
  if (typeof caches === "undefined" || !caches.default) return none;
  const url = new URL(request.url);
  const cache = caches.default;
  const key = new Request(
    `https://edge-cache.internal/${url.host}${keyPath}`, { method: "GET" });
  let hit = null;
  try { hit = await cache.match(key); } catch { hit = null; }
  if (hit) {
    const cc = (hit.headers.get("cache-control") || "").toLowerCase();
    const ok = hit.status === 200 && validType(hit) &&
      /(^|,)\s*s-maxage=\d+/.test(cc) &&
      !/(^|,)\s*(private|no-store|no-cache)\b/.test(cc) &&
      FORBIDDEN_HIT_HEADERS.every((h) => !hit.headers.has(h));
    if (!ok) hit = null;
  }
  return { cache, key, hit };
}

// Store a fresh response under the lookup's key. Only a 200 whose
// final Cache-Control is public + s-maxage (i.e. sharedCacheControl
// approved it) and which carries no set-cookie is ever stored;
// anything else is a no-op. Returns the response for chaining.
export function edgeCacheStore(context, entry, response) {
  if (!entry?.cache || !entry.key || response.status !== 200) return response;
  const cc = (response.headers.get("cache-control") || "").toLowerCase();
  if (!/(^|,)\s*public\b/.test(cc) || !/(^|,)\s*s-maxage=\d+/.test(cc) ||
      /(^|,)\s*(private|no-store|no-cache)\b/.test(cc) ||
      response.headers.has("set-cookie"))
    return response;
  const put = Promise.resolve()
    .then(() => entry.cache.put(entry.key, response.clone()))
    .catch(() => { /* cache write failure: response already served */ });
  if (typeof context.waitUntil === "function") context.waitUntil(put);
  return response;
}
