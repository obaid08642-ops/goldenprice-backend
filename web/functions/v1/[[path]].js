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
export async function onRequest(context) {
  const { request } = context;
  const url = new URL(request.url);
  const target = "https://goldenprice-backend.onrender.com" + url.pathname + url.search;
  const headers = new Headers(request.headers);
  headers.delete("host"); // fetch sets Host from the target URL
  const init = { method: request.method, headers };
  if (request.method !== "GET" && request.method !== "HEAD") init.body = request.body;
  const res = await fetch(target, init);
  const out = new Headers(res.headers);
  out.set("cache-control", "no-store");
  return new Response(res.body, { status: res.status, headers: out });
}
