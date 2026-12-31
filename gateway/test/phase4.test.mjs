// Phase 4 gateway fixes: credit parity, charge-on-success, CORS/HEAD,
// R2 snapshot validation/rollback/stale, alarm non-postponement,
// budget guardrails (health w/o KV, negative cache), backend delta shape.
import test from "node:test";
import assert from "node:assert/strict";
import worker, { KeyLimiter } from "../src/worker.js";
import { keyIdFor } from "../src/auth.js";
import { emptyState, reserve, commit, release, seed } from "../src/ratelimit.js";
import { creditCostFor, costForRecord, CREDIT_COSTS } from "../src/credits.js";
import { validateSnapshot, isNewerSnapshot, snapshotPointerKey, overviewFor } from "../src/snapshot.js";
import zlib from "node:zlib";
import { parseUsagePayload } from "../backend/gateway-sync.js";

const SECRET = "test-secret";
const KEY = "gp_" + "c".repeat(36);
const today = () => new Date().toISOString().slice(0, 10);
const REC = {
  clientId: 9, plan: "pro", planName: "Pro", scopes: ["all"], status: "approved",
  expiresAt: null, freshnessSec: 30, grandfathered: false, costs: CREDIT_COSTS,
  limits: { perMin: 300, daily: 10500, monthly: 210000, bandwidthMB: 2048 },
  baseDay: 0, baseDayDate: today(), baseMonth: 0, baseMonthYm: today().slice(0, 7), baseBytesMonth: 0,
};
const snap = (seq, updated = new Date().toISOString()) => ({
  seq, updated, items: { GOLD: { price: 2600 } },
  rates: { updated, rates: { EGP: 50 } },
  catalog: [{ sym: "GOLD", name: "Gold", kind: "precious" }],
});

async function fakeEnv(rec = REC, extra = {}) {
  const kv = new Map(), doStore = new Map(), alarms = [];
  let kvGets = 0;
  const env = {
    GATEWAY_SECRET: SECRET, ORIGIN_URL: "https://origin.test", SNAPSHOT_TTL_SEC: "0",
    KEYS: {
      get: async (k, type) => { kvGets++; const v = kv.get(k); return v == null ? null : type === "json" ? JSON.parse(v) : v; },
      put: async (k, v) => kv.set(k, v), delete: async (k) => kv.delete(k),
    },
    LIMITER: {
      idFromName: (n) => n,
      get: () => {
        const lim = new KeyLimiter({ storage: {
          get: async (k) => structuredClone(doStore.get(k)),
          put: async (k, v) => doStore.set(k, structuredClone(v)),
          setAlarm: async (t) => alarms.push(t),
          getAlarm: async () => alarms.at(-1) ?? null,
        } }, env);
        return { fetch: (u, o) => lim.fetch(new Request(u, o)) };
      },
    },
    _kv: kv, _do: doStore, _alarms: alarms, _kvGets: () => kvGets, ...extra,
  };
  kv.set(`key:${await keyIdFor(SECRET, KEY)}`, JSON.stringify(rec));
  return env;
}
const req = (path, headers = {}, method = "GET") =>
  new Request(`https://api.radarprice.org${path}`, { method, headers: { "x-api-key": KEY, ...headers } });
function stubOrigin(t, handler) {
  const orig = globalThis.fetch;
  globalThis.fetch = async (url, opts) => handler(String(url), opts);
  t.after(() => { globalThis.fetch = orig; });
}

test("credit ladder parity + grandfathered + malformed synced costs", () => {
  assert.equal(creditCostFor("/v1/overview"), 25);
  assert.equal(creditCostFor("/v1/chart/GOLD"), 10);
  assert.equal(creditCostFor("/v1/local/EG"), 10);
  assert.equal(creditCostFor("/v1/local"), 2);
  assert.equal(creditCostFor("/v1/rates"), 2);
  assert.equal(creditCostFor("/v1/symbols"), 5);
  assert.equal(creditCostFor("/v1/price/GOLD"), 1);
  assert.equal(costForRecord({ grandfathered: true, costs: CREDIT_COSTS }, "/v1/overview"), 1);
  assert.equal(costForRecord({ costs: { overview: 1 } }, "/v1/overview"), 25); // never below mirror
  assert.equal(costForRecord({ costs: null }, "/v1/overview"), 25);
});

test("reserve holds caps, release frees, commit debits credits+bytes; bandwidth cap", () => {
  const now = Date.parse("2026-12-31T10:00:00Z");
  const st = seed(emptyState(), { baseDay: 0, baseDayDate: "2026-12-31", baseMonth: 0, baseMonthYm: "2026-12", baseBytesMonth: 0 }, now);
  const limits = { perMin: 100, daily: 30, monthly: 1000, bandwidthMB: 1 };
  assert.ok(reserve(st, { id: "a", cost: 25, limits, nowMs: now }).ok);
  assert.equal(reserve(st, { id: "b", cost: 25, limits, nowMs: now }).reason, "day"); // held counts
  release(st, { id: "a" });
  assert.ok(reserve(st, { id: "b", cost: 25, limits, nowMs: now }).ok);
  assert.ok(commit(st, { id: "b", bytes: 1234, nowMs: now }).ok);
  assert.equal(st.day.n, 25); assert.equal(st.bytesMonth.n, 1234);
  assert.deepEqual(st.pending, { "2026-12-31": { hits: 1, credits: 25, bytes: 1234 } });
  st.bytesMonth.n = 1024 * 1024;
  assert.equal(reserve(st, { id: "c", cost: 1, limits, nowMs: now }).reason, "bandwidth");
});

test("worker: CORS preflight, HEAD, 401 shape, overview debits 25 only on success", async (t) => {
  stubOrigin(t, (url) => url.endsWith("/internal/gateway/snapshot")
    ? Response.json(snap(1)) : (() => { throw new Error(url); })());
  const env = await fakeEnv();
  const pre = await worker.fetch(new Request("https://api.radarprice.org/v1/overview",
    { method: "OPTIONS", headers: { Origin: "https://x.example", "Access-Control-Request-Method": "GET" } }), env);
  assert.equal(pre.status, 204);
  assert.equal(pre.headers.get("access-control-allow-origin"), "*");
  assert.match(pre.headers.get("access-control-allow-headers"), /x-api-key/);
  const noKey = await worker.fetch(new Request("https://api.radarprice.org/v1/overview"), env);
  assert.equal(noKey.status, 401);
  assert.equal((await noKey.clone().json()).code, "missing_or_invalid_api_key");
  assert.equal(noKey.headers.get("access-control-allow-origin"), "*");
  const r = await worker.fetch(req("/v1/overview"), env);
  assert.equal(r.status, 200);
  assert.equal(r.headers.get("x-credits-cost"), "25");
  const usage = await (await worker.fetch(req("/v1/usage"), env)).json();
  assert.equal(usage.unit, "credits");
  assert.equal(usage.creditCosts.overview, 25);
  assert.equal(usage.usedToday, 26); // 25 overview + 1 usage itself
  assert.ok(usage.bandwidthUsedBytesThisMonth > 0);
  const head = await worker.fetch(req("/v1/price/GOLD", {}, "HEAD"), env);
  assert.equal(head.status, 200);
  assert.equal(await head.text(), "");
});

test("worker: 403 out-of-scope and 404 unknown do not debit", async (t) => {
  stubOrigin(t, (url) => Response.json(snap(2)));
  const env = await fakeEnv({ ...REC, scopes: ["kind:crypto"] });
  assert.equal((await worker.fetch(req("/v1/price/GOLD"), env)).status, 403);
  assert.equal((await worker.fetch(req("/v1/price/NOPE"), env)).status, 404);
  const usage = await (await worker.fetch(req("/v1/usage"), env)).json();
  assert.equal(usage.usedToday, 1); // only the usage call itself
});

test("worker: R2 snapshot, corrupt keeps previous, rollback rejected, stale declared", async (t) => {
  let payload = snap(10);
  const env = await fakeEnv(REC, {
    SNAPSHOT: { get: async () => ({ text: async () => typeof payload === "string" ? payload : JSON.stringify(payload) }) },
  });
  stubOrigin(t, () => { throw new Error("origin must not be called with R2 bound"); });
  let r = await worker.fetch(req("/v1/price/GOLD"), env);
  assert.equal(r.status, 200);
  payload = "{corrupt";
  r = await worker.fetch(req("/v1/price/GOLD"), env);
  assert.equal(r.status, 200); // previous kept, fail-closed on corrupt
  assert.equal(r.headers.get("x-gateway-stale"), "1");
  payload = snap(9); // rollback
  r = await worker.fetch(req("/v1/price/GOLD"), env);
  assert.equal(r.status, 200);
  assert.equal(r.headers.get("x-gateway-stale"), "1");
  payload = snap(11, new Date(Date.now() - 7 * 3600000).toISOString()); // >6h data
  r = await worker.fetch(req("/v1/price/GOLD"), env);
  assert.equal(r.status, 200); // fresh fetch, honestly marked stale by age
  assert.equal(r.headers.get("x-gateway-stale"), "1");
  assert.ok(Number(r.headers.get("x-snapshot-age")) >= 7 * 3600 - 5);
});

test("snapshot validation rejects corrupt/oversize, sequence monotonic", () => {
  assert.equal(validateSnapshot(null), null);
  assert.equal(validateSnapshot({ items: {}, catalog: [], updated: "nope" }), null);
  assert.equal(validateSnapshot(snap(1), 3 * 1024 * 1024), null);
  assert.ok(validateSnapshot({ snapshot: snap(3) }));
  assert.ok(isNewerSnapshot(validateSnapshot(snap(5)), validateSnapshot(snap(5))));
  assert.ok(!isNewerSnapshot(validateSnapshot(snap(4)), validateSnapshot(snap(5))));
});

test("alarm is not postponed by repeated commits", async (t) => {
  stubOrigin(t, () => Response.json({ ok: true }));
  const env = await fakeEnv();
  const stub = env.LIMITER.get("x");
  for (let i = 0; i < 3; i++) {
    await stub.fetch("https://limiter/reserve", { method: "POST",
      body: JSON.stringify({ id: `r${i}`, cost: 1, limits: REC.limits, rec: REC }) });
    await stub.fetch("https://limiter/commit", { method: "POST",
      body: JSON.stringify({ id: `r${i}`, bytes: 10 }) });
  }
  assert.equal(env._alarms.length, 1); // set once, never reset +5min
});

test("health reads no KV; unknown key negative-cached", async (t) => {
  stubOrigin(t, () => Response.json(snap(20)));
  const env = await fakeEnv();
  const before = env._kvGets();
  const h = await worker.fetch(new Request("https://api.radarprice.org/v1/gateway-health"), env);
  assert.equal(h.status, 200);
  assert.equal(env._kvGets(), before);
  const bad = () => worker.fetch(req("/v1/rates", { "x-api-key": "gp_" + "d".repeat(36) }), env);
  assert.equal((await bad()).status, 401);
  const afterFirst = env._kvGets();
  assert.equal((await bad()).status, 401);
  assert.equal(env._kvGets(), afterFirst); // neg cache, no second KV read
});

test("backend usage payload carries credits+bytes, legacy defaults", () => {
  const p = parseUsagePayload({ clientId: 7, flushId: "flush-12345",
    deltas: [{ day: "2026-12-31", hits: 2, credits: 27, bytes: 5000 },
             { day: "2026-12-31", hits: 1 }] });
  assert.deepEqual(p.deltas, [{ day: "2026-12-31", hits: 3, credits: 28, bytes: 5000 }]);
  assert.equal(parseUsagePayload({ clientId: 7, deltas: [{ day: "2026-12-31", hits: 1, credits: -5 }] }).deltas.length, 0);
});

test("validate: pusher epoch shape (numeric updated, kinds, no catalog) accepted (slice 6)", () => {
  const ms = Date.UTC(2026, 11, 31, 12, 0, 0);
  const epoch = { v: 1, seq: ms, updated: ms, generatedAt: ms,
    items: { GOLD: { price: 2600 }, BTC: { price: 90000 }, FX_USD_EGP: { price: 50 } },
    rates: { base: "USD", rates: { EGP: 50 }, updated: ms },
    kinds: { GOLD: "precious", BTC: "crypto" } };
  const v = validateSnapshot(epoch);
  assert.ok(v, "pusher doc validates");
  assert.equal(v.updatedMs, ms);
  assert.equal(v.updated, ms); // numeric shape preserved (origin parity)
  assert.equal(v.seq, ms);
  assert.deepEqual(v.catalog.map((c) => [c.sym, c.kind]),
    [["GOLD", "precious"], ["BTC", "crypto"]]); // extras not in catalog
  // kind scope works from kinds; unknown extra excluded from overview
  assert.deepEqual(Object.keys(overviewFor(v, { plan: "pro", scopes: ["kind:crypto"] }).items), ["BTC"]);
  assert.deepEqual(Object.keys(overviewFor(v, { plan: "pro", scopes: ["all"] }).items).sort(), ["BTC", "GOLD"]);
  // ISO + numeric-string updated still accepted (origin internal shape)
  assert.equal(validateSnapshot(snap(3)).updatedMs, Date.parse(snap(3).updated));
  assert.equal(validateSnapshot({ ...epoch, updated: String(ms) }).updatedMs, ms);
  assert.equal(validateSnapshot({ ...epoch, updated: "nope" }), null);
  assert.equal(validateSnapshot({ ...epoch, updated: 0 }), null);
  // legacy pushed doc: no catalog, no kinds -> derive, kind fails closed
  const legacy = validateSnapshot({ seq: 1, updated: ms, items: epoch.items, rates: epoch.rates });
  assert.ok(legacy);
  assert.equal(legacy.catalogBySym.GOLD.kind, "unknown");
  assert.deepEqual(Object.keys(overviewFor(legacy, { plan: "pro", scopes: ["kind:precious"] }).items), []);
  assert.ok(overviewFor(legacy, { plan: "pro", scopes: ["sym:GOLD"] }).items.GOLD);
  // corrupt kinds/catalog rejected
  assert.equal(validateSnapshot({ ...epoch, kinds: { GOLD: 3 } }), null);
  assert.equal(validateSnapshot({ ...epoch, catalog: "nope" }), null);
  // pointer key sanitisation
  assert.equal(snapshotPointerKey({ seq: 1, key: "snapshot/1.json" }), "snapshot/1.json");
  assert.equal(snapshotPointerKey(epoch), null);
  assert.equal(snapshotPointerKey({ key: "../x.json" }), null);
  assert.equal(snapshotPointerKey({ key: "/snapshot/1.json" }), null);
  assert.equal(snapshotPointerKey({ key: "https://evil.example/x.json" }), null);
});

test("worker: R2 latest.json pointer followed to gzipped epoch object (slice 6)", async (t) => {
  const ms = Date.now();
  const epoch = { v: 1, seq: ms, updated: ms, generatedAt: ms,
    items: { GOLD: { price: 2600 } },
    rates: { base: "USD", rates: { EGP: 50 }, updated: ms },
    kinds: { GOLD: "precious" } };
  const objects = new Map([
    ["snapshot/latest.json", Buffer.from(JSON.stringify(
      { v: 1, seq: ms, updated: ms, key: `snapshot/${ms}.json`, sha256: "x", bytes: 1 }))],
    [`snapshot/${ms}.json`, zlib.gzipSync(JSON.stringify(epoch))],
  ]);
  const env = await fakeEnv(REC, {
    SNAPSHOT: { get: async (k) => {
      const body = objects.get(k);
      return body ? { arrayBuffer: async () => body.buffer.slice(body.byteOffset, body.byteOffset + body.byteLength),
                      text: async () => body.toString() } : null;
    } },
  });
  stubOrigin(t, () => { throw new Error("origin must not be called with R2 bound"); });
  const r = await worker.fetch(req("/v1/price/GOLD"), env);
  assert.equal(r.status, 200);
  const body = await r.json();
  assert.equal(body.price, 2600);
  assert.equal(body.kind, "precious"); // from kinds map
  assert.equal(body.updated, ms);
});
