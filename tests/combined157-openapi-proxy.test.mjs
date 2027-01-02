// Package 157: openapi.json proxy — spec validation + body cap + cache pin.
// The proxy gated only on status 200 + a JSON content-type, then streamed
// the upstream body unbounded under the public cache and passed an
// upstream cache-control through untouched: a wake/error JSON document, a
// multi-megabyte body, or a year-long immutable max-age from a misrouted
// or compromised backend all became the site's spec at /openapi.json
// instead of the site-generated fallback this Function exists to serve.
import assert from "node:assert/strict";
import { onRequest } from "../web/functions/openapi.json.js";

let passed = 0;
const ok = (name, cond) => { assert.ok(cond, name); passed++; };

let fetchCalls = [];
let upstream = null;
globalThis.fetch = async (target, init) => { fetchCalls.push({ target, init }); return upstream(); };

const SPEC = JSON.stringify({
  openapi: "3.0.3",
  info: { title: "Radar Price API", version: "1.0.0" },
  paths: { "/v1/price/{symbol}": { get: { responses: { 200: { description: "OK" } } } } },
});
const MIB = 1024 * 1024;
const ctx = (method = "GET") => ({
  request: new Request("https://radarprice.org/openapi.json", { method }),
  next: async () => new Response("STATIC-SPEC", { status: 200, headers: { "x-fallback": "1" } }),
});
const up = (body = SPEC, headers = {}, status = 200) =>
  () => new Response(body, { status, headers: { "content-type": "application/json", ...headers } });
const isFallback = async (r) => r.headers.get("x-fallback") === "1" && (await r.text()) === "STATIC-SPEC";

// 1: normal spec passes byte-identical with the documented 5-minute cache.
fetchCalls = []; upstream = up();
let r = await onRequest(ctx());
ok("normal 200 byte-identical", r.status === 200 && (await r.text()) === SPEC);
ok("cache pinned 300", r.headers.get("cache-control") === "public, max-age=300, s-maxage=300, stale-while-revalidate=600, stale-if-error=86400");
ok("content-length actual", r.headers.get("content-length") === String(SPEC.length));
ok("upstream target fixed", fetchCalls[0].target === "https://goldenprice-backend.onrender.com/openapi.json");

// 2: upstream cache policy never widens (or narrows) the documented pin.
upstream = up(SPEC, { "cache-control": "public, max-age=31536000, immutable" });
r = await onRequest(ctx());
ok("immutable year clamped to pin", r.headers.get("cache-control") === "public, max-age=300, s-maxage=300, stale-while-revalidate=600, stale-if-error=86400" && (await r.text()) === SPEC);
upstream = up(SPEC, { "cache-control": "private, no-store", expires: "Wed, 01 Jan 2031 00:00:00 GMT", age: "999999" });
r = await onRequest(ctx());
ok("private/no-store replaced by pin", r.headers.get("cache-control") === "public, max-age=300, s-maxage=300, stale-while-revalidate=600, stale-if-error=86400");
ok("expires/age stripped", !r.headers.has("expires") && !r.headers.has("age"));

// 3: encoding/length/vary from upstream do not survive the buffered body.
upstream = up(SPEC, { "content-encoding": "gzip", "content-length": "999999", vary: "*" });
r = await onRequest(ctx());
ok("content-encoding stripped", !r.headers.has("content-encoding"));
ok("lying content-length reset", r.headers.get("content-length") === String(SPEC.length));
ok("vary stripped", !r.headers.has("vary") && (await r.text()) === SPEC);

// 4: a 200 JSON document that is not an OpenAPI spec is not a spec.
for (const [name, body] of [
  ["wake/error json", JSON.stringify({ error: "waking up" })],
  ["json array", "[]"],
  ["json string", '"openapi"'],
  ["json null", "null"],
  ["missing openapi field", JSON.stringify({ info: {}, paths: { "/x": {} } })],
  ["swagger 2.0", JSON.stringify({ openapi: "2.0", info: {}, paths: { "/x": {} } })],
  ["missing info", JSON.stringify({ openapi: "3.0.3", paths: { "/x": {} } })],
  ["empty paths", JSON.stringify({ openapi: "3.0.3", info: {}, paths: {} })],
  ["paths not object", JSON.stringify({ openapi: "3.0.3", info: {}, paths: [] })],
  ["invalid json", "{not json"],
  ["empty body", ""],
]) {
  upstream = up(body);
  r = await onRequest(ctx());
  ok(`fallback: ${name}`, await isFallback(r));
}

// 5: OpenAPI 3.1 and +json media types still pass.
upstream = up(SPEC.replace("3.0.3", "3.1.0"), { "content-type": "application/vnd.oai.openapi+json; charset=utf-8" });
r = await onRequest(ctx());
ok("3.1 +json passes", r.status === 200 && (await r.text()).includes("3.1.0"));

// 6: body cap — declared, streamed-lying, and mid-stream error all fall
// back; a spec padded to exactly the cap still passes.
upstream = up(SPEC, { "content-length": String(MIB + 1) });
r = await onRequest(ctx());
ok("declared oversize fallback", await isFallback(r));

const big = SPEC + " ".repeat(MIB); // valid JSON, over the cap
upstream = up(big, { "content-length": "10" });
r = await onRequest(ctx());
ok("streamed oversize lying length fallback", await isFallback(r));

upstream = () => new Response(new ReadableStream({
  start(c) { c.enqueue(new TextEncoder().encode(SPEC.slice(0, 20))); c.error(new Error("boom")); },
}), { status: 200, headers: { "content-type": "application/json" } });
r = await onRequest(ctx());
ok("mid-stream error fallback", await isFallback(r));

const exact = SPEC + " ".repeat(MIB - SPEC.length);
upstream = up(exact);
r = await onRequest(ctx());
ok("exactly-at-cap passes", r.status === 200 && (await r.text()).length === MIB);

// 7: HEAD answers headers only, with the real length.
upstream = up();
r = await onRequest(ctx("HEAD"));
ok("HEAD null body + length", r.status === 200 && (await r.text()) === "" &&
  r.headers.get("content-length") === String(SPEC.length) &&
  r.headers.get("cache-control") === "public, max-age=300, s-maxage=300, stale-while-revalidate=600, stale-if-error=86400");

// 8: existing gates unchanged — method, status, content-type, strips.
fetchCalls = []; upstream = up();
r = await onRequest(ctx("POST"));
ok("POST falls through, no fetch", await isFallback(r) && fetchCalls.length === 0);
for (const status of [302, 404, 500]) {
  upstream = up(SPEC, status === 302 ? { location: "https://evil.example/spec.json" } : {}, status);
  r = await onRequest(ctx());
  ok(`upstream ${status} fallback`, await isFallback(r));
}
upstream = up("<html>wake</html>", { "content-type": "text/html" });
r = await onRequest(ctx());
ok("html content-type fallback", await isFallback(r));
upstream = up(SPEC, { "set-cookie": "pref=evil", refresh: "0; url=https://evil.example/", "x-frame-options": "DENY" });
r = await onRequest(ctx());
ok("dangerous headers still stripped", !r.headers.has("set-cookie") && !r.headers.has("refresh") &&
  !r.headers.has("x-frame-options") && (await r.text()) === SPEC);

console.log(`combined157-openapi-proxy: ${passed} passed`);
