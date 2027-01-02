// Package 154: embed proxy — query canonicalisation + body cap.
// The backend /embed/:symbol reads only variant/cc/lang/karat (badge
// variants, embed-badge.js) and /embed/badge.svg also sym; with no (or
// an unknown) variant it renders the legacy card and ignores the rest.
// The proxy used to forward arbitrary query strings verbatim (cache
// fragmentation / backend re-hits) and stream the upstream body
// unbounded under the public cache.
import assert from "node:assert/strict";
import { onRequest } from "../web/functions/embed/[symbol].js";

let passed = 0;
const ok = (name, cond) => { assert.ok(cond, name); passed++; };

let fetchCalls = [];
let upstream = null;
globalThis.fetch = async (target, init) => { fetchCalls.push({ target, init }); return upstream(); };

const req = (url = "https://radarprice.org/embed/GOLD", method = "GET", headers = {}) =>
  ({ request: new Request(url, { method, headers }) });
const html = (body = "<html>card</html>", init = {}) =>
  () => new Response(body, { status: 200, headers: { "content-type": "text/html; charset=utf-8", ...(init.headers || {}) }, ...init });
const B = "https://goldenprice-backend.onrender.com";

// 1: normal legacy card passes byte-identical with the 300 s default.
fetchCalls = []; upstream = html();
let r = await onRequest(req());
ok("normal 200", r.status === 200 && (await r.text()) === "<html>card</html>");
ok("default cache", r.headers.get("cache-control") === "public, max-age=300, s-maxage=300, stale-while-revalidate=600, stale-if-error=86400");
ok("bare target", fetchCalls[0].target === `${B}/embed/GOLD`);

// 2: invented query on the legacy card is stripped (cache key canonical).
fetchCalls = []; upstream = html();
r = await onRequest(req("https://radarprice.org/embed/GOLD?x=" + "a".repeat(5000) + "&cc=EG&lang=ar"));
ok("legacy query stripped", fetchCalls[0].target === `${B}/embed/GOLD`);
ok("legacy query 200", r.status === 200);

// 3: legitimate badge params survive, normalised to the backend's
// effective form (cc upper, lang ar/en, karat numeric) in fixed order.
fetchCalls = []; upstream = html();
r = await onRequest(req("https://radarprice.org/embed/GOLD?junk=1&karat=021&lang=ar-EG&cc=eg&variant=gold-gram"));
ok("badge canonical", fetchCalls[0].target === `${B}/embed/GOLD?variant=gold-gram&cc=EG&lang=ar&karat=21`);

// 4: unknown variant is the legacy card — every param drops with it.
fetchCalls = []; upstream = html();
r = await onRequest(req("https://radarprice.org/embed/GOLD?variant=junk&cc=EG&lang=ar&karat=21"));
ok("unknown variant bare", fetchCalls[0].target === `${B}/embed/GOLD`);

// 5: karat is gold-gram only and lang=en is the backend default.
fetchCalls = []; upstream = html();
r = await onRequest(req("https://radarprice.org/embed/GASOLINE?variant=fuel&cc=SA&lang=en&karat=21"));
ok("fuel canonical", fetchCalls[0].target === `${B}/embed/GASOLINE?variant=fuel&cc=SA`);

// 6: default/invalid karat and malformed cc drop; the variant stays.
fetchCalls = []; upstream = html();
r = await onRequest(req("https://radarprice.org/embed/GOLD?variant=gold-gram&cc=EGYPT&karat=99"));
ok("bad cc/karat dropped", fetchCalls[0].target === `${B}/embed/GOLD?variant=gold-gram`);
fetchCalls = []; upstream = html();
r = await onRequest(req("https://radarprice.org/embed/GOLD?variant=gold-gram&cc=EG&karat=24"));
ok("default karat dropped", fetchCalls[0].target === `${B}/embed/GOLD?variant=gold-gram&cc=EG`);

// 7: badge.svg keeps sym (upper-cased, the backend's form) first.
fetchCalls = []; upstream = html();
r = await onRequest(req("https://radarprice.org/embed/badge.svg?variant=spot&cc=sa&lang=ar&sym=gold&x=1"));
ok("badge.svg canonical", fetchCalls[0].target === `${B}/embed/badge.svg?sym=GOLD&variant=spot&cc=SA&lang=ar`);
// ...but sym means nothing on the symbol route and drops there.
fetchCalls = []; upstream = html();
r = await onRequest(req("https://radarprice.org/embed/GOLD?sym=BTC&variant=spot&cc=EG"));
ok("sym dropped off badge", fetchCalls[0].target === `${B}/embed/GOLD?variant=spot&cc=EG`);

// 8: duplicates keep the backend's joined-string semantics — a doubled
// variant is unknown (legacy), a doubled lang still resolves ar-first.
fetchCalls = []; upstream = html();
r = await onRequest(req("https://radarprice.org/embed/GOLD?variant=gold-gram&variant=fuel&cc=EG"));
ok("dup variant bare", fetchCalls[0].target === `${B}/embed/GOLD`);
fetchCalls = []; upstream = html();
r = await onRequest(req("https://radarprice.org/embed/BTC?variant=spot&cc=EG&lang=ar&lang=en"));
ok("dup lang ar", fetchCalls[0].target === `${B}/embed/BTC?variant=spot&cc=EG&lang=ar`);

// 9: same-mount redirect returns the canonical query, no hash/junk.
upstream = () => new Response(null, { status: 302, headers: { location: `${B}/embed/GOLD?cc=eg&variant=gold-gram&x=1#frag` } });
r = await onRequest(req());
ok("redirect canonical", r.status === 302 && r.headers.get("location") === "https://radarprice.org/embed/GOLD?variant=gold-gram&cc=EG");

// 10: declared length over the cap is refused unread as no-store 502.
upstream = html("x".repeat(300 * 1024));
r = await onRequest(req());
ok("declared huge 502", r.status === 502 && r.headers.get("cache-control") === "no-store");

// 11: chunked body crossing the cap mid-stream is cancelled to 502.
upstream = () => new Response(new ReadableStream({
  start(c) { c.enqueue(new Uint8Array(200 * 1024)); c.enqueue(new Uint8Array(200 * 1024)); c.close(); },
}), { status: 200, headers: { "content-type": "text/html" } });
r = await onRequest(req());
ok("streamed huge 502", r.status === 502 && r.headers.get("cache-control") === "no-store");

// 12: body exactly at the cap passes intact.
upstream = html("y".repeat(256 * 1024));
r = await onRequest(req());
ok("at-cap passes", r.status === 200 && (await r.text()).length === 256 * 1024);

// 13: lying content-length (small declared, huge streamed) still capped.
upstream = () => new Response(new ReadableStream({
  start(c) { c.enqueue(new Uint8Array(300 * 1024)); c.close(); },
}), { status: 200, headers: { "content-type": "text/html", "content-length": "10" } });
r = await onRequest(req());
ok("lying length 502", r.status === 502);

// 14: mid-stream upstream failure is a clean no-store 502, not a throw.
upstream = () => new Response(new ReadableStream({
  start(c) { c.enqueue(new TextEncoder().encode("partial")); c.error(new Error("boom")); },
}), { status: 200, headers: { "content-type": "text/html" } });
r = await onRequest(req());
ok("stream error 502", r.status === 502 && r.headers.get("cache-control") === "no-store");

// 15: regressions — non-HTML 200, 304, HEAD, method and mount gates.
upstream = () => new Response('{"x":1}', { status: 200, headers: { "content-type": "application/json" } });
r = await onRequest(req());
ok("non-html 502", r.status === 502);
upstream = () => new Response(null, { status: 304, headers: { etag: '"v1"' } });
r = await onRequest(req("https://radarprice.org/embed/GOLD", "GET", { "if-none-match": '"v1"' }));
ok("304 kept", r.status === 304 && r.headers.get("etag") === '"v1"');
upstream = html();
r = await onRequest(req("https://radarprice.org/embed/GOLD", "HEAD"));
ok("HEAD ok", r.status === 200);
r = await onRequest(req("https://radarprice.org/embed/GOLD", "POST"));
ok("POST 405", r.status === 405);
r = await onRequest(req("https://radarprice.org/embed/GOLD/extra"));
ok("mount 404", r.status === 404);

// 16: error status body is capped too, small error keeps its status.
upstream = () => new Response("nope", { status: 404, headers: { "content-type": "text/html" } });
r = await onRequest(req());
ok("small error kept", r.status === 404 && r.headers.get("cache-control") === "no-store" && (await r.text()) === "nope");
upstream = () => new Response("z".repeat(300 * 1024), { status: 500, headers: { "content-type": "text/html" } });
r = await onRequest(req());
ok("huge error 502", r.status === 502);

console.log(`combined154-embed-proxy: ${passed}/${passed} OK`);
