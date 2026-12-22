// Proxy /mcp to the backend's MCP endpoint, so AI agents connect under the
// site's own domain (https://radarprice.org/mcp) exactly like /v1.
// The backend's x-api-key gate, plan quotas, scope checks and MCP audit log
// are unchanged and still enforced by the backend on every request.
// Same pattern as the /v1 proxy (web/functions/v1/[[path]].js): authenticated
// responses are NEVER cached — cache-control is forced to no-store.
// 0218: a backend outage used to throw out of the Function, so MCP clients
// got Cloudflare's HTML error page instead of a JSON-RPC error; and a
// null-body status (204/205/304) made the Response constructor throw on
// the proxied stream. Both now answer in protocol shape. No timeout is
// added: streamable-HTTP MCP sessions are legitimately long-lived.
// 158: the backend surface is exactly GET (discovery) + POST (stateless
// JSON-RPC) + OPTIONS preflight (clients.js) and it reads no query string
// at all, yet the proxy forwarded every method and the raw query: a
// PUT/DELETE/PATCH carried the client's x-api-key upstream and answered
// with the backend's HTML 404 instead of a protocol error, and an
// invented ?x= (or a key pasted into the URL) rode into backend logs.
// The request body was streamed unbounded into a backend whose JSON
// parser caps at 256kb (server.js), so an oversized upload was only
// refused after crossing the edge, as HTML. And the response body was
// streamed unbounded with no content check: a wake/error HTML page, a
// 200 {"error":...} wake document, or a multi-megabyte/endless chunked
// body from a misrouted or compromised upstream was served verbatim
// under the site domain to every MCP client, with upstream
// expires/age/vary/content-encoding and a content-length describing
// the still-encoded body. Now: method allowlist, query dropped,
// request buffered under the backend's own 256KiB cap (413 in protocol
// shape, upstream never hit), response buffered under a 4MiB cap
// (the largest legit reply, 3650 history rows, is a few hundred KiB)
// and a 200 must be a JSON-RPC document or the GET discovery document.
// text/event-stream still passes streaming: streamable-HTTP sessions
// are legitimately long-lived and the backend may adopt SSE.
const MAX_REQUEST_BYTES = 256 * 1024;
const MAX_RESPONSE_BYTES = 4 * 1024 * 1024;
const rpcError = (status, code, message, extra = {}) => new Response(
  JSON.stringify({ jsonrpc: "2.0", id: null, error: { code, message } }),
  { status, headers: { "content-type": "application/json", "cache-control": "no-store", ...extra } },
);
// Read a body under a hard cap: declared length over the cap is refused
// without reading, a lying/absent length is caught while streaming and
// the stream is cancelled at the cap. Returns null on cap/stream error.
async function readCapped(body, cap) {
  if (!body) return new Uint8Array(0);
  const reader = body.getReader();
  const chunks = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > cap) { try { await reader.cancel(); } catch { /* already closed */ } return null; }
      chunks.push(value);
    }
  } catch { return null; }
  const out = new Uint8Array(total);
  let off = 0;
  for (const c of chunks) { out.set(c, off); off += c.byteLength; }
  return out;
}
const declaredOver = (headers, cap) => {
  const n = Number(headers.get("content-length"));
  return Number.isFinite(n) && n > cap;
};

export async function onRequest(context) {
  const { request } = context;
  const url = new URL(request.url);
  // 0410: confine the proxy to its mount AFTER URL normalisation —
  // encoded dot segments (/mcp/%2e%2e/api/...) collapse in url.pathname
  // to a path outside /mcp, and concatenating it raw would forward the
  // request to an arbitrary backend route under the site domain.
  if (url.pathname !== "/mcp" && url.pathname !== "/mcp/")
    return new Response(
      JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32601, message: "not found" } }),
      { status: 404, headers: { "content-type": "application/json", "cache-control": "no-store" } },
    );
  if (!["GET", "POST", "HEAD", "OPTIONS"].includes(request.method))
    return rpcError(405, -32601, "method not allowed", { allow: "GET, POST, HEAD, OPTIONS" });
  // 158: query dropped — the backend reads none (see header note).
  const target = "https://goldenprice-backend.onrender.com" + url.pathname;
  const headers = new Headers(request.headers);
  headers.delete("host"); // fetch sets Host from the target URL
  // 0415: header discipline the other proxies already had — auth here is
  // the x-api-key header only (developers page; MCP session state rides
  // the Mcp-Session-Id header, untouched), so the site's own cookies
  // (pref mirror, ad cookies) are not forwarded to the backend, and
  // x-forwarded-for is set from CF-Connecting-IP (edge-set, not spoofable
  // through Cloudflare — same rule the card proxy documents) instead of
  // passing a client-supplied value through verbatim or leaving every
  // proxied client in one shared egress bucket.
  headers.delete("cookie");
  const cfIp = request.headers.get("cf-connecting-ip");
  if (cfIp) headers.set("x-forwarded-for", cfIp); else headers.delete("x-forwarded-for");
  // 1145: never follow an upstream redirect server-side. fetch strips
  // Authorization cross-origin but NOT custom headers, so a backend
  // 3xx to another origin (open-redirect route, compromised/misrouted
  // upstream) carried the client's x-api-key and Mcp-Session-Id to
  // that origin. Redirects are handled manually below instead.
  const init = { method: request.method, headers, redirect: "manual" };
  if (request.method !== "GET" && request.method !== "HEAD") {
    // 158: buffer under the backend parser's own cap before forwarding.
    if (declaredOver(request.headers, MAX_REQUEST_BYTES))
      return rpcError(413, -32600, "request too large");
    const reqBytes = await readCapped(request.body, MAX_REQUEST_BYTES);
    if (reqBytes === null) return rpcError(413, -32600, "request too large");
    if (reqBytes.byteLength) init.body = reqBytes;
    headers.delete("content-encoding");
    if (reqBytes.byteLength) headers.set("content-length", String(reqBytes.byteLength));
    else headers.delete("content-length");
  }
  let res;
  try {
    res = await fetch(target, init);
  } catch {
    return new Response(
      JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32603, message: "upstream unavailable" } }),
      { status: 502, headers: { "content-type": "application/json", "cache-control": "no-store" } },
    );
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
  // through this proxy (its key/session go to the site, then the
  // backend, as originally). A redirect anywhere else — another
  // origin, an http downgrade, or a backend path outside /mcp — is
  // an upstream error in protocol shape, never followed and never
  // handed out. 304/300 pass untouched.
  if ([301, 302, 303, 307, 308].includes(res.status) && res.headers.get("location")) {
    let loc = null;
    try { loc = new URL(res.headers.get("location"), target); } catch { /* unparseable: upstream error below */ }
    if (!loc || loc.origin !== new URL(target).origin ||
        (loc.pathname !== "/mcp" && loc.pathname !== "/mcp/"))
      return new Response(
        JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32603, message: "upstream unavailable" } }),
        { status: 502, headers: { "content-type": "application/json", "cache-control": "no-store" } },
      );
    out.set("location", url.origin + loc.pathname); // 158: no query/fragment re-entry
    out.delete("content-length");
    out.delete("content-encoding");
    return new Response(null, { status: res.status, headers: out });
  }
  const nullBody = res.status === 204 || res.status === 205 || res.status === 304;
  out.delete("expires");
  out.delete("age");
  if (nullBody || request.method === "HEAD") {
    out.delete("content-encoding");
    if (request.method === "HEAD") out.delete("content-length");
    return new Response(null, { status: res.status, headers: out });
  }
  const ctype = (res.headers.get("content-type") || "").toLowerCase();
  // SSE passes streaming (see 158 header note); everything else is the
  // backend's JSON and is buffered, capped and shape-checked.
  if (ctype.startsWith("text/event-stream")) {
    out.delete("content-length");
    return new Response(res.body, { status: res.status, headers: out });
  }
  if (declaredOver(res.headers, MAX_RESPONSE_BYTES))
    return rpcError(502, -32603, "upstream unavailable");
  const resBytes = await readCapped(res.body, MAX_RESPONSE_BYTES);
  if (resBytes === null) return rpcError(502, -32603, "upstream unavailable");
  if (resBytes.byteLength && !(res.status >= 300 && res.status < 400)) {
    const media = ctype.split(";")[0].trim();
    if (media !== "application/json" && !media.endsWith("+json"))
      return rpcError(502, -32603, "upstream unavailable");
    let doc;
    try { doc = JSON.parse(new TextDecoder().decode(resBytes)); }
    catch { return rpcError(502, -32603, "upstream unavailable"); }
    // A 200 must be protocol or discovery shape; a wake/error JSON
    // document is not an MCP answer. Error statuses keep their own
    // JSON (401 {error:...} from requireKey) untouched.
    if (res.status === 200) {
      const rpc = doc && typeof doc === "object" && !Array.isArray(doc) && doc.jsonrpc === "2.0";
      const discovery = doc && typeof doc === "object" && !Array.isArray(doc) &&
        typeof doc.name === "string" && Array.isArray(doc.tools);
      if (!rpc && !discovery) return rpcError(502, -32603, "upstream unavailable");
    }
  }
  out.delete("vary");
  out.delete("content-encoding");
  out.set("content-length", String(resBytes.byteLength));
  return new Response(resBytes, { status: res.status, headers: out });
}
