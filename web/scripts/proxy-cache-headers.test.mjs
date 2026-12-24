// Public-proxy cache-metadata contract (2026-12-24): widget.js, embed
// and card buffer the upstream body decoded and re-serve it under the
// public 300 s cache (card also edge-caches it + keeps a 24 h stale
// copy), but unlike the openapi (157) and mcp proxies they passed the
// upstream Expires/Age/Vary/Content-Encoding through untouched. A
// content-encoding on the decoded body makes browsers gunzip plain
// script/HTML/PNG; an Age past max-age makes the fresh copy stale on
// arrival; a Vary naming headers the proxy never forwards fragments
// shared-cache reuse. The three proxies must strip that metadata
// (card keeps its own Vary overwrite) while leaving Cache-Control
// policy and the body itself exactly as before.
// Run: node web/scripts/proxy-cache-headers.test.mjs
import { onRequest as widget } from "../functions/widget.js.js";
import { onRequest as embed } from "../functions/embed/[symbol].js";
import { onRequest as card } from "../functions/api/card/[[path]].js";

let fails = 0;
const check = (name, ok) => { console.log(`${ok ? "OK  " : "FAIL"} ${name}`); if (!ok) fails++; };

// Upstream answer carrying every stale cache-metadata header at once.
const upstream = (body, contentType) => async () => new Response(body, {
  status: 200,
  headers: {
    "content-type": contentType,
    "cache-control": "public, max-age=300",
    "content-encoding": "gzip",
    expires: "Wed, 01 Jan 2020 00:00:00 GMT",
    age: "99999",
    vary: "Cookie, Accept-Encoding",
  },
});
const req = (url, accept) => ({ request: new Request(url, { headers: { accept } }) });

const cases = [
  ["widget", widget, req("https://radarprice.org/widget.js", "application/javascript"),
    upstream("/* widget */", "application/javascript"), "/* widget */", null],
  ["embed", embed, req("https://radarprice.org/embed/GOLD", "text/html"),
    upstream("<html>embed</html>", "text/html; charset=utf-8"), "<html>embed</html>", null],
  ["card", card, req("https://radarprice.org/api/card/eg/gold.png", "image/png"),
    upstream("PNGDATA", "image/png"), "PNGDATA", "Accept"],
];
for (const [name, handler, context, fetchStub, body, wantVary] of cases) {
  globalThis.fetch = fetchStub;
  const res = await handler(context);
  const text = await res.text();
  check(`${name} 200 body intact`, res.status === 200 && text === body);
  check(`${name} strips content-encoding (decoded body)`, !res.headers.has("content-encoding"));
  check(`${name} strips expires`, !res.headers.has("expires"));
  check(`${name} strips age`, !res.headers.has("age"));
  check(`${name} vary is ${wantVary ?? "stripped"}`, res.headers.get("vary") === wantVary);
  check(`${name} content-length matches decoded body`,
    res.headers.get("content-length") === String(new TextEncoder().encode(body).byteLength));
  check(`${name} cache-control policy preserved`,
    (res.headers.get("cache-control") || "").includes("max-age=300"));
}
console.log(fails ? `proxy-cache-headers FAIL (${fails})` : "proxy-cache-headers OK");
process.exit(fails ? 1 : 0);
