// Body-parser client errors must not flatten to 500. Live before this
// slice (gap scan 2026-12-24): POST /mcp with malformed JSON, a bare
// `null`/`"str"` body, or a body over the 256kb limit all answered
// 500 {"error":"internal error"}, as did malformed JSON on
// /api/freshness — the parsers run in server.js before mountClients and
// the final error handler after it maps every error to 500.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import express from "express";
import cors from "cors";
import { mountClients, bodyParseErrorHandler } from "../clients.js";

function harness() {
  const useHandlers = [];
  const app = {
    use: (...args) => useHandlers.push(args),
    post: () => {}, put: () => {}, delete: () => {}, get: () => {},
  };
  mountClients({
    app, okAdmin: () => false, limited: () => false, clientIp: () => "1.2.3.4",
    EMAIL_RE: /@/, clean: (s) => String(s || ""), getOverview: async () => ({ items: {} }),
    getRates: async () => ({}), BY_SYM: {}, CATALOG: [], sendMail: async () => {},
    sqlImpl: () => Promise.resolve([]),
  });
  // Express error handlers are the 4-arity functions passed to app.use.
  const handler = useHandlers.flat().find((fn) => typeof fn === "function" && fn.length === 4);
  assert.ok(handler, "mountClients registers a 4-arity error handler");
  const call = (err, path = "/mcp") => {
    const res = { code: 200, body: null, headers: {}, headersSent: false,
      status(c) { this.code = c; return this; },
      json(b) { this.body = b; return this; },
      set(k, v) { this.headers[k] = v; return this; } };
    let nexted = null;
    handler(err, { path }, res, (e) => { nexted = e || true; });
    return { res, nexted };
  };
  return { call };
}

test("malformed JSON on /mcp is a JSON-RPC parse error, not 500", () => {
  const { call } = harness();
  const { res, nexted } = call({ type: "entity.parse.failed", status: 400 });
  assert.equal(nexted, null);
  assert.equal(res.code, 400);
  assert.deepEqual(res.body, { jsonrpc: "2.0", id: null, error: { code: -32700, message: "parse error" } });
  assert.equal(res.headers["Cache-Control"], "no-store");
  // Live defect after that slice: the 400 carried no
  // Access-Control-Allow-Origin (express.json ran before pickCors in
  // server.js, so the parse error skipped CORS entirely), and browser
  // MCP clients that had passed preflight could not read the body.
  assert.equal(res.headers["Access-Control-Allow-Origin"], "*");
});

test("malformed JSON elsewhere is 400 invalid json", () => {
  const { call } = harness();
  const { res } = call({ type: "entity.parse.failed", status: 400 }, "/api/freshness");
  assert.equal(res.code, 400);
  assert.deepEqual(res.body, { error: "invalid json" });
});

test("oversize body on /mcp is a 413 JSON-RPC error readable cross-origin", () => {
  const { call } = harness();
  const { res } = call({ type: "entity.too.large", status: 413 });
  assert.equal(res.code, 413);
  // Not the generic {error} shape: /mcp speaks JSON-RPC, so a client
  // parsing the envelope must find the failure there. -32600 (invalid
  // request) — the body was rejected for size, not for JSON syntax,
  // which stays -32700 above.
  assert.deepEqual(res.body, { jsonrpc: "2.0", id: null, error: { code: -32600, message: "payload too large" } });
  assert.equal(res.headers["Access-Control-Allow-Origin"], "*");
  assert.equal(res.headers["Cache-Control"], "no-store");
});

test("unsupported charset/encoding on /mcp is a 415 JSON-RPC error readable cross-origin", () => {
  const { call } = harness();
  for (const type of ["charset.unsupported", "encoding.unsupported"]) {
    const { res } = call({ type, status: 415 });
    assert.equal(res.code, 415);
    assert.deepEqual(res.body, { jsonrpc: "2.0", id: null, error: { code: -32600, message: "unsupported media type" } });
    assert.equal(res.headers["Access-Control-Allow-Origin"], "*");
  }
});

test("oversize/unsupported elsewhere keep the generic shape and gain no open CORS", () => {
  const { call } = harness();
  const big = call({ type: "entity.too.large", status: 413 }, "/api/freshness").res;
  assert.equal(big.code, 413);
  assert.deepEqual(big.body, { error: "payload too large" });
  assert.equal(big.headers["Access-Control-Allow-Origin"], undefined);
  const enc = call({ type: "charset.unsupported", status: 415 }, "/api/freshness").res;
  assert.equal(enc.code, 415);
  assert.deepEqual(enc.body, { error: "unsupported media type" });
  assert.equal(enc.headers["Access-Control-Allow-Origin"], undefined);
  // Lookalike paths are not the open /mcp surface either.
  const look = call({ type: "entity.too.large", status: 413 }, "/mcpx").res;
  assert.deepEqual(look.body, { error: "payload too large" });
  assert.equal(look.headers["Access-Control-Allow-Origin"], undefined);
});

test("server.js runs CORS before the body parsers, so parse errors keep their CORS headers", () => {
  const serverSrc = fs.readFileSync(new URL("../server.js", import.meta.url), "utf8");
  const corsAt = serverSrc.indexOf("app.use(pickCors);");
  assert.ok(corsAt >= 0, "pickCors is registered");
  for (const parser of ["express.json(", "express.urlencoded(", "express.text("]) {
    const at = serverSrc.indexOf(parser);
    assert.ok(at > corsAt, `${parser} must be registered after pickCors`);
  }
});

test("end to end: malformed and oversize POST /mcp answer readable JSON-RPC errors", async () => {
  // Real CORS block sliced from server.js (as in mcp-cors.test.mjs),
  // then the real 256kb parser and the real error handler, in the
  // order server.js now registers them.
  const serverSrc = fs.readFileSync(new URL("../server.js", import.meta.url), "utf8");
  const start = serverSrc.indexOf("const OUR_ORIGINS");
  const endMarker = 'app.options("*", pickCors);';
  const end = serverSrc.indexOf(endMarker);
  assert.ok(start >= 0 && end > start, "CORS block found in server.js");
  const app = express();
  app.set("case sensitive routing", true);
  new Function("app", "cors", serverSrc.slice(start, end + endMarker.length))(app, cors);
  app.use(express.json({ limit: "256kb" }));
  app.use(bodyParseErrorHandler);
  app.post("/mcp", (_req, res) => res.status(401).json({ error: "missing or invalid x-api-key" }));
  const server = app.listen(0, "127.0.0.1");
  await new Promise((r) => server.once("listening", r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const post = (body) => fetch(base + "/mcp", {
    method: "POST",
    headers: { Origin: "https://inspector.example.com", "Content-Type": "application/json" },
    body,
  });
  try {
    const bad = await post("not-json{");
    assert.equal(bad.status, 400);
    assert.equal(bad.headers.get("access-control-allow-origin"), "*");
    assert.deepEqual(await bad.json(), { jsonrpc: "2.0", id: null, error: { code: -32700, message: "parse error" } });
    const big = await post(JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { pad: "x".repeat(300 * 1024) } }));
    assert.equal(big.status, 413);
    assert.equal(big.headers.get("access-control-allow-origin"), "*");
    assert.deepEqual(await big.json(), { jsonrpc: "2.0", id: null, error: { code: -32600, message: "payload too large" } });
  } finally {
    server.close();
  }
});

test("unrelated errors pass through to the final handler untouched", () => {
  const { call } = harness();
  const boom = new Error("boom");
  const { res, nexted } = call(boom);
  assert.equal(nexted, boom);
  assert.equal(res.body, null);
  const typed = { type: "entity.verify.failed", status: 403 };
  assert.equal(call(typed).nexted, typed);
});
