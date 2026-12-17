// Proxy /embed/:symbol to the backend widget renderer. Cloudflare Pages
// _redirects cannot proxy to an external origin (verified live 2026-12-04:
// the 200 rule was silently ignored and Pages served its own 404 page —
// see web/functions/api/card/[[path]].js), so the embed is served through
// this Function instead: third-party sites embed radarprice.org URLs
// while the renderer stays on the backend. The backend route is exactly
// one path segment (/embed/GOLD), so a single-segment [symbol] route is
// the right shape — no catch-all needed.
export async function onRequest(context) {
  // Read-only embed, same discipline as widget.js: no body-less writes
  // forwarded, no error or Set-Cookie in the public cache, and a backend
  // outage answers a plain 502 instead of an unhandled Function error.
  if (context.request.method !== "GET" && context.request.method !== "HEAD")
    return new Response("method not allowed", { status: 405, headers: { "content-type": "text/plain", allow: "GET, HEAD", "cache-control": "no-store" } });
  const url = new URL(context.request.url);
  // 0410: confine the proxy to its mount AFTER URL normalisation —
  // encoded dot segments (/embed/%2e%2e/v1/...) collapse in url.pathname
  // to a path outside /embed/<symbol>, and concatenating it raw would
  // forward the request to an arbitrary backend route under the site
  // domain. Exactly one segment, per the route shape above.
  if (!/^\/embed\/[^/]+$/.test(url.pathname))
    return new Response("not found", { status: 404, headers: { "content-type": "text/plain", "cache-control": "no-store" } });
  const target = "https://goldenprice-backend.onrender.com" + url.pathname + url.search;
  let res;
  try {
    // 0305: bounded wait, same 15 s budget as the client read fetches —
    // a cold/hung backend held third-party embed iframes open
    // indefinitely (openapi.json got its bound in 0245; this proxy and
    // widget.js did not). Guarded constructor: an old runtime without
    // AbortSignal.timeout keeps the unbounded fetch instead of 502ing
    // every embed.
    // 1155: never follow an upstream redirect server-side (1145 closed
    // this for the authenticated proxies; the public ones still
    // followed). A backend 3xx to another origin returned that
    // origin's HTML as the embed document under the public 300 s
    // cache, inside third-party iframes. Redirects are handled
    // manually below instead.
    res = await fetch(target, {
      method: context.request.method,
      redirect: "manual",
      // 0320: forward the client's validators — without them every
      // revalidation re-downloaded the full body (the upstream could
      // never answer 304), and the 304 branch below forced no-store.
      headers: { accept: context.request.headers.get("accept") || "text/html,*/*", ...(context.request.headers.get("if-none-match") ? { "if-none-match": context.request.headers.get("if-none-match") } : {}), ...(context.request.headers.get("if-modified-since") ? { "if-modified-since": context.request.headers.get("if-modified-since") } : {}) },
      signal: typeof AbortSignal.timeout === "function" ? AbortSignal.timeout(15000) : undefined,
    });
  } catch {
    return new Response("embed upstream unavailable", { status: 502, headers: { "content-type": "text/plain", "cache-control": "no-store" } });
  }
  // 1155: a same-backend redirect inside this mount is handed back
  // rewritten onto the site origin (the client re-asks through this
  // proxy); a redirect anywhere else — another origin, an http
  // downgrade, a backend path outside /embed/<symbol>, or an
  // unparseable Location — is the same no-store 502 a thrown fetch
  // answers, never followed and never handed out (handing it out
  // would let the iframe follow it to the foreign document anyway).
  if ([301, 302, 303, 307, 308].includes(res.status)) {
    let loc = null;
    try { loc = new URL(res.headers.get("location") || "", "https://goldenprice-backend.onrender.com"); } catch { loc = null; }
    if (loc && loc.origin === "https://goldenprice-backend.onrender.com" && /^\/embed\/[^/]+$/.test(loc.pathname))
      return new Response(null, { status: res.status, headers: { location: url.origin + loc.pathname + loc.search + loc.hash, "cache-control": "no-store" } });
    return new Response("embed upstream unavailable", { status: 502, headers: { "content-type": "text/plain", "cache-control": "no-store" } });
  }
  // 0650: only an HTML body is the embed document. A JSON/text body
  // answering 200 used to be served into third-party iframes under the
  // public 300 s cache below — or under its own longer public
  // cache-control, which the absent-only set never overrode — pinning
  // a broken embed in shared caches (the openapi proxy got this
  // content-type gate in 0215, the card proxy in 0625/0645 and the
  // widget script in 0630; this embed proxy did not). A non-HTML 200
  // is an upstream error: the same no-store 502 a thrown fetch
  // answers. 304 is untouched — it carries no body and refreshes the
  // client's stored embed. (A wake page IS HTML, so this gate cannot
  // catch that — it stops non-documents.)
  if (res.status === 200 &&
      !/^(?:text\/html|application\/xhtml\+xml)\s*(?:;|$)/i
        .test((res.headers.get("content-type") || "").trim()))
    return new Response("embed upstream unavailable", { status: 502, headers: { "content-type": "text/plain", "cache-control": "no-store" } });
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
  // 1300: leakage/reporting is the channel the strips above did
  // not close — an upstream Referrer-Policy (unsafe-url is the
  // dangerous form) meant for the backend's own host governs how
  // much of this site URL, query string included, the browser
  // leaks to subresources and outbound navigations, and upstream
  // Report-To / Reporting-Endpoints / NEL / CSP-Report-Only make
  // the browser send network-error and violation reports about
  // this site origin to an endpoint the backend chose. The
  // site's own Referrer-Policy and CSP-Report-Only in
  // public/_headers cover static assets only — Pages does not
  // apply _headers to Function responses — so the upstream
  // values were the only ones served here. Under the public
  // 300 s cache where that applies, and card stored them in the
  // edge cache and 24 h stale copy. No surface here has a
  // legitimate upstream referrer/reporting policy; strip all
  // five unconditionally like the headers above. Setting the
  // site's own Referrer-Policy/reporting on Functions is a
  // wider owner policy decision, not bundled here. (The
  // enforced upstream CSP above stays, frame-ancestors aside,
  // exactly as 1240 left it.)
  headers.delete("referrer-policy");
  headers.delete("report-to");
  headers.delete("reporting-endpoints");
  headers.delete("nel");
  headers.delete("content-security-policy-report-only");
  if (res.status === 200) { if (!headers.has("cache-control")) headers.set("cache-control", "public, max-age=300"); }
  // 0315: force no-store on errors — an upstream error carrying its own
  // public cache-control used to ride it (the absent-only set above
  // never fired), pinning a broken embed/script in shared caches.
  // 0320: a 304 is not an error — it refreshes the client's stored copy,
  // so it keeps the upstream cache-control (or the same 300 s default).
  else if (res.status === 304) { if (!headers.has("cache-control")) headers.set("cache-control", "public, max-age=300"); }
  else headers.set("cache-control", "no-store");
  // 0305: null-body statuses (204/205/304) throw in the Response
  // constructor when handed the proxied stream — 0218 fixed this in
  // mcp/v1 only; embed/widget/card still forwarded res.body raw.
  const nullBody = res.status === 204 || res.status === 205 || res.status === 304;
  return new Response(nullBody ? null : res.body, { status: res.status, headers });
}
