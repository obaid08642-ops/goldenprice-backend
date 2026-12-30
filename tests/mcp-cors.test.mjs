// MCP CORS (gap scan 2026-12-24): a browser preflight to /mcp answered
// 404 with no Access-Control headers, so browser MCP clients failed before
// ever sending their key, while /v1 preflight answered 204 with ACAO *.
// /mcp is the same key-gated developer API as /v1 (clients.js requireKey),
// so pickCors must route the exact /mcp path to openCors — and nothing
// else may widen: /api data stays own-origins-only and lookalike paths
// (/mcpx) stay closed. The key gate itself is untouched: POST /mcp
// without a key still answers 401.
// Run: node --test tests/mcp-cors.test.mjs
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import express from "express";
import cors from "cors";

const serverSrc = fs.readFileSync(new URL("../server.js", import.meta.url), "utf8");
const clientsSrc = fs.readFileSync(new URL("../clients.js", import.meta.url), "utf8");

// Exercise the real CORS block from server.js (not a copy): slice it out
// and run it against a bare app, then mount a key gate shaped exactly
// like clients.js requireKey (pinned below) on POST /mcp.
function buildApp() {
  const start = serverSrc.indexOf("const OUR_ORIGINS");
  const endMarker = 'app.options("*", pickCors);';
  const end = serverSrc.indexOf(endMarker);
  assert.ok(start >= 0 && end > start, "CORS block found in server.js");
  const block = serverSrc.slice(start, end + endMarker.length);
  const app = express();
  app.set("case sensitive routing", true);
  new Function("app", "cors", block)(app, cors);
  app.post("/mcp", (req, res) => {
    const key = String(req.headers["x-api-key"] || "");
    if (!/^gp_[0-9a-f]{36}$/.test(key))
      return res.status(401).json({ error: "missing or invalid x-api-key" });
    return res.json({ ok: true });
  });
  app.get("/api/overview", (_req, res) => res.json({ ok: true }));
  return app;
}

let server, base;
before(async () => {
  server = buildApp().listen(0, "127.0.0.1");
  await new Promise((r) => server.once("listening", r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());

const FOREIGN = "https://inspector.example.com";
const preflight = (path) =>
  fetch(base + path, {
    method: "OPTIONS",
    headers: {
      Origin: FOREIGN,
      "Access-Control-Request-Method": "POST",
      "Access-Control-Request-Headers": "content-type,x-api-key",
    },
  });

test("preflight OPTIONS /mcp from a foreign origin succeeds with open CORS", async () => {
  const res = await preflight("/mcp");
  assert.equal(res.status, 204);
  assert.equal(res.headers.get("access-control-allow-origin"), "*");
  assert.match(res.headers.get("access-control-allow-methods") || "", /POST/);
  assert.match((res.headers.get("access-control-allow-headers") || "").toLowerCase(), /x-api-key/);
  assert.match((res.headers.get("access-control-allow-headers") || "").toLowerCase(), /content-type/);
});

test("POST /mcp without a key still answers 401, now readable cross-origin", async () => {
  const res = await fetch(base + "/mcp", {
    method: "POST",
    headers: { Origin: FOREIGN, "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
  });
  assert.equal(res.status, 401);
  assert.equal(res.headers.get("access-control-allow-origin"), "*");
  assert.deepEqual(await res.json(), { error: "missing or invalid x-api-key" });
});

test("own-origins surface stays closed to foreign origins (no widening)", async () => {
  const res = await preflight("/api/overview");
  assert.notEqual(res.headers.get("access-control-allow-origin"), "*");
  assert.notEqual(res.headers.get("access-control-allow-origin"), FOREIGN);
  const lookalike = await preflight("/mcpx");
  assert.notEqual(lookalike.headers.get("access-control-allow-origin"), "*");
  // And our own origin still gets its CORS answer on the closed surface.
  const own = await fetch(base + "/api/overview", {
    method: "OPTIONS",
    headers: {
      Origin: "https://radarprice.org",
      "Access-Control-Request-Method": "GET",
    },
  });
  assert.equal(own.headers.get("access-control-allow-origin"), "https://radarprice.org");
});

test("key gate and route shape in clients.js are untouched", () => {
  assert.ok(clientsSrc.includes('app.post("/mcp", requireKey'));
  assert.ok(clientsSrc.includes('app.get("/mcp", requireKey'));
  assert.ok(clientsSrc.includes('apiKeyUnauthorized(res, "missing_or_invalid_api_key", "missing or invalid x-api-key")'));
  assert.ok(clientsSrc.includes('return res.status(401).json({ error, code, docs: API_DOCS_URL })'));
  assert.ok(clientsSrc.includes('res.status(503).json({ error: "storage unavailable", code: "storage_unavailable", docs: API_DOCS_URL })'),
    "storage outage is an honest 503, never a 401 that blames the key");
  assert.ok(serverSrc.includes('req.path === "/mcp"'), "pickCors routes exact /mcp to openCors");
});
