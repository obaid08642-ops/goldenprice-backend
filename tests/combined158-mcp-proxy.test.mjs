// Package 158: MCP proxy — method allowlist, query drop, request cap
// (backend parser's own 256kb), buffered/capped/shape-checked JSON
// response, SSE streaming preserved. The proxy forwarded every method
// and the raw query, streamed the request unbounded into that parser,
// and streamed the response unbounded with no content check, so an
// HTML wake page, a 200 {"error":...} wake document, or an endless
// chunked body was served verbatim under the site domain.
import assert from "node:assert/strict";
import { onRequest } from "../web/functions/mcp.js";

let passed = 0;
const ok = (name, cond) => { assert.ok(cond, name); passed++; };

let fetchCalls = [];
let upstream = null;
globalThis.fetch = async (target, init) => { fetchCalls.push({ target, init }); return upstream(); };

const RPC = JSON.stringify({ jsonrpc: "2.0", id: 1, result: { tools: [] } });
const DISCOVERY = JSON.stringify({ name: "radar-price", version: "1.1.0", tools: ["search_assets"] });
const MIB = 1024 * 1024;
const ctx = (method = "POST", url = "https://radarprice.org/mcp", body, headers = {}) => ({
  request: new Request(url, {
    method,
    headers: { "x-api-key": "gp_test", "content-type": "application/json", ...headers },
    ...(body !== undefined && method !== "GET" && method !== "HEAD" ? { body } : {}),
  }),
});
const up = (body = RPC, headers = {}, status = 200) =>
  () => new Response(body, { status, headers: { "content-type": "application/json", ...headers } });
const is502 = async (r) => r.status === 502 && (await r.json()).error?.code === -32603;

// 1: normal POST passes byte-identical, no-store, actual length.
fetchCalls = []; upstream = up();
let r = await onRequest(ctx("POST", "https://radarprice.org/mcp", '{"jsonrpc":"2.0","id":1,"method":"ping"}'));
ok("normal POST byte-identical", r.status === 200 && (await r.text()) === RPC);
ok("no-store pinned", r.headers.get("cache-control") === "no-store");
ok("content-length actual", r.headers.get("content-length") === String(RPC.length));
ok("target fixed", fetchCalls[0].target === "https://goldenprice-backend.onrender.com/mcp");
ok("key forwarded upstream only", fetchCalls[0].init.headers.get("x-api-key") === "gp_test");

// 2: GET discovery document passes; query never rides upstream.
fetchCalls = []; upstream = up(DISCOVERY);
r = await onRequest(ctx("GET", "https://radarprice.org/mcp?x-api-key=leak&x=1"));
ok("discovery passes", r.status === 200 && (await r.text()) === DISCOVERY);
ok("query dropped", fetchCalls[0].target === "https://goldenprice-backend.onrender.com/mcp");

// 3: non-surface methods refused in protocol shape, upstream never hit.
for (const m of ["PUT", "DELETE", "PATCH"]) {
  fetchCalls = []; upstream = up();
  r = await onRequest(ctx(m, "https://radarprice.org/mcp", "{}"));
  ok(`${m} 405 rpc`, r.status === 405 && (await r.json()).error?.code === -32601);
  ok(`${m} allow header`, (r.headers.get("allow") || "").includes("POST"));
  ok(`${m} upstream untouched`, fetchCalls.length === 0);
}

// 4: OPTIONS preflight still forwarded (backend CORS decides).
fetchCalls = []; upstream = () => new Response(null, { status: 204, headers: { "access-control-allow-origin": "https://radarprice.org" } });
r = await onRequest(ctx("OPTIONS"));
ok("OPTIONS forwarded 204", r.status === 204 && fetchCalls.length === 1);

// 5: request cap — declared and streamed over 256KiB refused 413 pre-upstream.
fetchCalls = []; upstream = up();
r = await onRequest(ctx("POST", "https://radarprice.org/mcp", "x".repeat(300 * 1024)));
ok("oversized request 413 rpc", r.status === 413 && (await r.json()).error?.code === -32600);
ok("oversized request upstream untouched", fetchCalls.length === 0);
const streamReq = new Request("https://radarprice.org/mcp", {
  method: "POST", headers: { "content-type": "application/json" },
  body: new ReadableStream({ start(c) { c.enqueue(new Uint8Array(200 * 1024)); c.enqueue(new Uint8Array(200 * 1024)); c.close(); } }),
  duplex: "half",
});
r = await onRequest({ request: streamReq });
ok("streamed oversized request 413", r.status === 413 && fetchCalls.length === 0);

// 6: 200 that is not protocol/discovery shape is not an MCP answer.
for (const [name, body, headers] of [
  ["wake error json", JSON.stringify({ error: "waking up" }), {}],
  ["json array", "[]", {}],
  ["jsonrpc wrong version", JSON.stringify({ jsonrpc: "1.0", id: 1, result: {} }), {}],
  ["discovery without tools", JSON.stringify({ name: "radar-price" }), {}],
  ["invalid json", "{not json", {}],
  ["html wake page", "<html>waking</html>", { "content-type": "text/html" }],
]) {
  upstream = up(body, headers);
  r = await onRequest(ctx("POST", "https://radarprice.org/mcp", "{}"));
  ok(`502: ${name}`, await is502(r));
}

// 7: error statuses keep their own JSON (requireKey 401 shape).
upstream = up(JSON.stringify({ error: "missing or invalid x-api-key" }), {}, 401);
r = await onRequest(ctx("POST", "https://radarprice.org/mcp", "{}"));
ok("401 json untouched", r.status === 401 && (await r.json()).error.includes("x-api-key"));
upstream = up("<html>bad gateway</html>", { "content-type": "text/html" }, 502);
r = await onRequest(ctx("POST", "https://radarprice.org/mcp", "{}"));
ok("upstream html 502 becomes rpc 502", await is502(r));

// 8: notifications 202 empty passes; +json media type passes.
upstream = () => new Response(null, { status: 202 });
r = await onRequest(ctx("POST", "https://radarprice.org/mcp", "{}"));
ok("202 empty passes", r.status === 202 && (await r.text()) === "");
upstream = up(RPC, { "content-type": "application/vnd.mcp+json; charset=utf-8" });
r = await onRequest(ctx("POST", "https://radarprice.org/mcp", "{}"));
ok("+json passes", r.status === 200 && (await r.text()) === RPC);

// 9: response cap — declared, streamed-lying, mid-stream error.
upstream = up(RPC, { "content-length": String(5 * MIB) });
r = await onRequest(ctx("POST", "https://radarprice.org/mcp", "{}"));
ok("declared oversized response 502", await is502(r));
upstream = () => new Response(new ReadableStream({
  start(c) { c.enqueue(new Uint8Array(3 * MIB)); c.enqueue(new Uint8Array(3 * MIB)); c.close(); },
}), { status: 200, headers: { "content-type": "application/json", "content-length": "10" } });
r = await onRequest(ctx("POST", "https://radarprice.org/mcp", "{}"));
ok("streamed oversized response 502", await is502(r));
upstream = () => new Response(new ReadableStream({
  start(c) { c.enqueue(new TextEncoder().encode('{"jsonrpc":"2.0"')); c.error(new Error("boom")); },
}), { status: 200, headers: { "content-type": "application/json" } });
r = await onRequest(ctx("POST", "https://radarprice.org/mcp", "{}"));
ok("mid-stream error 502 not truncated", await is502(r));

// 10: SSE still streams through uncapped.
upstream = () => new Response("event: message\ndata: {}\n\n", { status: 200, headers: { "content-type": "text/event-stream" } });
r = await onRequest(ctx("POST", "https://radarprice.org/mcp", "{}"));
ok("SSE passes streaming", r.status === 200 && (await r.text()).includes("event: message"));

// 11: upstream cache/encoding headers do not survive the buffered body.
upstream = up(RPC, { expires: "Wed, 01 Jan 2031 00:00:00 GMT", age: "999", vary: "*", "content-encoding": "gzip", "content-length": "999999" });
r = await onRequest(ctx("POST", "https://radarprice.org/mcp", "{}"));
ok("expires/age/vary/encoding stripped", !r.headers.has("expires") && !r.headers.has("age") && !r.headers.has("vary") && !r.headers.has("content-encoding"));
ok("lying length reset", r.headers.get("content-length") === String(RPC.length) && (await r.text()) === RPC);

// 12: same-mount redirect rewritten without query/fragment; foreign 502.
upstream = () => new Response("<html>redirect</html>", { status: 307, headers: { location: "https://goldenprice-backend.onrender.com/mcp/?x=1#frag", "content-type": "text/html" } });
r = await onRequest(ctx("POST", "https://radarprice.org/mcp", "{}"));
ok("redirect rewritten bare", r.status === 307 && r.headers.get("location") === "https://radarprice.org/mcp/");
upstream = () => new Response(null, { status: 307, headers: { location: "https://evil.example/mcp" } });
r = await onRequest(ctx("POST", "https://radarprice.org/mcp", "{}"));
ok("foreign redirect 502", await is502(r));

// 13: mount confinement unchanged; HEAD bodiless.
fetchCalls = []; upstream = up();
r = await onRequest(ctx("POST", "https://radarprice.org/mcp/%2e%2e/api/overview", "{}"));
ok("outside mount 404 rpc", r.status === 404 && fetchCalls.length === 0);
upstream = up(RPC);
r = await onRequest(ctx("HEAD"));
ok("HEAD bodiless", r.status === 200 && (await r.text()) === "");

console.log(`combined158-mcp-proxy: ${passed} passed`);
