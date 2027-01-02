// Package 153: widget.js proxy — query canonicalisation + body cap.
// The backend serves one static <1 KiB script and reads no query
// parameter; the proxy used to forward arbitrary query strings
// (cache fragmentation / backend re-hits) and stream the upstream
// body unbounded under the public cache.
import assert from "node:assert/strict";
import { onRequest } from "../web/functions/widget.js.js";

let passed = 0;
const ok = (name, cond) => { assert.ok(cond, name); passed++; };

let fetchCalls = [];
let upstream = null;
globalThis.fetch = async (target, init) => { fetchCalls.push({ target, init }); return upstream(); };

const req = (url = "https://radarprice.org/widget.js", method = "GET", headers = {}) =>
  ({ request: new Request(url, { method, headers }) });
const js = (body = "console.log(1)", init = {}) =>
  () => new Response(body, { status: 200, headers: { "content-type": "application/javascript", ...(init.headers || {}) }, ...init });

// 1: normal script passes byte-identical with the 300 s default.
fetchCalls = []; upstream = js();
let r = await onRequest(req());
ok("normal 200", r.status === 200 && (await r.text()) === "console.log(1)");
ok("default cache", r.headers.get("cache-control") === "public, max-age=300, s-maxage=300, stale-while-revalidate=600, stale-if-error=86400");
ok("bare target", fetchCalls[0].target === "https://goldenprice-backend.onrender.com/widget.js");

// 2: invented query is stripped before the backend (cache key canonical).
fetchCalls = []; upstream = js();
r = await onRequest(req("https://radarprice.org/widget.js?x=" + "a".repeat(5000) + "&v=2"));
ok("query stripped", fetchCalls[0].target === "https://goldenprice-backend.onrender.com/widget.js");
ok("query 200", r.status === 200 && (await r.text()) === "console.log(1)");

// 3: same-mount redirect returns the bare path, no query/fragment.
upstream = () => new Response(null, { status: 302, headers: { location: "https://goldenprice-backend.onrender.com/widget.js?x=1#frag" } });
r = await onRequest(req());
ok("redirect canonical", r.status === 302 && r.headers.get("location") === "https://radarprice.org/widget.js");

// 4: declared length over the cap is refused unread as no-store 502.
upstream = js("x".repeat(300 * 1024));
r = await onRequest(req());
ok("declared huge 502", r.status === 502 && r.headers.get("cache-control") === "no-store");

// 5: chunked body crossing the cap mid-stream is cancelled to 502.
upstream = () => new Response(new ReadableStream({
  start(c) { c.enqueue(new Uint8Array(200 * 1024)); c.enqueue(new Uint8Array(200 * 1024)); c.close(); },
}), { status: 200, headers: { "content-type": "application/javascript" } });
r = await onRequest(req());
ok("streamed huge 502", r.status === 502 && r.headers.get("cache-control") === "no-store");

// 6: body exactly at the cap passes intact.
upstream = js("y".repeat(256 * 1024));
r = await onRequest(req());
ok("at-cap passes", r.status === 200 && (await r.text()).length === 256 * 1024);

// 7: lying content-length (small declared, huge streamed) still capped.
upstream = () => new Response(new ReadableStream({
  start(c) { c.enqueue(new Uint8Array(300 * 1024)); c.close(); },
}), { status: 200, headers: { "content-type": "application/javascript", "content-length": "10" } });
r = await onRequest(req());
ok("lying length 502", r.status === 502);

// 8: mid-stream upstream failure is a clean no-store 502, not a throw.
upstream = () => new Response(new ReadableStream({
  start(c) { c.enqueue(new TextEncoder().encode("partial")); c.error(new Error("boom")); },
}), { status: 200, headers: { "content-type": "application/javascript" } });
r = await onRequest(req());
ok("stream error 502", r.status === 502 && r.headers.get("cache-control") === "no-store");

// 9: regressions — non-JS 200, 304, HEAD, method and mount gates unchanged.
upstream = () => new Response("<html>wake</html>", { status: 200, headers: { "content-type": "text/html" } });
r = await onRequest(req());
ok("non-js 502", r.status === 502);
upstream = () => new Response(null, { status: 304, headers: { etag: '"v1"' } });
r = await onRequest(req("https://radarprice.org/widget.js", "GET", { "if-none-match": '"v1"' }));
ok("304 kept", r.status === 304 && r.headers.get("etag") === '"v1"');
upstream = js();
r = await onRequest(req("https://radarprice.org/widget.js", "HEAD"));
ok("HEAD ok", r.status === 200);
r = await onRequest(req("https://radarprice.org/widget.js", "POST"));
ok("POST 405", r.status === 405);
r = await onRequest(req("https://radarprice.org/widget.js/extra"));
ok("mount 404", r.status === 404);

// 10: error status body is capped too, small error keeps its status.
upstream = () => new Response("nope", { status: 404, headers: { "content-type": "text/plain" } });
r = await onRequest(req());
ok("small error kept", r.status === 404 && r.headers.get("cache-control") === "no-store" && (await r.text()) === "nope");
upstream = () => new Response("z".repeat(300 * 1024), { status: 500, headers: { "content-type": "text/plain" } });
r = await onRequest(req());
ok("huge error 502", r.status === 502);

console.log(`combined153-widget-proxy: ${passed}/${passed} OK`);
