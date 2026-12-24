// OpenAPI auth/rate-limit responses: every keyed operation must declare
// 401 and 429. Live 2026-12-24, all nine /v1 families answer 401 without
// a key and the spec's own info text promises 429 over any cap, but only
// /v1/overview and /mcp declared either response — generated SDKs and
// API directories modelled auth/rate-limit failure as impossible on
// chart, price, rates, currencies, local, local history, symbols, usage.
// Public operations (security: []) must NOT gain them.
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const specPath = process.env.OPENAPI_SPEC_PATH || path.join(here, "..", "openapi-spec.js");
const { buildOpenApiSpec } = await import(pathToFileURL(specPath).href);
const spec = buildOpenApiSpec([{ sym: "GOLD" }, { sym: "BTC" }]);

let passed = 0, failed = 0;
const ok = (name, cond) => {
  if (cond) { passed++; } else { failed++; console.error(`FAIL ${name}`); }
};

const ops = [];
for (const [p, methods] of Object.entries(spec.paths))
  for (const [m, op] of Object.entries(methods)) ops.push([`${m.toUpperCase()} ${p}`, op]);

ok("operations present", ops.length >= 16);
ok("global ApiKey security", JSON.stringify(spec.security) === JSON.stringify([{ ApiKey: [] }]));

let keyed = 0, pub = 0;
for (const [name, op] of ops) {
  const isPublic = Array.isArray(op.security) && op.security.length === 0;
  if (isPublic) {
    pub++;
    ok(`${name} public: no 401`, !("401" in op.responses));
    ok(`${name} public: no 429`, !("429" in op.responses));
  } else {
    keyed++;
    ok(`${name} keyed: declares 401`, op.responses["401"]?.description === "Missing or inactive key");
    ok(`${name} keyed: declares 429`, /limitScope/.test(op.responses["429"]?.description ?? ""));
  }
  ok(`${name} declares 200`, "200" in op.responses);
}
ok("keyed operations counted", keyed === 11);
ok("public operations counted", pub === 5);

// Pre-existing specific responses survive the addition.
ok("price keeps 400/403/404", ["400", "403", "404"].every((c) => c in spec.paths["/v1/price/{symbol}"].get.responses));
ok("local history keeps 400/403/503", ["400", "403", "503"].every((c) => c in spec.paths["/v1/local/{country}/history"].get.responses));
ok("chart keeps 403", "403" in spec.paths["/v1/chart/{symbol}"].get.responses);

console.log(`openapi-auth-responses: ${passed} passed, ${failed} failed`);
if (failed) process.exit(1);
console.log("openapi-auth-responses OK");
