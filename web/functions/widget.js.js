// Proxy /widget.js to the backend widget script — the script variant of
// the embed. Same pattern as the card proxy
// (web/functions/api/card/[[path]].js): _redirects cannot proxy to an
// external origin, so the script is served through this Function and
// sites paste a radarprice.org URL while the script itself stays on the
// backend. The doubled extension is the Pages Functions convention for
// handling a path that itself ends in .js: this file serves /widget.js.
// (No static asset named widget.js exists in web/public, so nothing
// competes for the path.)
export async function onRequest(context) {
  const url = new URL(context.request.url);
  const target = "https://goldenprice-backend.onrender.com" + url.pathname + url.search;
  const res = await fetch(target, {
    method: context.request.method,
    headers: { accept: context.request.headers.get("accept") || "application/javascript,*/*" },
  });
  const headers = new Headers(res.headers);
  if (!headers.has("cache-control")) headers.set("cache-control", "public, max-age=300");
  return new Response(res.body, { status: res.status, headers });
}
