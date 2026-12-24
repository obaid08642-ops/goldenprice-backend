// Case-sensitive routing + final JSON 404 guard.
// Every gate in server.js matches lowercase path prefixes (security
// headers, CORS selection, Origin gate, cache/privacy classification,
// admin lockout, billing raw-body capture); Express routing defaulted
// to case-insensitive, so /API/OVERVIEW reached the same handler past
// every gate and /API/ADMIN/HEALTH answered shared-cacheable instead
// of no-store. Unknown paths also fell through to the Express HTML
// 404 carrying a public cache header.
// Run: node --test tests/server-case-routing.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const src = readFileSync(new URL("../server.js", import.meta.url), "utf8");

test("routing is case-sensitive so lowercase gates cannot be bypassed", () => {
  assert.match(src, /app\.set\("case sensitive routing", true\);/);
  // The setting must land before the first route/middleware registration.
  assert.ok(src.indexOf('app.set("case sensitive routing"') < src.indexOf('app.use("/api/hit"'));
});

test("final handler answers unknown paths with JSON 404 and no-store", () => {
  const tail = src.slice(src.indexOf("// Final 404"));
  assert.match(tail, /res\.status\(404\)\.set\("Cache-Control", "no-store"\)\.json\(\{ error: "not found" \}\)/);
  // It must be registered after the embed routes and before listen.
  assert.ok(src.indexOf("// Final 404") > src.indexOf('app.get("/embed/:symbol"'));
  assert.ok(src.indexOf("// Final 404") < src.indexOf("app.listen(PORT"));
});

test("monthly perf horizons that cannot be measured are nulled", () => {
  assert.match(src, /if \(BY_SYM\[sym\]\?\.monthly\) \{ perf\.d7 = null; perf\.d30 = null; perf\.y1 = null; \}/);
});

test("staleness window has a single source in data-quality.js", () => {
  assert.match(src, /import \{[^}]*staleWindowMs[^}]*\} from "\.\/data-quality\.js";/);
  assert.ok(!/const staleWindowMs =/.test(src), "duplicated staleWindowMs must not return");
});
