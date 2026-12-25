// /v1 gateway simulation (slice 2): every gateway route from the route
// inventory, price+chart across all 157 symbols, auth matrix, per-key
// limits, cache HIT/MISS, money/write refusal — comparing gateway output
// to mock-origin current shapes field-by-field. Run: node tools/simulate-v1.mjs
import { handleV1, keyIdFor, createLimiter } from "../src/v1-gateway.js";
import { SYMBOLS, KIND_OF } from "../src/catalog-symbols.js";
import { ROUTE_INVENTORY } from "../src/route-inventory.js";
import { diffJson } from "../src/compare.js";

let failures = 0, checks = 0;
const fail = (m) => { failures++; console.error("FAIL", m); };
const ok = (cond, m) => { checks++; if (!cond) fail(m); };

const KEY = "gp_" + "a".repeat(36), KEY2 = "gp_" + "b".repeat(36), WRONG = "gp_" + "c".repeat(36);
const PEPPER = "sim-pepper";
const hashes = {};
hashes[await keyIdFor(PEPPER, KEY)] = { status: "approved", plan: "business", planName: "Business",
  scopes: ["all"], limits: { perMin: 100000, daily: 1000000 }, freshnessSec: 15, expiresAt: null };
hashes[await keyIdFor(PEPPER, KEY2)] = { status: "approved", plan: "free", planName: "Free",
  scopes: ["sym:GOLD"], limits: { perMin: 2, daily: 200 }, freshnessSec: 300, expiresAt: null };
const env = { ORIGIN_URL: "https://origin.invalid", V1_KEY_PEPPER: PEPPER, V1_KEY_HASHES: JSON.stringify(hashes) };

const priceOf = (s) => [...s].reduce((a, c) => a + c.charCodeAt(0), 0) * 1.5;
let originCalls = 0;
const originFetch = async (url) => {
  originCalls++;
  const { pathname } = new URL(url);
  let m;
  const body =
    (m = /^\/v1\/price\/([A-Z0-9]+)$/.exec(pathname))
      ? { symbol: m[1], kind: KIND_OF.get(m[1]), updated: 111, price: priceOf(m[1]), change24h: 0.5 }
    : (m = /^\/v1\/chart\/([A-Z0-9]+)$/.exec(pathname))
      ? { symbol: m[1], kind: KIND_OF.get(m[1]), data: [{ date: "2026-12-24", value: priceOf(m[1]), open: 1, high: 2, low: 0.5 }] }
    : pathname === "/v1/overview" ? { updated: 111, plan: "business", items: { GOLD: { price: priceOf("GOLD") } } }
    : pathname === "/v1/rates" ? { updated: 111, base: "USD", rates: { EUR: 0.92 } }
    : pathname === "/v1/currencies" ? { updated: 111, currencies: [{ code: "USD" }] }
    : pathname === "/v1/symbols" ? { symbols: [...SYMBOLS].map((s) => ({ symbol: s, name: s, kind: KIND_OF.get(s), inScope: true })) }
    : pathname === "/v1/local" ? { updated: 111, countries: [{ cc: "EG" }] }
    : /^\/v1\/local\/[A-Z]{2}(\/history)?$/.test(pathname) ? { cc: pathname.split("/")[3], updated: 111, items: {} }
    : null;
  if (!body) return new Response(JSON.stringify({ error: "not found" }), { status: 404 });
  return new Response(JSON.stringify(body), { status: 200,
    headers: { "content-type": "application/json", "cache-control": "private, max-age=15" } });
};
const store = new Map();
const cache = { store,
  async match(r) { const x = store.get(r.url); return x ? x.clone() : undefined; },
  async put(r, res) { store.set(r.url, res.clone()); } };
const deps = { fetch: originFetch, cache, limiter: createLimiter() };
const req = (p, k, method = "GET") => new Request("https://api.radarprice.org" + p,
  { method, headers: k ? { "x-api-key": k } : {} });

// 1) inventory gateway routes all served (usage is edge-answered)
for (const r of ROUTE_INVENTORY.filter((x) => x.cls === "gateway")) {
  const p = r.path.replace(":sym", "BTC").replace(":cc", "EG");
  const res = await handleV1(req(p, KEY), env, deps);
  ok(res.status === 200, `inventory ${r.path} -> ${res.status}`);
}
console.log("inventory gateway routes ok");

// 2) price + chart x 157 symbols, field-by-field vs origin shape, no mixup
for (const sym of SYMBOLS) {
  for (const kind of ["price", "chart"]) {
    const p = `/v1/${kind}/${sym}`;
    const originBody = await (await originFetch("https://origin.invalid" + p)).json();
    const res = await handleV1(req(p, KEY), env, deps);
    const body = await res.json();
    ok(res.status === 200 && diffJson(originBody, body).diffs.length === 0, `${p} field diff`);
    ok(body.symbol === sym, `${p} symbol mixup ${body.symbol}`);
  }
}
console.log(`price+chart x ${SYMBOLS.size} symbols field-identical`);

// 3) cache: second price request HITs, origin not re-called; scoped key 403
const before = originCalls;
const hit = await handleV1(req("/v1/price/BTC", KEY), env, deps);
ok(hit.headers.get("x-parallel-cache") === "HIT" && originCalls === before, "BTC price HIT, no origin call");
ok((await handleV1(req("/v1/price/BTC", KEY2), env, deps)).status === 403, "scoped key 403 before HIT");
ok((await handleV1(req("/v1/price/GOLD", KEY2), env, deps)).status === 200, "in-scope GOLD ok");

// 4) auth matrix
for (const [k, label] of [[null, "missing"], ["junk", "malformed"], [WRONG, "wrong"]]) {
  const r = await handleV1(req("/v1/rates", k), env, deps);
  const b = await r.json();
  ok(r.status === 401 && Object.keys(b).length === 1 && typeof b.error === "string", `auth ${label} unified 401`);
}

// 5) per-key minute limit (KEY2 perMin=2, already used 2 above: BTC 403 debited + GOLD)
const limited = await handleV1(req("/v1/rates", KEY2), env, deps);
ok(limited.status === 429, `KEY2 minute limit 429 got ${limited.status}`);
ok((await handleV1(req("/v1/rates", KEY), env, deps)).status === 200, "KEY unaffected");

// 6) money/write refusal matrix
for (const p of ["/v1/billing/checkout", "/v1/keys", "/v1/alerts", "/v1/checkout", "/v1/admin/x"]) {
  for (const method of ["GET", "POST", "DELETE"]) {
    ok((await handleV1(req(p, KEY, method), env, deps)).status === 501, `${method} ${p} 501`);
  }
}
for (const method of ["POST", "PUT", "PATCH", "DELETE"]) {
  ok((await handleV1(req("/v1/price/BTC", KEY, method), env, deps)).status === 405, `${method} read path 405`);
}
ok((await handleV1(req("/v1/unknown-thing", KEY), env, deps)).status === 404, "unknown /v1 404 fail-closed");

console.log(`checks: ${checks}, origin calls: ${originCalls}, cache entries: ${store.size}`);
console.log(failures ? `\nV1 SIMULATION FAILED: ${failures}` : "\nV1 SIMULATION OK");
process.exit(failures ? 1 : 0);
