// /v1 is a read-only JSON API (every backend route is GET; OPTIONS is
// CORS preflight). The edge proxy must not forward write methods with
// unbounded bodies, invented query keys (a key pasted in the query rode
// to backend logs), or stream an unbounded / non-JSON 200 body back
// under the site domain.
import test from "node:test";
import assert from "node:assert/strict";
import { onRequest } from "../web/functions/v1/[[path]].js";

const json = (body = "{}", init = {}) => new Response(body, { status: 200, headers: { "content-type": "application/json" }, ...init });

async function run(request, upstream) {
  const orig = globalThis.fetch;
  let seen = null;
  globalThis.fetch = async (url, init) => { seen = { url: String(url), init }; return upstream(url, init); };
  try { return { res: await onRequest({ request }), seen }; }
  finally { globalThis.fetch = orig; }
}
const req = (path, init = {}) => new Request("https://radarprice.org" + path, { headers: { "x-api-key": "k" }, ...init });

test("write methods are refused at the edge, never forwarded", async () => {
  for (const method of ["POST", "PUT", "PATCH", "DELETE"]) {
    const { res, seen } = await run(req("/v1/overview", { method, body: "x".repeat(10) }), async () => json());
    assert.equal(res.status, 405, method);
    assert.match(res.headers.get("allow") || "", /GET/);
    assert.equal(seen, null, method + " must not reach upstream");
  }
});

test("only documented query keys reach upstream; a pasted key is dropped", async () => {
  const { res, seen } = await run(
    req("/v1/chart/GOLD?days=30&points=400&api_key=SECRET&x-api-key=SECRET&token=SECRET&junk=1"),
    async () => json());
  assert.equal(res.status, 200);
  assert.equal(seen.url, "https://goldenprice-backend.onrender.com/v1/chart/GOLD?days=30&points=400");
  const price = await run(req("/v1/price/GOLD?unit=gram&currency=EGP&unit=ounce"), async () => json());
  assert.equal(price.seen.url, "https://goldenprice-backend.onrender.com/v1/price/GOLD?unit=gram&currency=EGP&unit=ounce");
  const hist = await run(req("/v1/local/EG/history?series=fuel&field=petrol95&since=2026-01-01&limit=10"), async () => json());
  assert.match(hist.seen.url, /series=fuel&field=petrol95&since=2026-01-01&limit=10$/);
});

test("a non-JSON 200 (wake/error page) becomes the JSON 502", async () => {
  const { res } = await run(req("/v1/overview"), async () =>
    new Response("<html>waking</html>", { status: 200, headers: { "content-type": "text/html" } }));
  assert.equal(res.status, 502);
  assert.deepEqual(await res.json(), { error: "upstream_unavailable" });
});

test("oversize declared and streamed bodies are refused, stream cancelled", async () => {
  const declared = await run(req("/v1/overview"), async () =>
    json("{}", { headers: { "content-type": "application/json", "content-length": String(64 * 1024 * 1024) } }));
  assert.equal(declared.res.status, 502);
  let cancelled = false;
  const big = new ReadableStream({
    start(c) { c.enqueue(new TextEncoder().encode("x".repeat(1024 * 1024))); },
    pull(c) { c.enqueue(new TextEncoder().encode("x".repeat(1024 * 1024))); },
    cancel() { cancelled = true; },
  });
  const streamed = await run(req("/v1/overview"), async () =>
    new Response(big, { status: 200, headers: { "content-type": "application/json" } }));
  assert.equal(streamed.res.status, 502);
  assert.equal(cancelled, true);
});

test("mid-stream error answers 502, never a truncated 200", async () => {
  const broken = new ReadableStream({
    start(c) { c.enqueue(new TextEncoder().encode('{"partial"')); c.error(new Error("cut")); },
  });
  const { res } = await run(req("/v1/overview"), async () =>
    new Response(broken, { status: 200, headers: { "content-type": "application/json" } }));
  assert.equal(res.status, 502);
});

test("normal JSON, error JSON, HEAD and OPTIONS pass with honest length", async () => {
  const ok = await run(req("/v1/overview"), async () =>
    json('{"items":{}}', { headers: { "content-type": "application/json; charset=utf-8", "content-encoding": "br", "content-length": "999", etag: '"e1"' } }));
  assert.equal(ok.res.status, 200);
  assert.equal(await ok.res.text(), '{"items":{}}');
  assert.equal(ok.res.headers.get("content-length"), "12");
  assert.equal(ok.res.headers.get("content-encoding"), null);
  assert.equal(ok.res.headers.get("etag"), '"e1"');
  assert.equal(ok.res.headers.get("cache-control"), "no-store");
  const err = await run(req("/v1/price/NOPE"), async () =>
    new Response('{"error":"unknown symbol"}', { status: 404, headers: { "content-type": "application/json" } }));
  assert.equal(err.res.status, 404);
  assert.deepEqual(await err.res.json(), { error: "unknown symbol" });
  const head = await run(req("/v1/overview", { method: "HEAD" }), async () =>
    new Response(null, { status: 200, headers: { "content-type": "application/json", "content-length": "1234" } }));
  assert.equal(head.res.status, 200);
  assert.equal(head.res.headers.get("content-length"), "1234");
  assert.equal(await head.res.text(), "");
  const opt = await run(req("/v1/overview", { method: "OPTIONS" }), async () =>
    new Response(null, { status: 204, headers: { "access-control-allow-origin": "*" } }));
  assert.equal(opt.res.status, 204);
  assert.equal(opt.res.headers.get("access-control-allow-origin"), "*");
});
