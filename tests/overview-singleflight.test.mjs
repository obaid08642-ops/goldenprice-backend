// Overview stampede: getOverviewBody's 10 s cache in server.js was
// check-then-build with no singleflight — the build first awaits
// overviewStats(), so at cache expiry every concurrent caller ran its
// own full rebuild (one stats round-trip + the 157-asset walk + items
// hash). server.js starts listening on import, so the wrapper lives in
// single-flight.js (the brief.js/monthly.js pattern) where this test can
// import the exact code server.js runs; the wiring and the untouched
// cache/`updated`/hash lines are pinned textually below.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { singleFlight } from "../single-flight.js";

test("20 concurrent callers share one in-flight build and its body object", async () => {
  let builds = 0, release;
  const gate = new Promise((res) => { release = res; });
  const getBody = singleFlight(async () => {
    builds++;
    await gate; // stands in for the awaited overviewStats() round-trip
    return { updated: 1, items: { GOLD: { price: 1 } } };
  });
  const pending = Array.from({ length: 20 }, () => getBody());
  assert.equal(builds, 1, "later callers must not start another build while one is in flight");
  for (const p of pending) assert.equal(p, pending[0], "concurrent callers share the same promise");
  release();
  const bodies = await Promise.all(pending);
  for (const b of bodies) assert.equal(b, bodies[0], "concurrent callers share the same body object");
  assert.equal(builds, 1);
});

test("a failed build is shared once, then the slot clears so a retry rebuilds", async () => {
  let builds = 0;
  const getBody = singleFlight(async () => {
    builds++;
    if (builds === 1) throw new Error("overview build down");
    return { updated: 2, items: {} };
  });
  const settled = await Promise.allSettled([getBody(), getBody(), getBody()]);
  assert.equal(builds, 1, "the failure is one build, not one per caller");
  for (const s of settled) { assert.equal(s.status, "rejected"); assert.match(s.reason.message, /overview build down/); }
  const retry = await getBody();
  assert.equal(retry.updated, 2);
  assert.equal(builds, 2, "call after a settled failure starts a fresh build");
});

test("sequential calls are not cached beyond the in-flight build", async () => {
  // Freshness stays with server.js's 10 s overviewCache check inside
  // buildOverviewBody; the wrapper itself must never serve a stale body.
  let builds = 0;
  const getBody = singleFlight(async () => ({ updated: ++builds, items: {} }));
  const a = await getBody();
  const b = await getBody();
  assert.equal(builds, 2);
  assert.notEqual(a, b);
});

test("server.js wires getOverviewBody through singleFlight, cache semantics untouched", () => {
  const src = fs.readFileSync(new URL("../server.js", import.meta.url), "utf8");
  assert.match(src, /import \{ singleFlight \} from "\.\/single-flight\.js";/);
  assert.match(src, /const getOverviewBody = singleFlight\(buildOverviewBody\);/);
  assert.ok(!src.includes("async function getOverviewBody"), "the unshared builder must not remain callable directly");
  assert.equal((src.match(/async function buildOverviewBody\(\) \{/g) || []).length, 1);
  // The 10 s cache, hash and `updated`-only-on-change lines are verbatim:
  // singleflight changes who builds, never what a build returns.
  assert.ok(src.includes("if (overviewCache.body && Date.now() - overviewCache.t < 10000) return overviewCache.body;"));
  assert.ok(src.includes('const hash = crypto.createHash("sha1").update(JSON.stringify(items)).digest("hex");'));
  assert.ok(src.includes("const body = { updated: changed || !overviewCache.body ? Date.now() : overviewCache.body.updated, items };"));
  assert.ok(src.includes("overviewCache = { t: Date.now(), body, hash };"));
});
