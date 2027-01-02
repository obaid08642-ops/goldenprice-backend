// Package 155: card proxy — query canonicalisation + body cap.
// The backend card routes read only lang/unit/karat (card.js; the
// brief card lang only); `back` is this Function's own parameter and
// never reaches the backend. The proxy used to forward arbitrary
// query strings verbatim — into the upstream URL AND the edge/stale
// cache keys — and stream the upstream body unbounded into the
// public cache, the edge cache and the 24 h stale copy.
import assert from "node:assert/strict";
import { onRequest } from "../web/functions/api/card/[[path]].js";

let passed = 0;
const ok = (name, cond) => { assert.ok(cond, name); passed++; };

let fetchCalls = [];
let upstream = null;
globalThis.fetch = async (target, init) => { fetchCalls.push({ target, init }); return upstream(); };

// Edge-cache stub: key URL -> stored Response (cloned in and out).
let store = new Map();
let puts = [];
globalThis.caches = { default: {
  match: async (key) => { const hit = store.get(key.url); return hit ? hit.clone() : undefined; },
  put: async (key, res) => { puts.push(key.url); store.set(key.url, res.clone()); },
} };
const reset = () => { fetchCalls = []; store = new Map(); puts = []; };

const req = (url = "https://radarprice.org/api/card/eg/gold.png", method = "GET", headers = {}) =>
  ({ request: new Request(url, { method, headers }), waitUntil: () => {} });
const png = (body = "PNGDATA", init = {}) =>
  () => new Response(body, { status: 200, headers: { "content-type": "image/png", ...(init.headers || {}) }, ...init });
const html = (body = "<html>card</html>", init = {}) =>
  () => new Response(body, { status: 200, headers: { "content-type": "text/html; charset=utf-8", ...(init.headers || {}) }, ...init });
const B = "https://goldenprice-backend.onrender.com";
const MIB = 1024 * 1024;

// 1: normal PNG passes byte-identical; fresh + stale edge entries put.
reset(); upstream = png();
let r = await onRequest(req());
ok("normal 200", r.status === 200 && (await r.text()) === "PNGDATA");
ok("img cache-control", r.headers.get("cache-control") === "public, max-age=300, s-maxage=300, stale-while-revalidate=3600, stale-if-error=86400");
ok("bare target", fetchCalls[0].target === `${B}/api/card/eg/gold.png`);
ok("fresh+stale puts", puts.length === 2 && puts[0] === "https://card-cache.internal/img/api/card/eg/gold.png" && puts[1] === "https://card-cache.internal/stale/api/card/eg/gold.png");

// 2: legitimate context survives normalised; junk and `back` drop from
// the upstream URL and from both cache keys.
reset(); upstream = png();
r = await onRequest(req("https://radarprice.org/api/card/eg/gold.png?junk=" + "a".repeat(2000) + "&back=/ar/eg/gold/&karat=021&unit=GRAM&lang=AR"));
ok("canonical target", fetchCalls[0].target === `${B}/api/card/eg/gold.png?lang=ar&unit=gram&karat=21`);
ok("canonical keys", puts[0] === "https://card-cache.internal/img/api/card/eg/gold.png?lang=ar&unit=gram&karat=21" && puts[1].includes("?lang=ar&unit=gram&karat=21"));

// 3: defaults/invalid values are the backend's defaults — they drop.
reset(); upstream = png();
r = await onRequest(req("https://radarprice.org/api/card/eg/gold.png?lang=en&unit=junk&karat=99"));
ok("defaults bare", fetchCalls[0].target === `${B}/api/card/eg/gold.png`);

// 4: the brief card reads lang only.
reset(); upstream = png();
r = await onRequest(req("https://radarprice.org/api/card/brief/today.png?lang=ar&unit=gram&karat=21"));
ok("brief lang only", fetchCalls[0].target === `${B}/api/card/brief/today.png?lang=ar`);

// 5: duplicates keep the backend's joined-string semantics (all three
// resolve to the default there, so all three drop here).
reset(); upstream = png();
r = await onRequest(req("https://radarprice.org/api/card/eg/gold.png?lang=ar&lang=en&unit=gram&unit=ounce&karat=21&karat=18"));
ok("dup bare", fetchCalls[0].target === `${B}/api/card/eg/gold.png`);

// 6: share crawler gets the document with canonical context, no back.
reset(); upstream = html();
r = await onRequest(req("https://radarprice.org/api/card/eg/gold?lang=ar&unit=gram&back=/ar/eg/gold/&x=1", "GET", { "user-agent": "WhatsApp/2.0" }));
ok("share target", fetchCalls[0].target === `${B}/api/card/eg/gold?lang=ar&unit=gram` && fetchCalls[0].init.headers.accept === "text/html");
ok("share 200", r.status === 200 && (await r.text()) === "<html>card</html>");

// 7: human tap still 302s to `back` with no backend call.
reset(); upstream = html();
r = await onRequest(req("https://radarprice.org/api/card/eg/gold?lang=ar&back=/ar/eg/gold/", "GET", { "user-agent": "Mozilla/5.0" }));
ok("human 302", r.status === 302 && r.headers.get("location") === "https://radarprice.org/ar/eg/gold/" && fetchCalls.length === 0);

// 8: same-mount redirect returns the canonical query, no hash/junk/back.
reset();
upstream = () => new Response(null, { status: 302, headers: { location: `${B}/api/card/eg/gold.png?unit=GRAM&x=1&back=/ar/eg/gold/#frag` } });
r = await onRequest(req());
ok("redirect canonical", r.status === 302 && r.headers.get("location") === "https://radarprice.org/api/card/eg/gold.png?unit=gram");

// 9: declared img body over the cap: stale copy if one exists, else
// the brief-cacheable 502 — and nothing is put in either cache.
reset(); upstream = png("x".repeat(3 * MIB));
r = await onRequest(req());
ok("declared huge img 502", r.status === 502 && r.headers.get("cache-control") === "public, max-age=60" && puts.length === 0);
reset();
store.set("https://card-cache.internal/stale/api/card/eg/gold.png",
  new Response("STALE", { status: 200, headers: { "content-type": "image/png", "cache-control": "public, max-age=86400" } }));
upstream = png("x".repeat(3 * MIB));
r = await onRequest(req());
ok("declared huge serves stale", r.status === 200 && r.headers.get("x-card-stale") === "1" && (await r.text()) === "STALE");

// 10: streamed img body crossing the cap mid-stream is cancelled to
// the brief 502; a body exactly at the cap passes and is cached.
reset();
upstream = () => new Response(new ReadableStream({
  start(c) { c.enqueue(new Uint8Array(1536 * 1024)); c.enqueue(new Uint8Array(MIB)); c.close(); },
}), { status: 200, headers: { "content-type": "image/png" } });
r = await onRequest(req());
ok("streamed huge img 502", r.status === 502 && puts.length === 0);
reset(); upstream = png("y".repeat(2 * MIB));
r = await onRequest(req());
ok("at-cap img passes", r.status === 200 && (await r.arrayBuffer()).byteLength === 2 * MIB && puts.length === 2);

// 11: html/share variant cap is the document cap, no-store, uncached;
// exactly at the cap passes.
reset(); upstream = html("x".repeat(300 * 1024));
r = await onRequest(req("https://radarprice.org/api/card/eg/gold.png", "GET", { accept: "text/html" }));
ok("huge html 502", r.status === 502 && r.headers.get("cache-control") === "no-store" && puts.length === 0);
reset(); upstream = html("y".repeat(256 * 1024));
r = await onRequest(req("https://radarprice.org/api/card/eg/gold.png", "GET", { accept: "text/html" }));
ok("at-cap html passes", r.status === 200 && (await r.text()).length === 256 * 1024);

// 12: lying content-length (small declared, huge streamed) still capped.
reset();
upstream = () => new Response(new ReadableStream({
  start(c) { c.enqueue(new Uint8Array(3 * MIB)); c.close(); },
}), { status: 200, headers: { "content-type": "image/png", "content-length": "10" } });
r = await onRequest(req());
ok("lying length 502", r.status === 502);

// 13: mid-stream failure: img falls to stale/brief-502, html to
// no-store 502 — never a truncated body.
const errStream = (type) => () => new Response(new ReadableStream({
  start(c) { c.enqueue(new TextEncoder().encode("partial")); c.error(new Error("boom")); },
}), { status: 200, headers: { "content-type": type } });
reset(); upstream = errStream("image/png");
r = await onRequest(req());
ok("img stream error 502", r.status === 502 && r.headers.get("cache-control") === "public, max-age=60");
reset(); upstream = errStream("text/html");
r = await onRequest(req("https://radarprice.org/api/card/eg/gold.png", "GET", { accept: "text/html" }));
ok("html stream error 502", r.status === 502 && r.headers.get("cache-control") === "no-store");

// 14: small img error keeps its status/body/negative cache; a huge
// error body becomes the brief 502 instead of riding the cache.
reset();
upstream = () => new Response('{"error":"not found"}', { status: 404, headers: { "content-type": "application/json" } });
r = await onRequest(req());
ok("small error kept", r.status === 404 && r.headers.get("cache-control") === "public, max-age=600" && (await r.text()) === '{"error":"not found"}');
reset();
upstream = () => new Response("z".repeat(3 * MIB), { status: 500, headers: { "content-type": "application/json" } });
r = await onRequest(req());
ok("huge error 502", r.status === 502 && r.headers.get("cache-control") === "public, max-age=60");

// 15: a canonical-key edge hit serves despite junk in the request
// query; a pre-cap poisoned entry (declared over cap) is not served.
reset();
store.set("https://card-cache.internal/img/api/card/eg/gold.png?lang=ar",
  new Response("CACHED", { status: 200, headers: { "content-type": "image/png", "cache-control": "public, max-age=300" } }));
upstream = png();
r = await onRequest(req("https://radarprice.org/api/card/eg/gold.png?x=1&lang=AR&back=/ar/eg/gold/"));
ok("canonical hit", r.status === 200 && (await r.text()) === "CACHED" && fetchCalls.length === 0);
reset();
store.set("https://card-cache.internal/img/api/card/eg/gold.png",
  new Response("POISON", { status: 200, headers: { "content-type": "image/png", "content-length": String(3 * MIB) } }));
upstream = png();
r = await onRequest(req());
ok("poisoned hit refetched", r.status === 200 && (await r.text()) === "PNGDATA" && fetchCalls.length === 1);
// ...and a poisoned stale copy is not served on a backend error.
reset();
store.set("https://card-cache.internal/stale/api/card/eg/gold.png",
  new Response("POISON", { status: 200, headers: { "content-type": "image/png", "content-length": String(3 * MIB) } }));
upstream = () => new Response('{"error":"too many requests"}', { status: 429, headers: { "content-type": "application/json" } });
r = await onRequest(req());
ok("poisoned stale not served", r.status === 429 && r.headers.get("x-card-stale") === null);

// 16: regressions — type gates, HEAD, method and mount gates.
reset();
upstream = () => new Response("<html>wake</html>", { status: 200, headers: { "content-type": "text/html" } });
r = await onRequest(req());
ok("non-image img 502", r.status === 502);
reset();
upstream = () => new Response('{"x":1}', { status: 200, headers: { "content-type": "application/json" } });
r = await onRequest(req("https://radarprice.org/api/card/eg/gold.png", "GET", { accept: "text/html" }));
ok("non-html html 502", r.status === 502 && r.headers.get("cache-control") === "no-store");
reset();
upstream = () => new Response(null, { status: 200, headers: { "content-type": "image/png", "content-length": "123" } });
r = await onRequest(req("https://radarprice.org/api/card/eg/gold.png", "HEAD"));
ok("HEAD ok", r.status === 200 && puts.length === 0);
r = await onRequest(req("https://radarprice.org/api/card/eg/gold.png", "POST"));
ok("POST 405", r.status === 405);
r = await onRequest(req("https://radarprice.org/api/cardx/eg/gold.png"));
ok("mount 404", r.status === 404);

console.log(`combined155-card-proxy: ${passed}/${passed} OK`);
