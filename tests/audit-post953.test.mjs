// Post-953 deep audit batch (2027-01-02). Remaining defects found by
// inspection, owner-only items excluded (AdSense ids 0/29, device
// proof 0/2, network codes/ads.txt, FCM/APNs owner config):
// 1 routeDeepLink threw URIError on malformed percent-encoding
//   (radarprice://gold/%E0%A4%A): deep-link / push-tap handler crashed.
// 2 App update check fetch was unbounded; a hung connection also
//   blocked the visit counter + in-app-review block in the same async.
//   Update bar interpolated the remote store URL into innerHTML.
// 3 Ad telemetry ran CREATE TABLE IF NOT EXISTS on EVERY beacon POST
//   plus one INSERT per aggregate row (<=50 sequential queries/batch):
//   DB round-trips + Neon wakes per batch. Now DDL once per process
//   (retry on failure) and one unnest upsert per batch.
// 4 Admin client approve/issue `days` unbounded/fractional: ::int
//   overflow 500, Invalid Date, or 0.5 truncating to 0 = instant expiry.
// 5 Notification favorites rendered dictionary labels + symbols into
//   innerHTML/aria-label with an incomplete strip (' and ` survived,
//   a quote in a translation broke the attribute).
// 6 /cdn-cgi/trace shared promise (consent + AssetPage creators) had
//   no abort: a hung trace stayed pending all session, region never
//   session-cached, every page re-waited 2.5s with ads held.
// 7 express.urlencoded kept body-parser defaults (100kb/1000 params).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { routeDeepLink, pushRoute } from "../web/src/lib/app-feel-core.js";
import { planDays } from "../clients.js";
import { mountAdTelemetry } from "../ad-telemetry.js";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

test("deep link: malformed percent-encoding is null, never a throw", () => {
  assert.equal(routeDeepLink("radarprice://gold/%E0%A4%A"), null);
  assert.equal(routeDeepLink("radarprice://%zz"), null);
  assert.equal(routeDeepLink("radarprice://gold/eg", "ar", "sa"), "https://radarprice.org/ar/eg/gold/");
  // push payload with a malformed url still falls back to sym routing
  assert.equal(pushRoute({ url: "radarprice://%zz", sym: "gold" }), "https://radarprice.org/en/us/gold/");
});

test("admin plan days: whole, clamped 1..3650, else no expiry", () => {
  assert.equal(planDays(30), 30);
  assert.equal(planDays(0.5), null, "fractional must not truncate to instant expiry");
  assert.equal(planDays(1e12), 3650, "no ::int overflow / Invalid Date");
  assert.equal(planDays(3650.9), 3650);
  assert.equal(planDays(-3), null);
  assert.equal(planDays("x"), null);
  assert.equal(planDays(undefined), null);
  const clients = read("clients.js");
  assert.equal((clients.match(/const days = planDays\(req\.body\?\.days\);/g) || []).length, 2, "approve + issue both clamped");
});

test("ad telemetry: DDL once per process, one upsert per batch", async () => {
  const queries = [];
  const sql = (strings, ...vals) => { queries.push({ text: strings.join("?"), vals }); return Promise.resolve([]); };
  const handlers = {};
  const app = { post: (p, fn) => { handlers[`POST ${p}`] = fn; }, get: (p, fn) => { handlers[`GET ${p}`] = fn; } };
  mountAdTelemetry({ app, sql, okAdmin: () => false, limited: () => false, clientIp: () => "x" });
  const post = handlers["POST /api/ad-telemetry"];
  const run = async (events) => {
    let body;
    const res = { set() {}, json(b) { body = b; return this; }, status() { return this; } };
    await post({ body: { events } }, res);
    return body;
  };
  const ev = (slot) => ({ ev: "filled", slot, net: "adsterra", page: "gold", lang: "ar" });
  assert.deepEqual(await run([ev("a"), ev("b"), ev("c")]), { ok: true, stored: 3 });
  assert.deepEqual(await run([ev("a")]), { ok: true, stored: 1 });
  const ddl = queries.filter((q) => q.text.includes("CREATE TABLE"));
  const inserts = queries.filter((q) => q.text.includes("INSERT INTO ad_telemetry_daily"));
  assert.equal(ddl.length, 1, "DDL once across batches, not per POST");
  assert.equal(inserts.length, 2, "one upsert per batch, not per row");
  assert.match(inserts[0].text, /unnest\(/);
  assert.deepEqual(inserts[0].vals[0], ["filled", "filled", "filled"], "row columns travel as arrays");
});

test("app-feel: bounded update fetch, DOM-built update bar", () => {
  const src = read("web/src/scripts/app-feel.ts");
  assert.match(src, /setTimeout\(\(\) => ctl\.abort\(\), 5000\)/);
  assert.match(src, /fetch\("\/app-version\.json", \{ cache: "no-store", signal: ctl\.signal \}\)/);
  assert.ok(!src.includes('bar.innerHTML'), "store URL never interpolated into innerHTML");
  assert.match(src, /link\.href = storeUrl/);
  assert.match(src, /x\.type = "button"/);
});

test("notifications favorites: full escaping incl. dictionary labels", () => {
  const src = read("web/src/scripts/notifications.ts");
  assert.match(src, /const esc = \(s: string\) => s\.replace\(\/\[&<>"'\]\/g/);
  assert.match(src, /esc\(txt\("wlRemove", "Remove"\)\)/);
  assert.match(src, /esc\(txt\("wlEmpty", ""\)\)/);
  assert.ok(!src.includes('replace(/[<>&"]/g, "")'), "incomplete strip gone");
});

test("geo trace: both creators abort at 2.5s and clear the shared slot", () => {
  for (const p of ["web/src/lib/consent.ts", "web/src/components/AssetPage.astro"]) {
    const src = read(p);
    assert.match(src, /AbortController/, p);
    assert.match(src, /2500/, p);
    assert.match(src, /__rpGeoTrace\s*=\s*null/, `${p} clears dead shared promise`);
  }
  const sw = read("web/public/sw.js");
  assert.match(sw, /const V = "pr-v17", NAV = "pr-nav-v17"/, "cached NAV (old inline consent) purged");
});

test("urlencoded body parser explicitly bounded", () => {
  assert.match(read("server.js"), /express\.urlencoded\(\{ extended: true, limit: "64kb", parameterLimit: 100 \}\)/);
});
