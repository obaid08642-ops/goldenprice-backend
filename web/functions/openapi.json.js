// Proxy /openapi.json to the backend's spec when the backend serves one.
// Verified live 2026-12-05: the backend currently answers 404 for
// /openapi.json — the live spec at radarprice.org/openapi.json is generated
// by the site itself (web/src/pages/openapi.json.ts). So this Function
// forwards the backend spec (with a short 5-minute cache, mirroring the
// card proxy) when one exists, and passes through to the site-generated
// spec otherwise. If the backend ever serves the canonical spec, this file
// becomes the live path automatically with no further change.
export async function onRequest(context) {
  if (context.request.method !== "GET" && context.request.method !== "HEAD") return context.next();
  const res = await fetch("https://goldenprice-backend.onrender.com/openapi.json", {
    headers: { accept: "application/json" },
  });
  if (!res.ok) return context.next();
  const headers = new Headers(res.headers);
  if (!headers.has("cache-control")) headers.set("cache-control", "public, max-age=300");
  return new Response(res.body, { status: res.status, headers });
}
