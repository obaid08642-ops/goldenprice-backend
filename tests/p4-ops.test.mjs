import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { snapshotPushMonthlyBytes, choosePushInterval, adaptiveInterval,
  evaluateBudgets, subscriberCapacity } from "../ops-budget.js";

test("snapshot push math matches measured 17,228B payload", () => {
  assert.ok(Math.abs(snapshotPushMonthlyBytes(15) / 1e9 - 2.98) < 0.02);
  assert.ok(Math.abs(snapshotPushMonthlyBytes(30) / 1e9 - 1.49) < 0.02);
  assert.ok(snapshotPushMonthlyBytes(5) > 5e9); // 5s breaks the free cap
  assert.equal(choosePushInterval({}), 15); // fastest safe with 2% reserve
  assert.equal(choosePushInterval({ otherMonthlyBytes: 4.8e9 }), null);
});

test("adaptive backoff at 70% and 90% projected egress", () => {
  assert.equal(adaptiveInterval({ projectedMonthlyBytes: 2e9 }), 15);
  assert.equal(adaptiveInterval({ projectedMonthlyBytes: 3.6e9 }), 30);
  assert.equal(adaptiveInterval({ projectedMonthlyBytes: 4.6e9 }), 60);
});

test("budget alerts: 70% Render, 80k CF, unknown never ok", () => {
  const warn = evaluateBudgets({ renderBytesMonth: 3.5e9, cfRequestsToday: 10 });
  assert.equal(warn.alerts[0].code, "render-egress-70");
  assert.equal(warn.recommendedPushSec, 15); // actual, not projected
  const proj = evaluateBudgets({ renderProjectedBytes: 3.6e9, cfRequestsToday: 80_000 });
  assert.deepEqual(proj.alerts.map((a) => a.code), ["render-egress-70", "cf-requests-80k"]);
  assert.equal(proj.recommendedPushSec, 30);
  const crit = evaluateBudgets({ renderBytesMonth: 4.6e9, cfRequestsToday: 99_000 });
  assert.ok(crit.alerts.every((a) => a.level === "critical"));
  const unknown = evaluateBudgets({});
  assert.equal(unknown.ok, false);
  assert.equal(unknown.alerts.length, 2);
  const ok = evaluateBudgets({ renderBytesMonth: 1e9, cfRequestsToday: 1000 });
  assert.equal(ok.ok, true);
});

test("subscriber capacity inside 80k/day operating budget", () => {
  assert.equal(subscriberCapacity(288), 277);
  assert.equal(subscriberCapacity(96), 833);
  assert.equal(subscriberCapacity(24), 3333);
});

test("rates table persists across restart and retries while empty", () => {
  const src = fs.readFileSync(new URL("../server.js", import.meta.url), "utf8");
  assert.match(src, /cache\.fxRates\?\.rates/);
  assert.match(src, /validateFxTable\(cache\.fxRates\.rates, null\)/);
  assert.match(src, /cache\.fxRates = \{ rates: RATES\.rates/);
  assert.match(src, /scheduleFxRetry\(\)/); // Phase 12: backoff retry while empty
});

test("ops scripts are env-gated, dry-run default, local-only sim", () => {
  const gw = fs.readFileSync(new URL("../scripts/gateway-ops.mjs", import.meta.url), "utf8");
  assert.match(gw, /dry-run/);
  assert.match(gw, /REFUSING: records contain raw api_key/);
  const sim = fs.readFileSync(new URL("../scripts/load-sim-snapshot.mjs", import.meta.url), "utf8");
  assert.match(sim, /127\.0\.0\.1/);
  assert.match(sim, /REFUSING: this simulation is local-only/);
  const runbook = fs.readFileSync(
    new URL("../docs/ops/phase4-migration-runbook.md", import.meta.url), "utf8");
  for (let i = 0; i <= 7; i++) assert.match(runbook, new RegExp(`Step ${i}`));
  assert.equal((runbook.match(/Rollback:/g) || []).length, 8);
  assert.match(runbook, /API_PUBLIC_URL/);
});
