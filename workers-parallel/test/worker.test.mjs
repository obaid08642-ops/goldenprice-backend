import { test } from "node:test";
import assert from "node:assert/strict";
import { handle, matchRoute, validateSymbol, cacheKeyUrl } from "../src/worker.js";
import { SYMBOLS } from "../src/catalog-symbols.js";
import { diffJson, compareRoute } from "../src/compare.js";
import { updateLoad, publicApiScenario } from "../tools/load-model.mjs";

const env = { ORIGIN_URL: "https://origin.invalid" };
function fakeCache() {
  const store = new Map();
  return {
    store,
    async match(req) { const r = store.get(req.url); return r ? r.clone() : undefined; },
    async put(req, res) { store.set(req.url, res.clone()); },
  };
}
function originFetch(payloads, calls = []) {
  return async (url) => {
    calls.push(String(url));
    const path = new URL(url).pathname;
    const body = payloads[path];
    if (body === undefined) return new Response(JSON.stringify({ error: "nf" }), { status: 404, headers: { "content-type": "application/json" } });
    return new Response(JSON.stringify(body), {
      status: 200,
      headers: { "content-type": "application/json", etag: '"x1"', "cache-control": "public, max-age=0, s-maxage=10, stale-while-revalidate=30" },
    });
  };
}

test("catalog is exactly 157 unique symbols", () => {
  assert.equal(SYMBOLS.size, 157);
  for (const s of ["GOLD", "BTC", "ETH", "BRENT", "EURUSD"]) assert.ok(SYMBOLS.has(s), s);
});

test("overview passes through byte-identical, then HITs cache (1 origin call)", async () => {
  const calls = [];
  const cache = fakeCache();
  const payload = { ts: 1, assets: [{ sym: "GOLD", price: 4500 }, { sym: "BTC", price: 90000 }] };
  const deps = { fetch: originFetch({ "/api/overview": payload }, calls), cache };
  const r1 = await handle(new Request("https://api.radarprice.org/api/overview?utm_source=x"), env, deps);
  assert.equal(r1.status, 200);
  assert.equal(r1.headers.get("x-parallel-cache"), "MISS");
  assert.deepEqual(await r1.json(), payload);
  const r2 = await handle(new Request("https://api.radarprice.org/api/overview?utm_source=y"), env, deps);
  assert.equal(r2.headers.get("x-parallel-cache"), "HIT");
  assert.deepEqual(await r2.json(), payload);
  assert.equal(calls.length, 1);
});

test("no asset mixup: BTC and ETH history are separate cache entries", async () => {
  const calls = [];
  const cache = fakeCache();
  const deps = {
    fetch: originFetch({ "/api/history/BTC": { symbol: "BTC", data: [1] }, "/api/history/ETH": { symbol: "ETH", data: [2] } }, calls),
    cache,
  };
  const btc = await (await handle(new Request("https://x/api/history/BTC"), env, deps)).json();
  const eth = await (await handle(new Request("https://x/api/history/ETH"), env, deps)).json();
  assert.equal(btc.symbol, "BTC");
  assert.equal(eth.symbol, "ETH");
  assert.equal(cache.store.size, 2);
});

test("unknown symbol 404s without touching origin; lowercase known symbol ok", async () => {
  const calls = [];
  const deps = { fetch: originFetch({ "/api/history/btc": { symbol: "BTC" } }, calls), cache: fakeCache() };
  const bad = await handle(new Request("https://x/api/history/NOSUCH"), env, deps);
  assert.equal(bad.status, 404);
  assert.equal(calls.length, 0);
  const ok = await handle(new Request("https://x/api/history/btc"), env, deps);
  assert.equal(ok.headers.get("x-parallel-symbol"), "BTC");
});

test("credentialed request never reads/writes shared cache", async () => {
  const calls = [];
  const cache = fakeCache();
  const deps = { fetch: originFetch({ "/api/overview": { ok: 1 } }, calls), cache };
  await handle(new Request("https://x/api/overview"), env, deps);
  const r = await handle(new Request("https://x/api/overview", { headers: { "x-api-key": "gp_test" } }), env, deps);
  assert.equal(r.headers.get("x-parallel-cache"), "MISS");
  assert.equal(r.headers.get("cache-control"), "no-store");
  assert.equal(calls.length, 2);
});

test("stateful/auth routes fail closed 501; POST 405; unknown 404", async () => {
  const deps = { fetch: originFetch({}), cache: fakeCache() };
  for (const p of ["/api/admin/status", "/api/billing/checkout", "/api/keys", "/mcp", "/api/push/subscribe", "/api/telegram/webhook"]) {
    assert.equal((await handle(new Request("https://x" + p, { method: "POST" }), env, deps)).status, 501, p);
  }
  assert.equal((await handle(new Request("https://x/api/overview", { method: "POST" }), env, deps)).status, 405);
  assert.equal((await handle(new Request("https://x/nope"), env, deps)).status, 404);
});

test("origin down serves stale with declared header, else 502", async () => {
  const cache = fakeCache();
  const okDeps = { fetch: originFetch({ "/api/rates": { USD: 1 } }), cache };
  await handle(new Request("https://x/api/rates"), env, okDeps);
  // Simulate TTL expiry: first match (fresh check) misses, stale lookup hits.
  let first = true;
  const expired = { match: async (req) => { if (first) { first = false; return undefined; } return cache.match(req); }, put: cache.put };
  const down = { fetch: async () => { throw new Error("down"); }, cache: expired };
  const stale = await handle(new Request("https://x/api/rates"), env, down);
  assert.equal(stale.headers.get("x-parallel-cache"), "STALE-IF-ERROR");
  assert.deepEqual(await stale.json(), { USD: 1 });
  const cold = await handle(new Request("https://x/api/fx"), env, { fetch: down.fetch, cache: fakeCache() });
  assert.equal(cold.status, 502);
});

test("cache key strips tracking params, keeps allowlisted sorted", () => {
  const { route } = matchRoute("/api/overview");
  const k = cacheKeyUrl(new URL("https://x/api/overview?utm=1&lite=1&since=5"), route, "");
  assert.equal(k, "https://x/api/overview?lite=1&since=5");
  assert.equal(validateSymbol(matchRoute("/api/metals/gold").route, "gold"), "GOLD");
  assert.equal(validateSymbol(matchRoute("/api/metals/unobtanium").route, "unobtanium"), null);
});

test("compare: price diff fails, ts diff is volatile-only", async () => {
  const d = diffJson({ ts: 1, price: 10 }, { ts: 2, price: 11 });
  assert.equal(d.diffs.length, 1);
  assert.equal(d.diffs[0].path, "price");
  assert.equal(d.volatile.length, 1);
  const fetchFn = async (url) => new Response(JSON.stringify(
    String(url).includes("origin") ? { ts: 1, price: 10 } : { ts: 9, price: 10 }), { status: 200 });
  const r = await compareRoute("/api/gold", { originBase: "https://origin.invalid", parallelBase: "https://par.invalid", fetchFn });
  assert.equal(r.ok, true);
  assert.equal(r.volatileDiffs, 1);
});

test("load model arithmetic", () => {
  const u = updateLoad();
  assert.equal(u.perAssetPerMinuteOps, 6_782_400);
  assert.equal(u.batchedPerMinuteOps, 43_200);
  assert.equal(u.liveDbTouchesPerMonth, 71_280);
  assert.ok(u.kvWritesIfSnapshotPerMinute / 30 > 1000, "KV free writes exceeded by 1/min snapshot");
  const s = publicApiScenario(1_000_000);
  assert.equal(s.reqMonth, 30_000_000);
  assert.equal(s.workersFreeOk, false);
  assert.ok(s.workersPaidUSD > 5 && s.workersPaidUSD < 20, String(s.workersPaidUSD));
  assert.equal(publicApiScenario(100_000).workersFreeOk, true);
});
