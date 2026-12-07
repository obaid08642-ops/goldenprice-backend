// Proxy /mcp to the backend's MCP endpoint, so AI agents connect under the
// site's own domain (https://radarprice.org/mcp) exactly like /v1.
// The backend's x-api-key gate, plan quotas, scope checks and MCP audit log
// are unchanged and still enforced by the backend on every request.
// Same pattern as the /v1 proxy (web/functions/v1/[[path]].js): authenticated
// responses are NEVER cached — cache-control is forced to no-store.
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
