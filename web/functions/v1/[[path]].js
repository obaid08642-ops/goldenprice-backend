// Proxy /v1/* to the backend API, so the paid API is served under the
// site's own domain (https://radarprice.org/v1/...). Requests genuinely
// terminate at Cloudflare's edge and are forwarded to the Render backend —
// the backend's x-api-key gate, plan quotas and scope checks are unchanged
// and still enforced by the backend on every request.
// Same pattern as the share-card proxy (web/functions/api/card/[[path]].js):
// Cloudflare Pages _redirects cannot proxy to an external origin, so
// cross-origin proxying is done with a Function instead.
// Authenticated, quota-counted responses are NEVER cached: no cache headers
// are added, and cache-control is forced to no-store on the way out.
// 0218: a backend outage used to throw out of the Function, so API clients
// got Cloudflare's HTML error page instead of JSON; and a null-body status
// (204/205/304, e.g. an If-None-Match revalidation) made the Response
// constructor throw on the proxied stream. Both now answer in API shape.
export async function onRequest(context) {
  const { request } = context;
  const url = new URL(request.url);
  // 0410: confine the proxy to its mount AFTER URL normalisation —
  // encoded dot segments (/v1/%2e%2e/api/...) collapse in url.pathname
  // to a path outside /v1, and concatenating it raw would forward the
  // request to an arbitrary backend route under the site domain.
  if (url.pathname !== "/v1" && !url.pathname.startsWith("/v1/"))
    return new Response(JSON.stringify({ error: "not_found" }), {
      status: 404,
      headers: { "content-type": "application/json", "cache-control": "no-store" },
    });
  // 168: /v1 is read-only — every backend route is GET and OPTIONS is
  // CORS preflight — yet any method was forwarded with its body streamed
  // unbounded through the edge (a POST/PUT/DELETE carried the client's
  // x-api-key and an arbitrary body to a backend 404), and the raw query
  // rode along, so a key pasted as ?api_key= reached backend logs even
  // though auth is the x-api-key header only. Refuse write methods at
  // the edge and forward only the documented query keys (price:
  // unit/currency, chart: days/points, local history:
  // series/field/since/limit), repeats and order preserved.
  if (!["GET", "HEAD", "OPTIONS"].includes(request.method))
    return new Response(JSON.stringify({ error: "method_not_allowed" }), {
      status: 405,
      headers: { "content-type": "application/json", "cache-control": "no-store", allow: "GET, HEAD, OPTIONS" },
    });
  const QUERY_KEYS = new Set(["unit", "currency", "days", "points", "series", "field", "since", "limit"]);
  const query = new URLSearchParams();
  for (const [k, v] of url.searchParams) if (QUERY_KEYS.has(k)) query.append(k, v);
  const qs = query.toString();
  const target = "https://goldenprice-backend.onrender.com" + url.pathname + (qs ? "?" + qs : "");
  const headers = new Headers(request.headers);
  headers.delete("host"); // fetch sets Host from the target URL
  // 0415: header discipline the other proxies already had — auth here is
  // the x-api-key header only (developers page + OpenAPI security scheme),
  // so the site's own cookies (pref mirror, ad cookies) are not forwarded
  // to the backend, and x-forwarded-for is set from CF-Connecting-IP
  // (edge-set, not spoofable through Cloudflare — same rule the card
  // proxy documents) instead of passing a client-supplied value through
  // verbatim or leaving every proxied client in one shared egress bucket.
  headers.delete("cookie");
  const cfIp = request.headers.get("cf-connecting-ip");
  if (cfIp) headers.set("x-forwarded-for", cfIp); else headers.delete("x-forwarded-for");
  // 1145: never follow an upstream redirect server-side. fetch strips
  // Authorization cross-origin but NOT custom headers, so a backend
  // 3xx to another origin (open-redirect route, compromised/misrouted
  // upstream) carried the client's x-api-key to that origin. Redirects
  // are handled manually below instead.
  // Bounded wait, same 15 s budget as the embed/widget/card proxies and
  // both first-party API clients' default timeout: this was the only
  // proxy with no signal, so a hung (not refused) backend held the edge
  // request — and the client's connection — open indefinitely instead of
  // answering the 502 below. /v1 is plain request/response JSON (no
  // streaming surface; that is /mcp, which deliberately stays unbounded),
  // so the cap cannot cut a legitimate long-lived response. Guarded like
  // the sibling proxies: a runtime without AbortSignal.timeout keeps the
  // old unbounded fetch instead of 502ing every request.
  const init = { method: request.method, headers, redirect: "manual",
    signal: typeof AbortSignal.timeout === "function" ? AbortSignal.timeout(15000) : undefined };
  let res;
  try {
    res = await fetch(target, init);
  } catch {
    return new Response(JSON.stringify({ error: "upstream_unavailable" }), {
      status: 502,
      headers: { "content-type": "application/json", "cache-control": "no-store" },
    });
  }
  const out = new Headers(res.headers);
  // 0415: a backend Set-Cookie would land first-party on the site domain
  // (name collisions with pref included) — the other four proxies strip
  // it; this authenticated one was the exception.
  out.delete("set-cookie");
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
  out.delete("refresh");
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
  out.delete("clear-site-data");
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
  out.delete("strict-transport-security");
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
  out.delete("cross-origin-resource-policy");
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
  out.delete("x-frame-options");
  const upstreamCsp = out.get("content-security-policy");
  if (upstreamCsp && /(^|[;,\s])frame-ancestors(\s|;|,|$)/i.test(upstreamCsp)) {
    const cleanedCsp = upstreamCsp.split(",").map((policy) => policy.split(";").map((d) => d.trim())
      .filter((d) => d && !/^frame-ancestors(\s|$)/i.test(d)).join("; ")).filter(Boolean).join(", ");
    if (cleanedCsp) out.set("content-security-policy", cleanedCsp);
    else out.delete("content-security-policy");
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
  out.delete("content-disposition");
  out.delete("cross-origin-opener-policy");
  out.delete("cross-origin-embedder-policy");
  out.delete("permissions-policy");
  out.set("cache-control", "no-store");
  // 1145: a same-backend redirect inside this mount is handed back to
  // the client rewritten onto the site origin, so the client re-asks
  // through this proxy (its key goes to the site, then the backend,
  // as originally). A redirect anywhere else — another origin, an
  // http downgrade, or a backend path outside /v1 — is an upstream
  // error, never followed and never handed out with the key attached
  // by the client's own redirect handling. 304/300 pass untouched.
  if ([301, 302, 303, 307, 308].includes(res.status) && res.headers.get("location")) {
    let loc = null;
    try { loc = new URL(res.headers.get("location"), target); } catch { /* unparseable: upstream error below */ }
    if (!loc || loc.origin !== new URL(target).origin ||
        (loc.pathname !== "/v1" && !loc.pathname.startsWith("/v1/")))
      return new Response(JSON.stringify({ error: "upstream_unavailable" }), {
        status: 502,
        headers: { "content-type": "application/json", "cache-control": "no-store" },
      });
    out.set("location", url.origin + loc.pathname + loc.search + loc.hash);
    // The redirect body is never handed out; cancel it instead of
    // streaming an unbounded upstream body to a client that only
    // needs Location, and drop length/encoding describing it.
    try { await res.body?.cancel(); } catch { /* already closed */ }
    out.delete("content-length"); out.delete("content-encoding");
    return new Response(null, { status: res.status, headers: out });
  }
  const nullBody = res.status === 204 || res.status === 205 || res.status === 304;
  if (nullBody || request.method === "HEAD")
    return new Response(null, { status: res.status, headers: out });
  // 168: the response body was streamed unbounded and unchecked — a
  // wake/error HTML page at status 200, a never-ending chunked body, or
  // a mid-stream cut (truncated JSON at 200) all reached API clients
  // under the site domain. Every legitimate /v1 answer is bounded JSON
  // (overview is the 157-asset catalog, chart at most 1500 points,
  // local history at most 1000 observations), so store with a hard
  // 4 MiB cap like the MCP proxy: declared-oversize is refused unread,
  // the stream is cancelled past the cap even if the length lied, and
  // any exceed/stream error or non-JSON 2xx answers the JSON 502.
  // Error statuses keep their own body (capped) and status.
  const upstreamError = () => new Response(JSON.stringify({ error: "upstream_unavailable" }), {
    status: 502,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });
  const MAX_BYTES = 4 * 1024 * 1024;
  const declared = Number(res.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > MAX_BYTES) {
    try { await res.body?.cancel(); } catch { /* already closed */ }
    return upstreamError();
  }
  if (res.status >= 200 && res.status < 300 &&
      !/^application\/(json|[\w.+-]+\+json)\b/i.test(res.headers.get("content-type") || "")) {
    try { await res.body?.cancel(); } catch { /* already closed */ }
    return upstreamError();
  }
  let body;
  try {
    const chunks = [];
    let total = 0;
    const reader = res.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > MAX_BYTES) { try { await reader.cancel(); } catch { /* closed */ } return upstreamError(); }
      chunks.push(value);
    }
    body = new Uint8Array(total);
    let off = 0;
    for (const c of chunks) { body.set(c, off); off += c.byteLength; }
  } catch { return upstreamError(); }
  // Stored bytes are the decoded body: length/encoding/validators of
  // the wire form no longer describe them (ETag stays for revalidation).
  out.delete("content-encoding"); out.delete("expires"); out.delete("age"); out.delete("vary");
  out.set("content-length", String(body.byteLength));
  return new Response(body, { status: res.status, headers: out });
}
