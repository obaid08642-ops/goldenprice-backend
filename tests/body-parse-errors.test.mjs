// Body-parser client errors must not flatten to 500. Live before this
// slice (gap scan 2026-12-24): POST /mcp with malformed JSON, a bare
// `null`/`"str"` body, or a body over the 256kb limit all answered
// 500 {"error":"internal error"}, as did malformed JSON on
// /api/freshness — the parsers run in server.js before mountClients and
// the final error handler after it maps every error to 500.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mountClients } from "../clients.js";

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
});

test("malformed JSON elsewhere is 400 invalid json", () => {
  const { call } = harness();
  const { res } = call({ type: "entity.parse.failed", status: 400 }, "/api/freshness");
  assert.equal(res.code, 400);
  assert.deepEqual(res.body, { error: "invalid json" });
});

test("oversize body is 413, unsupported charset/encoding is 415", () => {
  const { call } = harness();
  assert.equal(call({ type: "entity.too.large", status: 413 }).res.code, 413);
  assert.deepEqual(call({ type: "entity.too.large", status: 413 }).res.body, { error: "payload too large" });
  assert.equal(call({ type: "charset.unsupported", status: 415 }).res.code, 415);
  assert.equal(call({ type: "encoding.unsupported", status: 415 }).res.code, 415);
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
