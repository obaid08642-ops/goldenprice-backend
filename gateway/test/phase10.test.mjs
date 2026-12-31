// Phase 10 gateway: MCP behind gateway (auth + credit reserve/commit,
// JSON-RPC error = no charge, signed proxy), hash-derived key ids with
// legacy KV fallback.
import test from "node:test";
import assert from "node:assert/strict";
import worker, { KeyLimiter } from "../src/worker.js";
import { keyIdFor, legacyKeyIdFor } from "../src/auth.js";
import { creditCostFor, costForRecord, CREDIT_COSTS } from "../src/credits.js";
import { keyIdFor as backendKeyId, apiKeyHashOf } from "../backend/gateway-sync.js";

const SECRET = "test-secret";
const KEY = "gp_" + "d".repeat(36);
const today = () => new Date().toISOString().slice(0, 10);
const REC = {
  clientId: 7, plan: "pro", planName: "Pro", scopes: ["all"], status: "approved",
  expiresAt: null, freshnessSec: 30, grandfathered: false, costs: CREDIT_COSTS,
  limits: { perMin: 300, daily: 10500, monthly: 210000, bandwidthMB: 2048 },
  baseDay: 0, baseDayDate: today(), baseMonth: 0, baseMonthYm: today().slice(0, 7), baseBytesMonth: 0,
};
async function fakeEnv({ legacy = false } = {}) {
  const kv = new Map(), doStore = new Map(), alarms = [];
  const env = {
    GATEWAY_SECRET: SECRET, ORIGIN_URL: "https://origin.example",
    KEYS: { get: async (k, t) => { const v = kv.get(k); return v == null ? null : t === "json" ? JSON.parse(v) : v; },
      put: async (k, v) => kv.set(k, v), delete: async (k) => kv.delete(k) },
    LIMITER: { idFromName: (n) => n, get: () => {
      const lim = new KeyLimiter({ storage: {
        get: async (k) => structuredClone(doStore.get(k)),
        put: async (k, v) => doStore.set(k, structuredClone(v)),
        setAlarm: async (t) => alarms.push(t), getAlarm: async () => alarms.at(-1) ?? null,
      } }, env);
      return { fetch: (u, o) => lim.fetch(new Request(u, o)) };
    } },
    _do: doStore,
  };
  kv.set(`key:${legacy ? await legacyKeyIdFor(SECRET, KEY) : await keyIdFor(SECRET, KEY)}`, JSON.stringify(REC));
  return env;
}
const mcpReq = (body, key = KEY) => new Request("https://api.radarprice.org/mcp", {
  method: "POST", headers: { "x-api-key": key, "Content-Type": "application/json" },
  body: JSON.stringify(body),
});
function stubOrigin(t, handler) {
  const orig = globalThis.fetch;
  globalThis.fetch = async (url, opts) => handler(String(url), opts);
  t.after(() => { globalThis.fetch = orig; });
}

test("mcp credit pricing mirrors origin ladder", () => {
  assert.equal(creditCostFor("/mcp", { method: "tools/call", params: { name: "get_prices" } }), 25);
  assert.equal(creditCostFor("/mcp", { method: "tools/call", params: { name: "get_history" } }), 10);
  assert.equal(creditCostFor("/mcp", { method: "tools/call", params: { name: "get_rates" } }), 2);
  assert.equal(creditCostFor("/mcp", { method: "initialize" }), 1);
  assert.equal(creditCostFor("/mcp", { method: "tools/call", params: { name: "compare_assets", arguments: { symbols: ["GOLD", "gold", "BTC"] } } }), 2);
  assert.equal(costForRecord({ costs: CREDIT_COSTS }, "/mcp", { method: "tools/call", params: { name: "get_prices" } }), 25);
  assert.equal(costForRecord({ grandfathered: true, costs: CREDIT_COSTS }, "/mcp", { method: "tools/call", params: { name: "get_prices" } }), 1);
});

test("key id derives from stored hash; backend and worker agree", async () => {
  assert.equal(await keyIdFor(SECRET, KEY), backendKeyId(SECRET, apiKeyHashOf(KEY)));
  assert.notEqual(await keyIdFor(SECRET, KEY), await legacyKeyIdFor(SECRET, KEY));
});

test("worker: MCP proxied signed, debits tool cost only on rpc success", async (t) => {
  const seen = [];
  stubOrigin(t, async (url, opts) => {
    seen.push({ url, method: opts.method, sig: opts.headers.get("x-gateway-proxy-sig"), body: opts.body });
    const parsed = JSON.parse(opts.body);
    if (parsed.params?.name === "get_price")
      return Response.json({ jsonrpc: "2.0", id: parsed.id, error: { code: -32000, message: "out of scope" } });
    return Response.json({ jsonrpc: "2.0", id: parsed.id, result: { content: [] } });
  });
  const env = await fakeEnv();
  const ok = await worker.fetch(mcpReq({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "get_prices" } }), env);
  assert.equal(ok.status, 200);
  assert.equal(ok.headers.get("x-credits-cost"), "25");
  assert.equal(seen[0].url, "https://origin.example/mcp");
  assert.equal(seen[0].method, "POST");
  assert.ok(seen[0].sig, "signed proxy header");
  const err = await worker.fetch(mcpReq({ jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "get_price" } }), env);
  assert.equal(err.status, 200);
  const st = [...env._do.values()][0];
  assert.equal(st.day.n, 25, "rpc error not charged");
  const unauth = await worker.fetch(mcpReq({ jsonrpc: "2.0", id: 3, method: "ping" }, "gp_" + "e".repeat(36)), env);
  assert.equal(unauth.status, 401);
  const get = await worker.fetch(new Request("https://api.radarprice.org/mcp", { headers: { "x-api-key": KEY } }), env);
  assert.equal(get.status, 405);
});

test("worker: legacy KV key id still authenticates until first sync", async (t) => {
  stubOrigin(t, async () => Response.json({ jsonrpc: "2.0", id: 1, result: {} }));
  const env = await fakeEnv({ legacy: true });
  const r = await worker.fetch(mcpReq({ jsonrpc: "2.0", id: 1, method: "ping" }), env);
  assert.equal(r.status, 200);
});
