// Proxy /oembed to the backend oEmbed provider (server.js GET /oembed,
// builder in oembed.js). Same pattern as the embed/widget proxies:
// _redirects cannot proxy to an external origin, so consumers query
// radarprice.org/oembed?url=... while the catalog lookup and response
// stay on the backend — no catalog copy at the edge to drift.
//
// Header discipline is an allowlist, stricter than the strip-lists in
// the sibling proxies: only content-type, cache-control, etag and the
// CORS grant are re-emitted, so set-cookie/refresh/HSTS/CORP/framing/
// isolation/cache-metadata headers from the backend origin can never
// ride this response under the site domain.
import { SHARED_CACHE_CONTROL, edgeCacheLookup, edgeCacheStore } from "./_lib/edge-cache.js";

export async function onRequest(context) {
  if (context.request.method !== "GET" && context.request.method !== "HEAD")
    return new Response(JSON.stringify({ error: "method not allowed" }),
      { status: 405, headers: { "content-type": "application/json", allow: "GET, HEAD", "cache-control": "no-store" } });
  const url = new URL(context.request.url);
  // Confine the proxy to its mount after URL normalisation (encoded
  // dot segments collapse in url.pathname) — exactly /oembed.
  if (url.pathname !== "/oembed")
    return new Response(JSON.stringify({ error: "not found" }),
      { status: 404, headers: { "content-type": "application/json", "cache-control": "no-store" } });
  // Canonical query: the backend reads exactly url/format/maxwidth/
  // maxheight. Forwarding url.search verbatim would fragment the
  // public cache on invented parameters (embed proxy lesson, 154).
  // Duplicates join with "," first, mirroring how the backend
  // stringifies a repeated parameter; a nested key (url[x]=) poisons
  // its parameter the same way an object value would there.
  const joined = (k) => { const v = url.searchParams.getAll(k); return v.length ? v.join(",") : null; };
  const poisoned = (k) => { for (const key of url.searchParams.keys()) if (key.startsWith(k + "[")) return true; return false; };
  const q = new URLSearchParams();
  for (const k of ["url", "format", "maxwidth", "maxheight"]) {
    const v = poisoned(k) ? null : joined(k);
    if (v != null && v !== "") q.set(k, v);
  }
  const qs = q.toString();
  // Edge cache (see _lib/edge-cache.js): repeat canonical URLs answer
  // from caches.default instead of re-fetching Render. Only the JSON
  // 200 below is ever stored; errors keep their no-store discipline.
  const edge = await edgeCacheLookup(context, `/oembed${qs ? `?${qs}` : ""}`,
    (r) => /^(?:application|text)\/(?:[\w.+-]+\+)?json\s*(?:;|$)/i.test((r.headers.get("content-type") || "").trim()));
  if (edge.hit) return edge.hit;
  const target = "https://goldenprice-backend.onrender.com/oembed" + (qs ? `?${qs}` : "");
  let res;
  try {
    res = await fetch(target, {
      method: context.request.method,
      redirect: "manual", // never follow an upstream redirect server-side
      headers: { accept: "application/json" },
      signal: typeof AbortSignal.timeout === "function" ? AbortSignal.timeout(15000) : undefined,
    });
  } catch {
    return new Response(JSON.stringify({ error: "oembed upstream unavailable" }),
      { status: 502, headers: { "content-type": "application/json", "cache-control": "no-store" } });
  }
  // Only the provider's own statuses pass through, and only as JSON:
  // a wake/error HTML page (or a redirect) is an upstream error, the
  // same no-store 502 a thrown fetch answers — never handed out under
  // the public cache.
  const jsonType = /^(?:application|text)\/(?:[\w.+-]+\+)?json\s*(?:;|$)/i
    .test((res.headers.get("content-type") || "").trim());
  if (![200, 400, 404, 501].includes(res.status) || (res.status === 200 && !jsonType))
    return new Response(JSON.stringify({ error: "oembed upstream unavailable" }),
      { status: 502, headers: { "content-type": "application/json", "cache-control": "no-store" } });
  const headers = new Headers({
    "content-type": "application/json; charset=utf-8",
    "access-control-allow-origin": "*",
    // Success is cacheable for the card's own TTL; errors never ride
    // the public cache (a cached 404 would break discovery for a
    // page that later becomes embeddable).
    "cache-control": res.status === 200 ? SHARED_CACHE_CONTROL : "no-store",
  });
  const etag = res.headers.get("etag");
  if (etag) headers.set("etag", etag);
  if (context.request.method === "HEAD")
    return new Response(null, { status: res.status, headers });
  // Buffer with a hard cap: a real oEmbed document is well under
  // 1 KiB; an unbounded upstream body must not stream through under
  // the public cache.
  const MAX_BODY = 64 * 1024;
  const declared = Number(res.headers.get("content-length"));
  if (!res.body || (Number.isFinite(declared) && declared > MAX_BODY)) {
    try { await res.body?.cancel(); } catch { /* 502 below */ }
    return new Response(JSON.stringify({ error: "oembed upstream unavailable" }),
      { status: 502, headers: { "content-type": "application/json", "cache-control": "no-store" } });
  }
  const reader = res.body.getReader();
  const chunks = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_BODY) {
      try { await reader.cancel(); } catch { /* 502 below */ }
      return new Response(JSON.stringify({ error: "oembed upstream unavailable" }),
        { status: 502, headers: { "content-type": "application/json", "cache-control": "no-store" } });
    }
    chunks.push(value);
  }
  const body = new Uint8Array(total);
  let off = 0;
  for (const c of chunks) { body.set(c, off); off += c.byteLength; }
  return edgeCacheStore(context, edge, new Response(body, { status: res.status, headers }));
}
