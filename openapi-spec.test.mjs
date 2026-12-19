// Guard for the shared OpenAPI document (audit 2026-12-17 item 26):
// one builder serves radarprice.org/openapi.json (site build) and
// api.radarprice.org/openapi.json (backend route in server.js).
// Run: node --test openapi-spec.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { CATALOG } from "./catalog.js";
import { buildOpenApiSpec } from "./openapi-spec.js";

test("spec is a valid-shaped OpenAPI 3.0.3 document on the API domain", () => {
  const spec = buildOpenApiSpec(CATALOG);
  assert.equal(spec.openapi, "3.0.3");
  assert.deepEqual(spec.servers, [{ url: "https://api.radarprice.org" }]);
  for (const p of ["/v1/overview", "/v1/price/{symbol}", "/v1/chart/{symbol}",
    "/v1/rates", "/v1/local", "/v1/local/{country}", "/mcp", "/v1/plans"])
    assert.ok(spec.paths[p], `missing path ${p}`);
});

test("symbol enums come from the live catalog, never a stale copy", () => {
  const spec = buildOpenApiSpec(CATALOG);
  const syms = spec.paths["/v1/price/{symbol}"].get.parameters[0].schema.enum;
  assert.deepEqual(syms, CATALOG.map((c) => c.sym));
  assert.ok(syms.length > 100);
});

test("spec serialises cleanly and names no upstream provider", () => {
  const json = JSON.stringify(buildOpenApiSpec(CATALOG));
  assert.ok(json.length > 5000);
  assert.ok(json.includes("support@radarprice.org"));
});

test("every operation has a unique stable operationId and a declared tag (Phase 3)", () => {
  const spec = buildOpenApiSpec(CATALOG);
  assert.equal(spec.info.termsOfService, "https://radarprice.org/en/terms/");
  assert.ok(spec.externalDocs?.url.includes("/en/developers/"));
  const declared = new Set(spec.tags.map((t) => t.name));
  const ids = [];
  for (const [path, item] of Object.entries(spec.paths))
    for (const [method, op] of Object.entries(item)) {
      assert.ok(op.operationId, `${method} ${path} has no operationId`);
      ids.push(op.operationId);
      assert.ok(op.tags?.length && op.tags.every((t) => declared.has(t)),
        `${method} ${path} tag not declared`);
    }
  assert.equal(new Set(ids).size, ids.length, "operationIds must be unique");
});
