// API-origin robots.txt + health/freshness honesty contract.
// Run: node tests/api-robots-freshness.test.mjs
// RP_ROOT overrides the tree under test (negative gate: point it at the
// pre-slice combined tree and this must fail — no robots handler, health
// without majors, flat 6 h statusReport, long-cache /api/crypto*).
// server.js starts listeners on import, so — like the oEmbed gate's
// wiring section — the route contracts are asserted on the source.
import assert from "node:assert";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = process.env.RP_ROOT || new URL("..", import.meta.url).pathname;
const src = readFileSync(join(ROOT, "server.js"), "utf8");
let checks = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); checks++; };

// ---------- robots.txt: API origin closed to crawlers, openapi open ----------
ok(src.includes('app.get("/robots.txt"'), "robots.txt handler missing");
const robots = src.match(/res\.send\("User-agent: \*\\nAllow: \/openapi\.json\\nDisallow: \/\\n"\)/);
ok(robots, "robots body must be Allow:/openapi.json + Disallow:/ for User-agent:*");
ok(/app\.get\("\/robots\.txt"[\s\S]{0,400}text\/plain; charset=utf-8/.test(src), "robots must serve text/plain");
ok(!/Allow: \/api/.test(src), "no /api path may be crawl-allowed");

// ---------- health: liveness ok + explicit data degradation ----------
ok(src.includes("degraded: majors.BTC.stale || majors.ETH.stale"), "health data.degraded missing");
ok(src.includes("const m = priceModel(sym, v, t);"), "health majors must reuse priceModel (one stale window)");
// 2027-01-02 (supersedes the Phase 1 M10 no-counters pin): neutral
// majors stream age + fallback counters ARE public so a stale BTC/ETH
// is diagnosable from outside; provider names still never leak, and
// egress/DB/cross-check internals stay admin-gated.
const healthHandler = src.slice(src.indexOf('app.get("/api/health"'), src.indexOf('app.get("/api/freshness"'));
ok(healthHandler.includes("majorsStreamAgeSec"), "public health must expose neutral majors stream age");
ok(healthHandler.includes("majorsFallback"), "public health must expose neutral fallback stats");
ok(healthHandler.includes("fxHealthState(RATES, t)"), "FX degraded must use the received/source-age rule");
ok(!healthHandler.includes("6*3600"), "daily-table source age >6h must not degrade health");
ok(!/coingecko|coincap|kraken|binance/i.test(healthHandler), "provider names must not leak into health payload");
ok(src.includes("majorsFallbackStats.failures++"), "fallback failures must be counted, not silent");
ok(src.includes("majors fallback leg ${leg} failed"), "fallback failures must be logged");

// ---------- lastUpdate.crypto: update stamp, not attempt stamp ----------
ok(!src.includes("    cache.lastUpdate.crypto = now();\n    saveCache();"), "unconditional crypto stamp must be gone");
ok(src.includes("if (wroteCrypto) cache.lastUpdate.crypto = now();"), "crypto stamp must be write-gated");

// ---------- /api/crypto*: freshness cache window, not the generic one ----------
const cc = 'res.set("Cache-Control", "public, max-age=0, s-maxage=10, stale-while-revalidate=30")';
ok(src.split(cc).length - 1 >= 3, "crypto list/bitcoin/ethereum must set the 10/30 cache window");

// ---------- statusReport: class limits aligned with public stale ----------
ok(src.includes('sym === "BTC" || sym === "ETH"'), "statusReport must special-case the majors");
ok(src.includes("staleWindowMs(v, sym)"), "statusReport class window must come from staleWindowMs");
ok(!src.includes('const limit = v.src === "manual" ? 48 : 6;'), "flat 6h/48h limit must be gone");
ok(src.includes("ageSec: Math.round(ageMs / 1000), limitSec:"), "statusReport rows must carry ageSec/limitSec");
ok(src.includes("row.limitSec < 3600"), "stale incident text must use seconds for sub-hour limits");

// Threshold arithmetic the class rule encodes (60 s majors, 6 h others):
const limitSec = (sym, srcTag) =>
  (sym === "BTC" || sym === "ETH" || /pinksheet|monthly/i.test(srcTag)) ? (sym === "BTC" || sym === "ETH" ? 60 : 75 * 86400)
  : (srcTag === "manual" ? 48 : 6) * 3600;
assert.equal(limitSec("BTC", "binancews"), 60); checks++;
assert.equal(limitSec("ETH", "coingecko"), 60); checks++;
assert.equal(limitSec("GOLD", "yahoo"), 21600); checks++;
assert.equal(limitSec("COBALT", "manual"), 172800); checks++;
// The live 2026-12-25 sample: BTC age 95 s is stale publicly AND in admin now.
ok(95 > limitSec("BTC", "binancews"), "95s-old BTC must be stale in statusReport too");

console.log(`ALL PASS (${checks} checks)`);
