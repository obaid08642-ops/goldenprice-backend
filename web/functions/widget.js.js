// Proxy /widget.js to the backend widget script — the script variant of
// the embed. Same pattern as the card proxy
// (web/functions/api/card/[[path]].js): _redirects cannot proxy to an
// external origin, so the script is served through this Function and
// sites paste a radarprice.org URL while the script itself stays on the
// backend. The doubled extension is the Pages Functions convention for
// handling a path that itself ends in .js: this file serves /widget.js.
// (No static asset named widget.js exists in web/public, so nothing
// competes for the path.)
import { SHARED_CACHE_CONTROL, sharedCacheControl, edgeCacheLookup, edgeCacheStore } from "./_lib/edge-cache.js";

export async function onRequest(context) {
  // A script embed is read-only: never forward a body-less POST/PUT to the
  // backend and never let an error (or a backend Set-Cookie) ride the
  // public cache — a cached 404/500 would break every embed for 5 minutes.
  if (context.request.method !== "GET" && context.request.method !== "HEAD")
    return new Response("/* method not allowed */", { status: 405, headers: { "content-type": "application/javascript", allow: "GET, HEAD", "cache-control": "no-store" } });
  const url = new URL(context.request.url);
  // 0410: confine the proxy to its mount AFTER URL normalisation —
  // encoded dot segments (/widget.js/%2e%2e/api/...) collapse in
  // url.pathname to a path outside /widget.js, and concatenating it raw
  // would forward the request to an arbitrary backend route under the
  // site domain.
  if (url.pathname !== "/widget.js")
    return new Response("/* not found */", { status: 404, headers: { "content-type": "application/javascript", "cache-control": "no-store" } });
  // 153: the backend handler serves one static script and reads no
  // query parameter, so forwarding url.search only fragmented the
  // public cache — every invented ?x= was a distinct cache key that
  // missed shared caches and re-hit the backend, and an unbounded
  // query rode along verbatim. The canonical script URL is the bare
  // path; drop the query (the fragment never reaches a server).
  const target = "https://goldenprice-backend.onrender.com" + url.pathname;
  // Edge cache (see _lib/edge-cache.js): the canonical bare path is
  // the whole key; only the validated JS 200 below is ever stored,
  // and conditional/auth requests bypass lookup inside the helper.
  const edge = await edgeCacheLookup(context, "/widget.js",
    (r) => /^(?:application|text)\/(?:x-)?(?:java|ecma)script\s*(?:;|$)/i.test((r.headers.get("content-type") || "").trim()));
  if (edge.hit) return edge.hit;
  let res;
  try {
    // 0305: bounded wait (15 s, client-read parity) — see embed/[symbol].js.
    // 1155: never follow an upstream redirect server-side (1145 closed
    // this for the authenticated proxies; the public ones still
    // followed). A backend 3xx to another origin returned that
    // origin's JavaScript as /widget.js under the public 300 s cache
    // — script that then executes in every embedding site's origin.
    // Redirects are handled manually below instead.
    res = await fetch(target, {
      method: context.request.method,
      redirect: "manual",
      // 0320: forward the client's validators — without them every
      // revalidation re-downloaded the full body (the upstream could
      // never answer 304), and the 304 branch below forced no-store.
      headers: { accept: context.request.headers.get("accept") || "application/javascript,*/*", ...(context.request.headers.get("if-none-match") ? { "if-none-match": context.request.headers.get("if-none-match") } : {}), ...(context.request.headers.get("if-modified-since") ? { "if-modified-since": context.request.headers.get("if-modified-since") } : {}) },
      signal: typeof AbortSignal.timeout === "function" ? AbortSignal.timeout(15000) : undefined,
    });
  } catch {
    return new Response("/* widget upstream unavailable */", { status: 502, headers: { "content-type": "application/javascript", "cache-control": "no-store" } });
  }
  // 1155: a same-backend redirect inside this mount is handed back
  // rewritten onto the site origin (the client re-asks through this
  // proxy); a redirect anywhere else — another origin, an http
  // downgrade, a backend path outside /widget.js, or an unparseable
  // Location — is the same no-store 502 a thrown fetch answers,
  // never followed and never handed out (handing it out would let
  // the browser follow it to the foreign script anyway).
  if ([301, 302, 303, 307, 308].includes(res.status)) {
    let loc = null;
    try { loc = new URL(res.headers.get("location") || "", "https://goldenprice-backend.onrender.com"); } catch { loc = null; }
    if (loc && loc.origin === "https://goldenprice-backend.onrender.com" && loc.pathname === "/widget.js")
      // 153: same query discipline on the way back — a redirect
      // target carrying an invented query would re-fragment the
      // cache key the strip above just canonicalised.
      return new Response(null, { status: res.status, headers: { location: url.origin + loc.pathname, "cache-control": "no-store" } });
    return new Response("/* widget upstream unavailable */", { status: 502, headers: { "content-type": "application/javascript", "cache-control": "no-store" } });
  }
  // 0630: only a JavaScript body is the widget script. A wake/error
  // HTML page (or a JSON body) answering 200 used to be served as
  // /widget.js under the public 300 s cache below — or under its own
  // longer public cache-control, which the absent-only set never
  // overrode — pinning a broken embed in shared caches (the openapi
  // proxy got this content-type gate in 0215, the card proxy's img
  // variant in 0625; this script proxy did not). A non-JS 200 is an
  // upstream error: the same no-store 502 a thrown fetch answers.
  // 304 is untouched — it carries no body and refreshes the client's
  // stored script.
  if (res.status === 200 &&
      !/^(?:application|text)\/(?:x-)?(?:java|ecma)script\s*(?:;|$)/i
        .test((res.headers.get("content-type") || "").trim()))
    return new Response("/* widget upstream unavailable */", { status: 502, headers: { "content-type": "application/javascript", "cache-control": "no-store" } });
  const headers = new Headers(res.headers);
  headers.delete("set-cookie");
  // 1205: Refresh is a redirect channel 1145/1155 did not close — those
  // rounds stopped Location redirects being followed server-side or
  // handed out, but an upstream 200 carrying "Refresh: 0; url=<other
  // origin>" passed through untouched (only set-cookie was stripped),
  // and a browser receiving it as a document response navigates there:
  // the embed iframe and the card html/share landing document directly,
  // the other surfaces when navigated to — under the public 300 s cache
  // where that applies. No surface here has a legitimate Refresh (an
  // embed self-reload belongs in its HTML body, untouched); strip it
  // with the same unconditional discipline as set-cookie.
  headers.delete("refresh");
  // 1215: Clear-Site-Data is the destructive sibling of the strips
  // above — an upstream 200 carrying it (e.g. "*") passed through
  // untouched, and a browser receiving it under the site origin
  // clears that origin's cookies (the pref mirror included),
  // storage and cache: the embed iframe and card landing document
  // directly, the other surfaces when navigated to or fetched —
  // under the public 300 s cache where that applies, and card
  // stored it in the edge cache and 24 h stale copy. No surface
  // here has a legitimate Clear-Site-Data (auth is x-api-key, no
  // site session exists for the backend to clear); strip it with
  // the same unconditional discipline as set-cookie/refresh.
  headers.delete("clear-site-data");
  // 1225: Strict-Transport-Security is the site origin's own policy
  // (public/_headers pins max-age=31536000; includeSubDomains) — the
  // backend's copy, meant for its own host, still passed through
  // untouched, and a browser receiving it under the site domain
  // applies it to the site host instead: max-age=0 unpins the site,
  // a shorter backend value silently halves the pin, and an
  // includeSubDomains/preload value over-pins subdomains the site
  // never chose — under the public 300 s cache where that applies,
  // and card stored it in the edge cache and 24 h stale copy. No
  // surface here has a legitimate upstream HSTS; strip it with the
  // same unconditional discipline as set-cookie/refresh/clear-site-data.
  headers.delete("strict-transport-security");
  // 1230: Cross-Origin-Resource-Policy is the embedding channel the
  // strips above did not close — these surfaces exist to be consumed
  // cross-origin (the widget script pasted into other sites, the card
  // image hotlinked/shared, the embed document), but an upstream
  // same-origin/same-site value (a common server default, meant for
  // the backend's own host) passed through untouched, and a browser
  // loading the widget script or card image no-cors from another
  // origin blocks the load outright — the embed breaks on exactly
  // the sites it was pasted into. Under the public 300 s cache where
  // that applies, and card stored it in the edge cache and 24 h
  // stale copy. No surface here has a legitimate upstream CORP
  // (reading stays governed by CORS/SOP and the x-api-key gate);
  // strip it with the same unconditional discipline as
  // set-cookie/refresh/clear-site-data/strict-transport-security.
  headers.delete("cross-origin-resource-policy");
  // 1240: framing is the channel the strips above did not close —
  // the embed document exists to be iframed by third-party sites
  // (the widget page hands out exactly that snippet), but an
  // upstream X-Frame-Options DENY/SAMEORIGIN or CSP frame-ancestors
  // 'none'/'self' (common server defaults, meant for the backend's
  // own host) passed through untouched, and the browser refuses to
  // frame the embed on exactly the sites it was pasted into. The
  // site's own framing policy in public/_headers covers static
  // assets only — Pages does not apply _headers to Function
  // responses — so the upstream value was the only one served here.
  // Under the public 300 s cache where that applies, and card
  // stored it in the edge cache and 24 h stale copy. Strip
  // X-Frame-Options unconditionally like the headers above, and
  // remove only the frame-ancestors directive from an upstream CSP:
  // the rest of that policy is the backend's document policy and
  // stays (deleting the whole CSP is a wider policy decision).
  headers.delete("x-frame-options");
  const upstreamCsp = headers.get("content-security-policy");
  if (upstreamCsp && /(^|[;,\s])frame-ancestors(\s|;|,|$)/i.test(upstreamCsp)) {
    const cleanedCsp = upstreamCsp.split(",").map((policy) => policy.split(";").map((d) => d.trim())
      .filter((d) => d && !/^frame-ancestors(\s|$)/i.test(d)).join("; ")).filter(Boolean).join(", ");
    if (cleanedCsp) headers.set("content-security-policy", cleanedCsp);
    else headers.delete("content-security-policy");
  }
  // 1250: download/isolation is the channel the strips above did
  // not close — an upstream Content-Disposition: attachment turns
  // the embed/card document into a download instead of the framed/
  // shared page it exists to be, upstream Cross-Origin-Opener-
  // Policy/Cross-Origin-Embedder-Policy values meant for the
  // backend's own host isolate this document (COEP require-corp
  // blocks its subresources that carry no CORP), and an upstream
  // Permissions-Policy arbitrarily disables (or permits) browser
  // features here. The site's own Permissions-Policy in
  // public/_headers covers static assets only — Pages does not
  // apply _headers to Function responses — so the upstream value
  // was the only one served here. Under the public 300 s cache
  // where that applies, and card stored it in the edge cache and
  // 24 h stale copy. No surface here is a download and none has a
  // legitimate upstream isolation/feature policy; strip all four
  // unconditionally like the headers above. Setting the site's
  // own COOP/COEP/Permissions-Policy on Functions is a wider
  // owner policy decision, not bundled here.
  headers.delete("content-disposition");
  headers.delete("cross-origin-opener-policy");
  headers.delete("cross-origin-embedder-policy");
  headers.delete("permissions-policy");
  // Cache-metadata strips (the openapi 157 / mcp discipline these
  // public proxies missed): the body below is buffered decoded, so an
  // upstream content-encoding no longer describes it — served verbatim
  // under the public cache, a browser gunzips plain script/HTML and
  // the embed breaks on every site that pasted it. Expires/Age rode
  // along the same way: an upstream Age past the 300 s max-age makes
  // the fresh copy stale on arrival, defeating the public cache this
  // proxy exists to feed. Vary named request headers this proxy never
  // forwards (cookie, accept-encoding — fetch negotiates its own), so
  // it only fragmented or disabled shared-cache reuse of a response
  // that cannot vary by them here. Cache-Control itself is untouched:
  // the backend's TTL choice for its own script/document stays.
  headers.delete("expires");
  headers.delete("age");
  headers.delete("vary");
  headers.delete("content-encoding");
  if (res.status === 200) {
    // Shared-cache policy: pinned when upstream sent none, upstream
    // max-age respected (as s-maxage too) when it did, untouched when
    // upstream forbade shared caching (private/no-store/no-cache —
    // edgeCacheStore then stores nothing either).
    const shared = sharedCacheControl(headers.get("cache-control"));
    if (shared) headers.set("cache-control", shared);
  }
  // 0315: force no-store on errors — an upstream error carrying its own
  // public cache-control used to ride it (the absent-only set above
  // never fired), pinning a broken embed/script in shared caches.
  // 0320: a 304 is not an error — it refreshes the client's stored copy,
  // so it keeps the upstream cache-control (or the same 300 s default).
  else if (res.status === 304) { if (!headers.has("cache-control")) headers.set("cache-control", SHARED_CACHE_CONTROL); }
  else headers.set("cache-control", "no-store");
  // 0305: null-body statuses throw on the proxied stream (0218 class).
  const nullBody = res.status === 204 || res.status === 205 || res.status === 304;
  if (nullBody || context.request.method === "HEAD")
    return new Response(null, { status: res.status, headers });
  // 153: the upstream body was streamed through unbounded — the
  // real script is under 1 KiB, so a buggy or compromised upstream
  // answering megabytes of JavaScript (or an endless chunked body)
  // was served verbatim under the public cache to every embedding
  // site. Buffer with a hard cap instead: a declared length over
  // the cap is refused unread, a streamed body is cancelled the
  // chunk it crosses, and either is the same no-store 502 a thrown
  // fetch answers. 256 KiB is two orders over the real script, so
  // legitimate growth is untouched.
  const MAX_BODY = 256 * 1024;
  const declared = Number(headers.get("content-length"));
  if (Number.isFinite(declared) && declared > MAX_BODY) {
    try { await res.body?.cancel(); } catch { /* already closed */ }
    return new Response("/* widget upstream unavailable */", { status: 502, headers: { "content-type": "application/javascript", "cache-control": "no-store" } });
  }
  if (!res.body) return new Response(null, { status: res.status, headers });
  const chunks = [];
  let total = 0;
  try {
    const reader = res.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > MAX_BODY) {
        try { await reader.cancel(); } catch { /* already closed */ }
        return new Response("/* widget upstream unavailable */", { status: 502, headers: { "content-type": "application/javascript", "cache-control": "no-store" } });
      }
      chunks.push(value);
    }
  } catch {
    return new Response("/* widget upstream unavailable */", { status: 502, headers: { "content-type": "application/javascript", "cache-control": "no-store" } });
  }
  const body = new Uint8Array(total);
  let off = 0;
  for (const c of chunks) { body.set(c, off); off += c.byteLength; }
  headers.set("content-length", String(total));
  return edgeCacheStore(context, edge, new Response(body, { status: res.status, headers }));
}
