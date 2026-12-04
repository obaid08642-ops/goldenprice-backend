// Proxy /api/card/* to the backend card renderer. Cloudflare Pages
// _redirects cannot proxy to an external origin (verified live 2026-12-04:
// the 200 rule was silently ignored and Pages served its own 404 page),
// so share-card PNGs are served through this Function instead — og:image
// and share links stay on radarprice.org while the renderer stays on the
// backend.
export async function onRequest(context) {
  const url = new URL(context.request.url);
  const target = "https://goldenprice-backend.onrender.com" + url.pathname + url.search;
  const res = await fetch(target, {
    method: context.request.method,
    headers: { accept: context.request.headers.get("accept") || "image/png,*/*" },
  });
  const headers = new Headers(res.headers);
  if (!headers.has("cache-control")) headers.set("cache-control", "public, max-age=300");
  return new Response(res.body, { status: res.status, headers });
}
