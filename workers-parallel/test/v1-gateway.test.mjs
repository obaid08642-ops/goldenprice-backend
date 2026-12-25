import { test } from "node:test";
import assert from "node:assert/strict";
import { handle } from "../src/worker.js";
import { handleV1, keyIdFor, createLimiter, timingSafeEqual, stripProviderKeys } from "../src/v1-gateway.js";
import { diffJson } from "../src/compare.js";

// Keys are constructed at runtime — no plaintext key literal in the repo.
const KEY_A = "gp_" + "a".repeat(36);
const KEY_B = "gp_" + "b".repeat(36);
const KEY_WRONG = "gp_" + "c".repeat(36);
const PEPPER = "test-pepper-not-a-key";

const REC_A = { status: "approved", plan: "pro", planName: "Pro", scopes: ["all"],
  limits: { perMin: 300, daily: 50000 }, freshnessSec: 30, expiresAt: null };
const REC_B = { status: "approved", plan: "free", planName: "Free", scopes: ["sym:GOLD"],
  limits: { perMin: 10, daily: 200 }, freshnessSec: 300, expiresAt: null };

async function makeEnv(extra = {}, recA = REC_A, recB = REC_B) {
  const hashes = {};
  hashes[await keyIdFor(PEPPER, KEY_A)] = recA;
  if (recB) hashes[await keyIdFor(PEPPER, KEY_B)] = recB;
  return { ORIGIN_URL: "https://origin.invalid", V1_KEY_PEPPER: PEPPER,
    V1_KEY_HASHES: JSON.stringify(hashes), ...extra };
}
function fakeCache() {
  const store = new Map();
  return { store,
    async match(req) { const r = store.get(req.url); return r ? r.clone() : undefined; },
    async put(req, res) { store.set(req.url, res.clone()); } };
}
// Mock origin returning the CURRENT /v1 shapes (clients.js + gateway snapshot).
const SHAPES = {
  "/v1/overview": { updated: 111, plan: "pro", items: { GOLD: { price: 4500, change24h: 1.2 }, BTC: { price: 90000, change24h: -0.5 } } },
  "/v1/price/BTC": { symbol: "BTC", kind: "crypto", updated: 111, price: 90000, change24h: -0.5 },
  "/v1/price/GOLD": { symbol: "GOLD", kind: "precious", updated: 111, price: 4500, change24h: 1.2 },
  "/v1/rates": { updated: 111, base: "USD", rates: { EUR: 0.92, SAR: 3.75 } },
  "/v1/currencies": { updated: 111, currencies: [{ code: "USD" }, { code: "SAR" }] },
  "/v1/symbols": { symbols: [{ symbol: "GOLD", name: "Gold", kind: "precious", inScope: true }] },
  "/v1/chart/BTC": { symbol: "BTC", kind: "crypto", data: [{ date: "2026-12-24", value: 89000, open: 88000, high: 91000, low: 87000 }] },
  "/v1/local": { updated: 111, countries: [{ cc: "EG" }, { cc: "SA" }] },
  "/v1/local/EG": { cc: "EG", updated: 111, items: { GOLD: { price: 210000 } } },
  "/v1/local/EG/history": { cc: "EG", data: [{ date: "2026-12-24", value: 1 }] },
  "/v1/plans": { plans: { free: { name: "Free" } }, categories: ["precious"], providers: { card: true, crypto: false } },
};
function originFetch(calls = [], overrides = {}) {
  return async (url, opts = {}) => {
    calls.push({ url: String(url), headers: opts.headers || {} });
    const path = new URL(url).pathname;
    if (overrides[path]) return overrides[path]();
    const body = SHAPES[path];
    if (body === undefined) return new Response(JSON.stringify({ error: "not found" }),
      { status: 404, headers: { "content-type": "application/json" } });
    return new Response(JSON.stringify(body), { status: 200,
      headers: { "content-type": "application/json", etag: '"v1x"',
        "cache-control": "private, max-age=30" } });
  };
}
const req = (path, key, opts = {}) => new Request("https://api.radarprice.org" + path,
  { ...opts, headers: { ...(key ? { "x-api-key": key } : {}), ...(opts.headers || {}) } });
const deps = (calls = [], extra = {}) =>
  ({ fetch: originFetch(calls), cache: fakeCache(), limiter: createLimiter(), ...extra });

test("correct key: every read route field-identical to current shape", async () => {
  const env = await makeEnv();
  for (const path of Object.keys(SHAPES).filter((p) => p !== "/v1/plans")) {
    const calls = [];
    const r = await handleV1(req(path, KEY_A), env, deps(calls));
    assert.equal(r.status, 200, path);
    const body = await r.json();
    const d = diffJson(SHAPES[path], body);
    assert.deepEqual(d.diffs, [], `${path}: ${JSON.stringify(d.diffs)}`);
    assert.equal(r.headers.get("x-plan"), "Pro", path);
    assert.equal(r.headers.get("x-ratelimit-limit-day"), "50000", path);
    assert.equal(r.headers.get("x-ratelimit-remaining-day"), "49999", path);
  }
});

test("missing / malformed / wrong / inactive / expired key: exact current 401 shape", async () => {
  const env = await makeEnv();
  const cases = [
    [req("/v1/rates", null), "missing or invalid x-api-key"],
    [req("/v1/rates", "not-a-key"), "missing or invalid x-api-key"],
    [req("/v1/rates?key=" + KEY_A, null), "missing or invalid x-api-key"], // query key not accepted
    [req("/v1/rates", KEY_WRONG), "key not active (pending, expired or disabled)"],
  ];
  for (const [request, msg] of cases) {
    const calls = [];
    const r = await handleV1(request, env, deps(calls));
    assert.equal(r.status, 401);
    assert.deepEqual(await r.json(), { error: msg }); // single-field unified shape
    assert.equal(calls.length, 0, "origin never touched on auth failure");
  }
  const pending = await makeEnv({}, { ...REC_A, status: "pending" });
  assert.equal((await handleV1(req("/v1/rates", KEY_A), pending, deps())).status, 401);
  const expired = await makeEnv({}, { ...REC_A, expiresAt: "2020-01-01T00:00:00Z" });
  assert.equal((await handleV1(req("/v1/rates", KEY_A), expired, deps())).status, 401);
});

test("unconfigured gateway fails closed 503 (no pepper / no directory)", async () => {
  const noPepper = { ORIGIN_URL: "https://origin.invalid" };
  const r1 = await handleV1(req("/v1/rates", KEY_A), noPepper, deps());
  assert.equal(r1.status, 503);
  assert.deepEqual(await r1.json(), { error: "gateway not configured" });
  const noDir = { ORIGIN_URL: "https://origin.invalid", V1_KEY_PEPPER: PEPPER };
  assert.equal((await handleV1(req("/v1/rates", KEY_A), noDir, deps())).status, 503);
});

test("hash verification: directory holds hashes only, timing-safe compare", async () => {
  const id = await keyIdFor(PEPPER, KEY_A);
  assert.match(id, /^[0-9a-f]{64}$/);
  assert.notEqual(id, KEY_A);
  assert.equal(await keyIdFor(PEPPER, KEY_A), id);
  assert.notEqual(await keyIdFor("other-pepper", KEY_A), id);
  assert.ok(timingSafeEqual(id, id));
  assert.ok(!timingSafeEqual(id, await keyIdFor(PEPPER, KEY_B)));
  assert.ok(!timingSafeEqual(id, "short"));
  const env = await makeEnv();
  assert.ok(!env.V1_KEY_HASHES.includes(KEY_A), "no plaintext key in directory");
});

test("per-minute limit: 429 exact message + Retry-After, other key unaffected", async () => {
  const env = await makeEnv({}, { ...REC_A, limits: { perMin: 2, daily: 50000 } });
  const d = deps();
  assert.equal((await handleV1(req("/v1/rates", KEY_A), env, d)).status, 200);
  assert.equal((await handleV1(req("/v1/rates", KEY_A), env, d)).status, 200);
  const r = await handleV1(req("/v1/rates", KEY_A), env, d);
  assert.equal(r.status, 429);
  assert.deepEqual(await r.json(), { error: "rate limit: 2 requests per minute on the Pro plan" });
  assert.ok(Number(r.headers.get("retry-after")) >= 1);
  assert.equal((await handleV1(req("/v1/rates", KEY_B), env, d)).status, 200, "limit is per key");
});

test("daily + monthly limits: 429 exact messages, remaining-day header", async () => {
  const envD = await makeEnv({}, { ...REC_A, limits: { perMin: 300, daily: 2 } });
  const d = deps();
  await handleV1(req("/v1/rates", KEY_A), envD, d);
  const second = await handleV1(req("/v1/rates", KEY_A), envD, d);
  assert.equal(second.headers.get("x-ratelimit-remaining-day"), "0");
  const r = await handleV1(req("/v1/rates", KEY_A), envD, d);
  assert.equal(r.status, 429);
  assert.deepEqual(await r.json(), { error: "daily limit of 2 requests reached on the Pro plan" });

  const envM = await makeEnv({}, { ...REC_A, limits: { perMin: 300, daily: 50000, monthly: 1 } });
  const d2 = deps();
  await handleV1(req("/v1/rates", KEY_A), envM, d2);
  const rm = await handleV1(req("/v1/rates", KEY_A), envM, d2);
  assert.equal(rm.status, 429);
  assert.deepEqual(await rm.json(), { error: "monthly limit of 1 requests reached on the Pro plan" });
});

test("cache HIT/MISS: shared body, scope checked before HIT, no key in cache key", async () => {
  const env = await makeEnv();
  const calls = [];
  const d = deps(calls);
  const r1 = await handleV1(req("/v1/price/BTC?utm_source=x", KEY_A), env, d);
  assert.equal(r1.headers.get("x-parallel-cache"), "MISS");
  const r2 = await handleV1(req("/v1/price/BTC?utm_source=y", KEY_A), env, d);
  assert.equal(r2.headers.get("x-parallel-cache"), "HIT");
  assert.deepEqual(await r2.json(), SHAPES["/v1/price/BTC"]);
  assert.equal(calls.length, 1, "one origin call for two requests");
  // Scoped-out key (GOLD only) must get 403, never the cached BTC body.
  const r3 = await handleV1(req("/v1/price/BTC", KEY_B), env, d);
  assert.equal(r3.status, 403);
  assert.deepEqual(await r3.json(), { error: "symbol not included in your key scope" });
  for (const k of d.cache.store.keys()) {
    assert.ok(!k.includes(KEY_A) && !k.includes("utm"), `cache key clean: ${k}`);
  }
  // HIT still debits the limit (polling is usage).
  const usage = await (await handleV1(req("/v1/usage", KEY_A), env, d)).json();
  assert.equal(usage.usedToday, 3);
});

test("personalized routes never shared-cache; allowlisted params separate entries", async () => {
  const env = await makeEnv();
  const calls = [];
  const d = deps(calls);
  for (const p of ["/v1/overview", "/v1/symbols", "/v1/local/EG"]) {
    const a = await handleV1(req(p, KEY_A), env, d);
    const b = await handleV1(req(p, KEY_A), env, d);
    assert.equal(a.headers.get("x-parallel-cache"), "BYPASS", p);
    assert.equal(b.headers.get("x-parallel-cache"), "BYPASS", p);
  }
  assert.equal(calls.length, 6, "every personalized request reached origin");
  assert.equal(d.cache.store.size, 0);
  await handleV1(req("/v1/chart/BTC?days=30", KEY_A), env, d);
  await handleV1(req("/v1/chart/BTC?days=365", KEY_A), env, d);
  assert.equal(d.cache.store.size, 2, "days param separates chart entries");
});

test("origin no-store never stored; private overridden at trusted edge; TTL capped", async () => {
  const env = await makeEnv();
  // Default mock sends private (as the real origin does for all /v1):
  // the trusted edge cache stores scope-independent bodies anyway.
  const calls = [];
  const d = deps(calls);
  await handleV1(req("/v1/rates", KEY_A), env, d);
  const hit = await handleV1(req("/v1/rates", KEY_A), env, d);
  assert.equal(hit.headers.get("x-parallel-cache"), "HIT");
  assert.equal(calls.length, 1);
  // no-store is always respected.
  const dNs = deps([], { fetch: originFetch([], { "/v1/rates": () => new Response(
    JSON.stringify(SHAPES["/v1/rates"]),
    { status: 200, headers: { "content-type": "application/json", "cache-control": "no-store" } }) }) });
  await handleV1(req("/v1/rates", KEY_A), env, dNs);
  await handleV1(req("/v1/rates", KEY_A), env, dNs);
  assert.equal(dNs.cache.store.size, 0);
  // Origin allows 5s < route TTL 30 -> stored max-age=5.
  const d2 = deps([], { fetch: originFetch([], { "/v1/rates": () => new Response(
    JSON.stringify(SHAPES["/v1/rates"]),
    { status: 200, headers: { "content-type": "application/json", "cache-control": "public, s-maxage=5" } }) }) });
  await handleV1(req("/v1/rates", KEY_A), env, d2);
  const stored = [...d2.cache.store.values()][0];
  assert.equal(stored.headers.get("cache-control"), "public, max-age=5");
});

test("write/money paths 501, write methods 405, unknown 404 — no origin, no debit", async () => {
  const env = await makeEnv();
  const calls = [];
  const d = deps(calls);
  for (const p of ["/v1/billing/checkout", "/v1/keys", "/v1/keys/status", "/v1/alerts",
                   "/v1/push/subscribe", "/v1/admin/status", "/v1/checkout", "/v1/webhook/pay"]) {
    for (const method of ["GET", "POST"]) {
      const r = await handleV1(req(p, KEY_A, { method }), env, d);
      assert.equal(r.status, 501, `${method} ${p}`);
      assert.deepEqual(await r.json(), { error: "not served by parallel read layer" });
    }
  }
  const post = await handleV1(req("/v1/price/BTC", KEY_A, { method: "POST" }), env, d);
  assert.equal(post.status, 405);
  assert.equal(post.headers.get("allow"), "GET, HEAD");
  assert.deepEqual(await post.json(), { error: "method not allowed" });
  assert.equal((await handleV1(req("/v1/rates", KEY_A, { method: "DELETE" }), env, d)).status, 405);
  const unknown = await handleV1(req("/v1/nope", KEY_A), env, d);
  assert.equal(unknown.status, 404);
  assert.deepEqual(await unknown.json(), { error: "not found" });
  assert.equal(calls.length, 0);
  const usage = await (await handleV1(req("/v1/usage", KEY_A), env, d)).json();
  assert.equal(usage.usedToday, 1, "only the usage request itself was debited");
});

test("unknown symbol 404 / out-of-scope 403 exact; lowercase symbol ok", async () => {
  const env = await makeEnv();
  const calls = [];
  const d = deps(calls, { fetch: originFetch(calls, {
    "/v1/price/gold": () => new Response(JSON.stringify(SHAPES["/v1/price/GOLD"]),
      { status: 200, headers: { "content-type": "application/json" } }) }) });
  const bad = await handleV1(req("/v1/price/NOSUCH", KEY_A), env, d);
  assert.equal(bad.status, 404);
  assert.deepEqual(await bad.json(), { error: "unknown symbol" });
  assert.equal(calls.length, 0);
  assert.equal((await handleV1(req("/v1/price/gold", KEY_B), env, d)).status, 200);
});

test("provider-naming keys stripped at any depth, rest field-identical", async () => {
  const dirty = { symbol: "BTC", kind: "crypto", updated: 111, price: 90000,
    provider: "someone", meta: { upstreamVendor: "x", note: "keep" },
    items: [{ sym: "BTC", providers: ["y"], price: 1 }] };
  assert.deepEqual(stripProviderKeys(dirty), { symbol: "BTC", kind: "crypto", updated: 111,
    price: 90000, meta: { note: "keep" }, items: [{ sym: "BTC", price: 1 }] });
  const env = await makeEnv();
  const d = deps([], { fetch: originFetch([], { "/v1/price/BTC": () => new Response(
    JSON.stringify(dirty), { status: 200, headers: { "content-type": "application/json" } }) }) });
  const body = await (await handleV1(req("/v1/price/BTC", KEY_A), env, d)).json();
  assert.ok(!JSON.stringify(body).includes("someone"));
  assert.equal(body.price, 90000);
});

test("origin HTML/5xx and origin down -> unified 502, nothing relayed", async () => {
  const env = await makeEnv();
  const html = deps([], { fetch: async () => new Response("<html>host error page</html>",
    { status: 502, headers: { "content-type": "text/html", server: "whatever" } }) });
  const r = await handleV1(req("/v1/rates", KEY_A), env, html);
  assert.equal(r.status, 502);
  assert.deepEqual(await r.json(), { error: "origin unreachable" });
  assert.equal(r.headers.get("server"), null);
  const down = deps([], { fetch: async () => { throw new Error("down"); } });
  assert.equal((await handleV1(req("/v1/rates", KEY_A), env, down)).status, 502);
});

test("usage: exact current field shape from edge counters", async () => {
  const env = await makeEnv();
  const d = deps();
  await handleV1(req("/v1/rates", KEY_A), env, d);
  const r = await handleV1(req("/v1/usage", KEY_A), env, d);
  assert.equal(r.status, 200);
  assert.deepEqual(await r.json(), { plan: "pro", scopes: ["all"], usedToday: 2,
    dailyLimit: 50000, perMinute: 300, expiresAt: null });
});

test("origin secret mode: signed proxy header, raw key never forwarded", async () => {
  const env = await makeEnv({ V1_ORIGIN_SECRET: "origin-secret-test" });
  const calls = [];
  await handleV1(req("/v1/rates", KEY_A), env, deps(calls));
  assert.equal(calls[0].headers["x-api-key"], undefined);
  assert.match(calls[0].headers["x-gateway-proxy-sig"], /^[0-9a-f]{64}$/);
  assert.ok(calls[0].headers["x-gateway-ts"]);
  // Without the secret the key goes only to our own origin (it re-auths).
  const calls2 = [];
  await handleV1(req("/v1/rates", KEY_A), await makeEnv(), deps(calls2));
  assert.equal(calls2[0].headers["x-api-key"], KEY_A);
});

test("KV-shaped V1_KEYS binding works; HEAD empty body; plans stays public via worker", async () => {
  const kv = { async get(id, type) {
    return id === (await keyIdFor(PEPPER, KEY_A)) ? REC_A : null; } };
  const env = { ORIGIN_URL: "https://origin.invalid", V1_KEY_PEPPER: PEPPER, V1_KEYS: kv };
  assert.equal((await handleV1(req("/v1/rates", KEY_A), env, deps())).status, 200);
  assert.equal((await handleV1(req("/v1/rates", KEY_WRONG), env, deps())).status, 401);

  const head = await handleV1(req("/v1/rates", KEY_A, { method: "HEAD" }), await makeEnv(), deps());
  assert.equal(head.status, 200);
  assert.equal(await head.text(), "");

  const calls = [];
  const plans = await handle(new Request("https://api.radarprice.org/v1/plans"),
    { ORIGIN_URL: "https://origin.invalid" }, deps(calls));
  assert.equal(plans.status, 200, "plans public, no key needed");
  const viaWorker = await handle(req("/v1/rates", KEY_A), await makeEnv(), deps());
  assert.equal(viaWorker.status, 200, "worker routes /v1 to gateway");
  const money = await handle(req("/v1/billing/checkout", KEY_A, { method: "POST" }),
    await makeEnv(), deps());
  assert.equal(money.status, 501);
});
