// CORS preflight shape (gap scan 2026-12-24 ~19:42): a real preflight
// (Origin + Access-Control-Request-Method) to own-origins paths answered
// 404 {"error":"not found"}, GET /openapi.json carried no ACAO, and every
// OPTIONS advertised x-admin-token with no Max-Age.
// Run: node --test tests/cors-preflight.test.mjs
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import express from "express";
import cors from "cors";

const serverSrc = fs.readFileSync(new URL("../server.js", import.meta.url), "utf8");
function buildApp() {
  const start = serverSrc.indexOf("const OUR_ORIGINS");
  const endMarker = 'app.options("*", pickCors);';
  const end = serverSrc.indexOf(endMarker);
  assert.ok(start >= 0 && end > start, "CORS block found in server.js");
  const app = express();
  app.set("case sensitive routing", true);
  new Function("app", "cors", serverSrc.slice(start, end + endMarker.length))(app, cors);
  app.get("/openapi.json", (_req, res) => res.json({ openapi: "3.0.0" }));
  app.get("/api/overview", (_req, res) => res.json({ ok: true }));
  app.post("/api/admin/x", (_req, res) => res.json({ ok: true }));
  app.use((_req, res) => res.status(404).json({ error: "not found" }));
  return app;
}
let server, base;
before(async () => { server = buildApp().listen(0, "127.0.0.1"); await new Promise((r) => server.once("listening", r)); base = `http://127.0.0.1:${server.address().port}`; });
after(() => server.close());
const FOREIGN = "https://inspector.example.com", OWN = "https://radarprice.org";
const pre = (path, origin = FOREIGN, headers = "x-api-key") => fetch(base + path, { method: "OPTIONS", headers: { Origin: origin, "Access-Control-Request-Method": "GET", "Access-Control-Request-Headers": headers } });

test("foreign preflight to own-origins paths is a bare 204, never 404, no ACAO, no admin header", async () => {
  for (const p of ["/api/overview", "/csp-report", "/api/health", "/nope-probe", "/mcpx"]) {
    const r = await pre(p);
    assert.equal(r.status, 204, p);
    assert.equal(r.headers.get("access-control-allow-origin"), null, p);
    assert.doesNotMatch(r.headers.get("access-control-allow-headers") || "", /x-admin-token/, p);
  }
});
test("openapi.json is a public spec: foreign preflight and GET readable cross-origin", async () => {
  const r = await pre("/openapi.json");
  assert.equal(r.status, 204);
  assert.equal(r.headers.get("access-control-allow-origin"), "*");
  assert.equal(r.headers.get("access-control-max-age"), "86400");
  assert.doesNotMatch(r.headers.get("access-control-allow-headers") || "", /x-admin-token/);
  const g = await fetch(base + "/openapi.json", { headers: { Origin: FOREIGN } });
  assert.equal(g.status, 200);
  assert.equal(g.headers.get("access-control-allow-origin"), "*");
});
test("own origin preflight echoes origin, Vary Origin, Max-Age, no admin header off admin paths", async () => {
  const r = await pre("/api/overview", OWN);
  assert.equal(r.status, 204);
  assert.equal(r.headers.get("access-control-allow-origin"), OWN);
  assert.match(r.headers.get("vary") || "", /Origin/);
  assert.equal(r.headers.get("access-control-max-age"), "86400");
  assert.doesNotMatch(r.headers.get("access-control-allow-headers") || "", /x-admin-token/);
});
test("x-admin-token advertised only on admin preflight from own origin", async () => {
  const own = await pre("/api/admin/x", OWN, "x-admin-token");
  assert.match(own.headers.get("access-control-allow-headers") || "", /x-admin-token/);
  const foreign = await pre("/api/admin/x", FOREIGN, "x-admin-token");
  assert.equal(foreign.status, 204);
  assert.equal(foreign.headers.get("access-control-allow-origin"), null);
  assert.doesNotMatch(foreign.headers.get("access-control-allow-headers") || "", /x-admin-token/);
});
test("open surfaces keep ACAO * and Max-Age, foreign GET on own surface gets no ACAO", async () => {
  for (const p of ["/v1/price/GOLD", "/mcp", "/embed/GOLD", "/widget.js"]) {
    const r = await pre(p);
    assert.equal(r.headers.get("access-control-allow-origin"), "*", p);
    assert.equal(r.headers.get("access-control-max-age"), "86400", p);
  }
  const g = await fetch(base + "/api/overview", { headers: { Origin: FOREIGN } });
  assert.equal(g.headers.get("access-control-allow-origin"), null);
});
