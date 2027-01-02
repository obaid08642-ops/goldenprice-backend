// Proxy /openapi.json to the backend's spec when the backend serves one.
// Verified live 2026-12-05: the backend currently answers 404 for
// /openapi.json — the live spec at radarprice.org/openapi.json is generated
// by the site itself (web/src/pages/openapi.json.ts). So this Function
// forwards the backend spec (with a short 5-minute cache, mirroring the
// card proxy) when one exists, and passes through to the site-generated
// spec otherwise. If the backend ever serves the canonical spec, this file
// becomes the live path automatically with no further change.
// Routing verified 2026-12-17 (lane 4 #13): this Function runs only on
// the Pages domains (radarprice.org / world.radarprice.org).
// api.radarprice.org routes to the backend origin (the gateway Worker
// covers /v1/* only); the backend now serves GET /openapi.json from the
// shared builder (/openapi-spec.js), so the API domain answers the same
// document and this proxy picks it up on the site domains too.
import { SHARED_CACHE_CONTROL, edgeCacheLookup, edgeCacheStore } from "./_lib/edge-cache.js";

export async function onRequest(context) {
  if (context.request.method !== "GET" && context.request.method !== "HEAD") return context.next();
  // Edge cache (see _lib/edge-cache.js): a repeat GET answers the
  // validated backend spec from caches.default instead of re-fetching
  // Render; the site-generated fallback (context.next) is never stored.
  const edge = await edgeCacheLookup(context, "/openapi.json",
    (r) => /^(?:application|text)\/(?:[\w.+-]+\+)?json\s*(?:;|$)/i.test((r.headers.get("content-type") || "").trim()));
  if (edge.hit) return edge.hit;
  let res;
  try {
    // 0245: bounded wait. The site-generated spec is the documented
    // fallback, so a cold/slow backend must not hold the spec hostage
    // for a full wake-up cycle — after 3 s the static spec serves.
    // (If AbortSignal.timeout were unavailable, its throw lands in the
    // same catch and the fallback serves: safe either way.)
    // 1155: never follow an upstream redirect server-side (1145 closed
    // this for the authenticated proxies; the public ones still
    // followed). A backend 3xx to another origin returned that
    // origin's JSON as the site's spec under the public 300 s cache.
    // Manual: the redirect is a non-200, so the site-generated spec
    // below serves instead — never followed, never handed out.
    res = await fetch("https://goldenprice-backend.onrender.com/openapi.json", {
      headers: { accept: "application/json" },
      redirect: "manual",
      signal: AbortSignal.timeout(3000),
    });
  } catch {
    // Backend unreachable must not take the site-generated spec down with
    // it — that spec is the documented fallback for exactly this case.
    return context.next();
  }
  // 0315: only a 200 is a spec. Other ok statuses (204/205/201…) used to
  // pass the res.ok gate: 0310 stopped the null-body Response throw, but
  // the client still got an empty "spec" under the public 300 s cache
  // instead of the site-generated fallback this Function exists to serve.
  if (res.status !== 200) return context.next();
  // A 200 that is not JSON (wake/error HTML from the host) is not a spec:
  // serving it as /openapi.json under a public cache poisons API clients.
  // 1120: the gate was an unanchored substring test, so "json" ANYWHERE
  // in the header passed — text/html; x=json, text/plain; note=json-spec
  // and application/jsonx all served their non-JSON body as the spec
  // under the public 300 s cache instead of the site-generated fallback
  // (the embed/widget/card gates were anchored in 0625/0630/0645/0650;
  // this one was not). Anchor it like theirs: a JSON media type only,
  // +json suffix types (application/vnd.oai.openapi+json) included.
  if (!/^(?:application|text)\/(?:[\w.+-]+\+)?json\s*(?:;|$)/i
    .test((res.headers.get("content-type") || "").trim())) return context.next();
  // 157: status + content-type alone do not make a spec. A wake/error
  // JSON document ({"error":...}), a JSON array/string, or a Swagger 2.0
  // document passed both gates and was served as /openapi.json under the
  // public cache instead of the site-generated fallback; and the body
  // streamed unbounded, so a misrouted/compromised backend could park a
  // multi-megabyte "spec" in that cache. Buffer with a hard cap (the
  // real spec is tens of KiB), require an actual OpenAPI 3 document
  // (openapi 3.x + info + non-empty paths), and fall back on any
  // oversize, stream error, or non-spec body — never serve a truncated
  // or wrong document as the spec.
  const SPEC_CAP = 1024 * 1024;
  const declared = Number(res.headers.get("content-length"));
  if (!res.body || (Number.isFinite(declared) && declared > SPEC_CAP)) {
    try { await res.body?.cancel(); } catch { /* fallback below */ }
    return context.next();
  }
  let specBytes;
  try {
    const reader = res.body.getReader();
    const chunks = [];
    let total = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > SPEC_CAP) {
        try { await reader.cancel(); } catch { /* fallback below */ }
        return context.next();
      }
      chunks.push(value);
    }
    specBytes = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) { specBytes.set(chunk, offset); offset += chunk.byteLength; }
  } catch {
    return context.next();
  }
  let spec = null;
  try { spec = JSON.parse(new TextDecoder().decode(specBytes)); } catch { /* fallback below */ }
  if (!spec || typeof spec !== "object" || Array.isArray(spec) ||
      typeof spec.openapi !== "string" || !/^3\./.test(spec.openapi) ||
      !spec.info || typeof spec.info !== "object" || Array.isArray(spec.info) ||
      !spec.paths || typeof spec.paths !== "object" || Array.isArray(spec.paths) ||
      Object.keys(spec.paths).length === 0)
    return context.next();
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
  // 157: pin the documented 5-minute public cache exactly. An upstream
  // cache-control used to pass through untouched, so a year-long
  // immutable max-age (or private/no-store) from the backend became the
  // site spec's cache policy; Expires/Age/Vary rode along with it. The
  // buffered body is decoded, so upstream content-encoding no longer
  // describes it and content-length is reset to the actual length.
  headers.set("cache-control", SHARED_CACHE_CONTROL);
  headers.delete("expires");
  headers.delete("age");
  headers.delete("vary");
  headers.delete("content-encoding");
  headers.set("content-length", String(specBytes.byteLength));
  return edgeCacheStore(context, edge, new Response(
    context.request.method === "HEAD" ? null : specBytes,
    { status: res.status, headers }));
}
