// Proxy /embed/:symbol to the backend widget renderer. Cloudflare Pages
// _redirects cannot proxy to an external origin (verified live 2026-12-04:
// the 200 rule was silently ignored and Pages served its own 404 page —
// see web/functions/api/card/[[path]].js), so the embed is served through
// this Function instead: third-party sites embed radarprice.org URLs
// while the renderer stays on the backend. The backend route is exactly
// one path segment (/embed/GOLD), so a single-segment [symbol] route is
// the right shape — no catch-all needed.
export async function onRequest(context) {
  const url = new URL(context.request.url);
  const target = "https://goldenprice-backend.onrender.com" + url.pathname + url.search;
  const res = await fetch(target, {
    method: context.request.method,
    headers: { accept: context.request.headers.get("accept") || "text/html,*/*" },
  });
  const headers = new Headers(res.headers);
  if (!headers.has("cache-control")) headers.set("cache-control", "public, max-age=300");
  return new Response(res.body, { status: res.status, headers });
}
