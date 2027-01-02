// planof-hardening.test.mjs — audit 2026-12-24:
// plans.js already had the own-property ownPlan() guard internally, but
// trust-boundary callers still indexed PLANS[...] directly, so a plan
// named "constructor"/"toString"/"__proto__" resolved through
// Object.prototype and passed truthiness checks as if it were a real
// plan (admin approve, checkout, both payment webhooks, gateway key
// sync). planOf is now exported and used at those sites. Also pins the
// /v1/plans Cache-Control (public, keyless, deploy-only changes).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PLANS, planOf } from "../plans.js";

const src = (rel) => readFileSync(new URL(rel, import.meta.url), "utf8");

test("planOf returns real plans and undefined for prototype names", () => {
  assert.equal(planOf("free"), PLANS.free);
  assert.equal(planOf("pro"), PLANS.pro);
  assert.equal(planOf("constructor"), undefined);
  assert.equal(planOf("toString"), undefined);
  assert.equal(planOf("__proto__"), undefined);
  assert.equal(planOf("hasOwnProperty"), undefined);
  assert.equal(planOf(""), undefined);
  assert.equal(planOf(undefined), undefined);
  assert.equal(planOf(null), undefined);
  assert.equal(planOf(42), undefined);
  assert.equal(planOf({}), undefined);
  // The defect this pins: direct indexing does NOT return undefined.
  assert.notEqual(PLANS["constructor"], undefined);
  assert.notEqual(PLANS["toString"], undefined);
});

test("clients.js trust boundaries use planOf, not PLANS[...]", () => {
  const clients = src("../clients.js");
  assert.match(clients, /import \{ PLANS, planOf, KINDS,/);
  // admin approve: prototype plan falls back to free
  assert.match(clients, /plan = planOf\(req\.body\?\.plan\) \? req\.body\.plan : "free"/);
  // checkout: prototype plan is invalid input
  assert.match(clients, /!planOf\(plan\) \|\| plan === "free"/);
  // both payment webhooks: prototype plan never activates (the shared
  // processPayment gate + the NOWPayments IPN entry check)
  assert.match(clients, /if \(!planOf\(plan\) \|\| plan === "free" \|\| !Number\(id\) \|\| !eventRef\) return "ignored";/);
  assert.match(clients, /if \(!planOf\(plan\) \|\| !Number\(id\) \|\| !ref\) return res\.json\(\{ ok: true \}\);/);
  assert.ok(!/PLANS\[req\.body/.test(clients), "no direct indexing of request plan");
  assert.ok(!/!PLANS\[plan\]/.test(clients), "no truthiness guard on direct indexing");
});

test("gateway-sync uses planOf via the root plans.js path", () => {
  const gw = src("../gateway/backend/gateway-sync.js");
  assert.match(gw, /import \{ planOf, effectiveLimits, normalizeScopes, CREDIT_COSTS, PLAN_CREDIT_EFFECTIVE_AT \} from "\.\.\/\.\.\/plans\.js";/);
  assert.match(gw, /const p = effectiveLimits\(r\.plan, r\.approved_at,/);
  assert.ok(!/PLANS\[r\.plan\]/.test(gw));
});

test("/v1/plans is publicly cacheable for an hour + SWR a day", () => {
  const clients = src("../clients.js");
  const at = clients.indexOf('app.get("/v1/plans"');
  assert.ok(at >= 0, "/v1/plans handler found");
  const handler = clients.slice(at, at + 400);
  assert.match(handler,
    /res\.set\("Cache-Control", "public, max-age=3600, stale-while-revalidate=86400"\);/);
});
