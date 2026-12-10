// api-limits.test.mjs — credit ladder, cap accounting, grandfathering, gzip.
// Run: node --test tests/api-limits.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import zlib from "node:zlib";
import { PLANS, LEGACY_PLANS, creditCostFor, effectiveLimits, isGrandfathered } from "../plans.js";
import { checkCaps, windowSum, pruneWindow, gzipJson } from "../api-limits.js";

test("approved ladder: free 1050 burst / 110 min / 10500 month / 100MB, paid never below free", () => {
  assert.deepEqual(
    [PLANS.free.daily, PLANS.free.perMin, PLANS.free.monthly, PLANS.free.bandwidthMB], [1050, 110, 10500, 100]);
  assert.deepEqual([PLANS.starter.price, PLANS.starter.daily, PLANS.starter.perMin, PLANS.starter.monthly, PLANS.starter.bandwidthMB], [7, 3500, 150, 63000, 500]);
  assert.deepEqual([PLANS.pro.price, PLANS.pro.daily, PLANS.pro.perMin, PLANS.pro.monthly, PLANS.pro.bandwidthMB], [19, 10500, 300, 210000, 2048]);
  assert.deepEqual([PLANS.business.price, PLANS.business.daily, PLANS.business.perMin, PLANS.business.monthly, PLANS.business.bandwidthMB], [49, 105000, 1000, 2100000, 20480]);
  // Local = Pro limits + local data, same price.
  for (const k of ["daily", "perMin", "monthly", "bandwidthMB"]) assert.equal(PLANS.local[k], PLANS.pro[k], k);
  assert.equal(PLANS.local.price, 49);
  for (const p of Object.values(PLANS)) for (const k of ["daily", "perMin", "monthly", "bandwidthMB"])
    assert.ok(p[k] >= PLANS.free[k], `${p.name}.${k} below free`);
});

test("credit cost per endpoint: single=1 rates=2 chart=10 overview=25", () => {
  assert.equal(creditCostFor("/v1/price/GOLD"), 1);
  assert.equal(creditCostFor("/v1/usage"), 1);
  assert.equal(creditCostFor("/v1/rates"), 2);
  assert.equal(creditCostFor("/v1/currencies"), 2);
  assert.equal(creditCostFor("/v1/chart/GOLD"), 10);
  assert.equal(creditCostFor("/v1/overview"), 25);
  assert.equal(creditCostFor("/v1/symbols"), 5);
  assert.equal(creditCostFor("/v1/local/EG"), 10);
  const mcp = (name, args) => creditCostFor("/mcp", { method: "tools/call", params: { name, arguments: args } });
  assert.equal(mcp("get_price"), 1);
  assert.equal(mcp("get_rates"), 2);
  assert.equal(mcp("get_history"), 10);
  assert.equal(mcp("get_prices"), 25);
  assert.equal(mcp("compare_assets", { symbols: ["GOLD", "SILVER", "BTC"] }), 3);
  assert.equal(creditCostFor("/mcp", { method: "tools/list" }), 1);
});

const free = effectiveLimits("free", null);
const ok = (over) => checkCaps({ limits: free, cost: 1, minuteUsed: 0, ipMinuteUsed: 0, used: { day: 0, month: 0, monthBytes: 0 }, ...over });

test("minute cap counts credits, not requests: 4 overviews (100) pass, 5th (125>110) rejected", () => {
  let entries = [];
  const now = 1_000_000;
  for (let i = 0; i < 4; i++) {
    assert.equal(ok({ cost: 25, minuteUsed: windowSum(entries, now) }).ok, true);
    entries.push([now, 25]);
  }
  const v = ok({ cost: 25, minuteUsed: windowSum(entries, now) });
  assert.equal(v.ok, false); assert.equal(v.scope, "minute");
  // window slides: after 61s the same call passes again
  assert.equal(windowSum(pruneWindow(entries, now + 61000), now + 61000), 0);
});

test("daily burst and monthly caps reject without charging (boundary exact)", () => {
  assert.equal(ok({ cost: 25, used: { day: 1025, month: 1025, monthBytes: 0 } }).ok, true); // 1025+25=1050 exactly
  const d = ok({ cost: 25, used: { day: 1026, month: 1026, monthBytes: 0 } });
  assert.equal(d.ok, false); assert.equal(d.scope, "day");
  const m = ok({ cost: 1, used: { day: 0, month: 10500, monthBytes: 0 } });
  assert.equal(m.ok, false); assert.equal(m.scope, "month");
  assert.equal(ok({ cost: 1, used: { day: 0, month: 10499, monthBytes: 0 } }).ok, true);
});

test("per-IP aggregate cap: max(300, 3x plan per-minute)", () => {
  const v = ok({ cost: 25, ipMinuteUsed: 330 }); // free: max(300, 3*110)=330
  assert.equal(v.ok, false); assert.equal(v.scope, "ip-minute");
  assert.equal(ok({ cost: 25, ipMinuteUsed: 305 }).ok, true); // 305+25=330 exactly
  const biz = effectiveLimits("business", "2027-06-01T00:00:00Z");
  assert.equal(checkCaps({ limits: biz, cost: 25, minuteUsed: 0, ipMinuteUsed: 3000, used: { day: 0, month: 0, monthBytes: 0 } }).scope, "ip-minute");
});

test("fair-use bandwidth cap: free 100MB of sent bytes, then 429 scope=bandwidth", () => {
  const cap = 100 * 1024 * 1024;
  assert.equal(ok({ used: { day: 0, month: 0, monthBytes: cap - 1 } }).ok, true);
  const v = ok({ used: { day: 0, month: 0, monthBytes: cap } });
  assert.equal(v.ok, false); assert.equal(v.scope, "bandwidth");
});

test("grandfathering: pre-effective paid keys keep max(old,new) caps, no bandwidth cap; renewal ends it", () => {
  const before = "2026-12-01T00:00:00Z", after = "2026-12-20T00:00:00Z";
  assert.equal(isGrandfathered("pro", before), true);
  assert.equal(isGrandfathered("pro", after), false);
  assert.equal(isGrandfathered("free", before), false); // free only gains
  assert.equal(isGrandfathered("pro", null), false);
  const g = effectiveLimits("starter", before);
  assert.equal(g.grandfathered, true);
  assert.equal(g.daily, Math.max(PLANS.starter.daily, LEGACY_PLANS.starter.daily));
  assert.equal(g.monthly, Math.max(PLANS.starter.monthly, LEGACY_PLANS.starter.monthly));
  assert.equal(g.bandwidthMB, null);
  // every grandfathered dimension is >= both ladders: nobody is downgraded
  for (const plan of ["starter", "pro", "business", "local"]) {
    const e = effectiveLimits(plan, before);
    for (const k of ["daily", "perMin", "monthly"]) {
      assert.ok(e[k] >= PLANS[plan][k] && e[k] >= LEGACY_PLANS[plan][k], `${plan}.${k}`);
    }
  }
  const renewed = effectiveLimits("pro", after);
  assert.equal(renewed.grandfathered, false);
  assert.equal(renewed.bandwidthMB, PLANS.pro.bandwidthMB);
});

function fakeRes() {
  return { headers: {}, body: null,
    set(k, v) { if (typeof k === "object") Object.assign(this.headers, k); else this.headers[k] = v; },
    get(k) { return this.headers[k]; },
    json(b) { this.body = Buffer.from(JSON.stringify(b)); },
    end(b) { this.body = b; } };
}

test("gzip: large JSON + Accept-Encoding gzip -> Content-Encoding gzip, round-trips, bytes reported", () => {
  const req = { headers: { "accept-encoding": "gzip, deflate" }, reported: 0, onApiBytes(n) { this.reported = n; } };
  const res = fakeRes();
  gzipJson(req, res, () => {});
  const payload = { items: Object.fromEntries(Array.from({ length: 164 }, (_, i) => [`SYM${i}`, { price: i * 1.5, spark: [1, 2, 3, 4, 5, 6, 7, 8] }])) };
  res.json(payload);
  assert.equal(res.headers["Content-Encoding"], "gzip");
  assert.equal(res.headers.Vary, "Accept-Encoding");
  assert.equal(Number(res.headers["Content-Length"]), res.body.length);
  assert.equal(req.reported, res.body.length);
  assert.ok(res.body.length < Buffer.byteLength(JSON.stringify(payload)) / 3, "overview-scale body compresses >3x");
  assert.deepEqual(JSON.parse(zlib.gunzipSync(res.body).toString()), payload);
});

test("gzip: no Accept-Encoding or small body -> identity, still counted", () => {
  const req = { headers: {}, reported: 0, onApiBytes(n) { this.reported = n; } };
  const res = fakeRes();
  gzipJson(req, res, () => {});
  res.json({ ok: true, pad: "x".repeat(5000) });
  assert.equal(res.headers["Content-Encoding"], undefined);
  assert.equal(req.reported, res.body.length);
  const req2 = { headers: { "accept-encoding": "gzip" }, reported: 0, onApiBytes(n) { this.reported = n; } };
  const res2 = fakeRes();
  gzipJson(req2, res2, () => {});
  res2.json({ ok: true });
  assert.equal(res2.headers["Content-Encoding"], undefined);
  assert.equal(req2.reported, res2.body.length);
});
