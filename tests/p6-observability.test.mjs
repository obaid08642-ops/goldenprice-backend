import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { redact, logLine, createLogger, createErrorTracker, createAlerter,
  evaluateHealth, conversionParams, aggregateAdTelemetry } from "../observability.js";

test("redact strips secrets/PII keys, caps strings, survives nesting", () => {
  const out = redact({ api_key: "x", email: "a@b.c", nested: { token: "t", ok: 1 }, long: "y".repeat(900) });
  assert.equal(out.api_key, "[redacted]"); assert.equal(out.email, "[redacted]");
  assert.equal(out.nested.token, "[redacted]"); assert.equal(out.nested.ok, 1);
  assert.ok(out.long.length <= 501);
});
test("structured log line is JSON with ts/level/event", () => {
  const j = JSON.parse(logLine("error", "freshness_alert", { incident: "stale:GOLD", secret: "s" }, 0));
  assert.equal(j.level, "error"); assert.equal(j.event, "freshness_alert"); assert.equal(j.secret, "[redacted]");
  const lines = []; createLogger({ sink: { error: (l) => lines.push(l) }, structured: true }).error("x", { a: 1 });
  assert.equal(JSON.parse(lines[0]).a, 1);
});
test("error tracker env-gated: disabled = no network; enabled posts redacted", async () => {
  let calls = 0; const fetchImpl = async (u, o) => { calls++; assert.ok(!o.body.includes("hunter2")); return { ok: true }; };
  const off = createErrorTracker({ env: {}, fetchImpl });
  assert.equal((await off.capture(new Error("boom"))).sent, false); assert.equal(calls, 0);
  const on = createErrorTracker({ env: { ERROR_WEBHOOK_URL: "https://hooks.example/x" }, fetchImpl });
  assert.equal((await on.capture(new Error("boom"), { token: "hunter2", path: "/v1" })).sent, true);
  assert.equal(calls, 1); assert.deepEqual(on.stats(), { sent: 1, dropped: 0, failed: 0 });
  const bad = createErrorTracker({ env: { ERROR_WEBHOOK_URL: "http://insecure/x" }, fetchImpl });
  assert.equal(bad.config.enabled, false);
});
test("alerter cooldown dedupes, disabled without webhook", async () => {
  let calls = 0, t = 0;
  const a = createAlerter({ env: { OPS_ALERT_WEBHOOK_URL: "https://hooks.example/a" },
    fetchImpl: async () => { calls++; return { ok: true }; }, cooldownMs: 1000, now: () => t });
  assert.equal((await a.alert("k", "x")).sent, true);
  assert.equal((await a.alert("k", "x")).reason, "cooldown"); assert.equal(calls, 1);
  t = 2000; assert.equal((await a.alert("k", "x")).sent, true);
  assert.equal((await createAlerter({ env: {} }).alert("k", "x")).reason, "disabled");
});
test("evaluateHealth: ok / degraded / down honesty", () => {
  assert.equal(evaluateHealth({ health: { ok: true, data: {} }, status: { cacheAgeMs: 1000, dbEnabled: true } }).state, "ok");
  assert.equal(evaluateHealth({ health: { ok: true, data: { degraded: true } }, status: { cacheAgeMs: 1, dbEnabled: true } }).state, "degraded");
  assert.equal(evaluateHealth({ health: null, status: null }).state, "down");
  assert.equal(evaluateHealth({ health: { ok: true, data: {} }, status: { cacheAgeMs: 99 * 60e3, dbEnabled: true } }).state, "down");
});
test("conversion params allowlist drops email/key material", () => {
  assert.deepEqual(conversionParams("key_signup", { plan: "free", email: "a@b.c", api_key: "k" }), { plan: "free" });
  assert.equal(conversionParams("nope", {}), null);
});
test("ad telemetry aggregation fill/view rates, no invented revenue", () => {
  const rows = aggregateAdTelemetry([
    { ev: "assigned", net: "adsterra", slot: "sec1", page: "gold" },
    { ev: "filled", net: "adsterra", slot: "sec1", page: "gold" },
    { ev: "viewable", net: "adsterra", slot: "sec1", page: "gold" },
    { ev: "assigned", net: "adsterra", slot: "sec1", page: "gold" }, null, "junk"]);
  assert.equal(rows.length, 1); assert.equal(rows[0].fillRate, 0.5); assert.equal(rows[0].viewRate, 1);
  assert.ok(!("revenue" in rows[0]));
});
test("wiring pins: server, analytics conversions, ads dimensions, scripts guard prod", () => {
  const server = fs.readFileSync(new URL("../server.js", import.meta.url), "utf8");
  assert.ok(server.includes("errorTracker.capture") && server.includes("observability:"));
  const analytics = fs.readFileSync(new URL("../web/src/scripts/analytics.ts", import.meta.url), "utf8");
  for (const fn of ["trackKeySignup", "trackPurchase", "trackAlertCreate"]) assert.ok(analytics.includes(fn), fn);
  const ads = fs.readFileSync(new URL("../web/src/lib/ads.ts", import.meta.url), "utf8");
  assert.ok(ads.includes("ad_page") && ads.includes("ad_lang"));
  const drill = fs.readFileSync(new URL("../scripts/restore-drill.mjs", import.meta.url), "utf8");
  assert.ok(drill.includes("REFUSED: restore target equals DATABASE_URL"));
  const backup = fs.readFileSync(new URL("../scripts/backup.mjs", import.meta.url), "utf8");
  assert.ok(backup.includes("sha256") && !backup.includes("console.log(url"));
});
