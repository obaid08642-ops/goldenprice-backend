// Pre-auth unknown-key spray guard + same-key refresh singleflight.
// Before: every uncached well-formed key cost a DB SELECT with no IP
// limit (negative cache bounded at 2k, so cycling keys = 1 SELECT per
// request), and concurrent same-key misses each ran the SELECT.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mountClients } from "../clients.js";

const VALID = "gp_" + "a".repeat(36);
const unknown = (i) => "gp_" + i.toString(16).padStart(36, "0");

function harness({ missCap = 600 } = {}) {
  const routes = [];
  const app = {
    use: () => {}, post: () => {}, put: () => {}, delete: () => {},
    get: (path, ...handlers) => routes.push({ path, handlers }),
  };
  let selects = 0;
  const sqlImpl = (strings, ...vals) => {
    const q = strings.join("?");
    if (q.includes("api_clients")) {
      selects++;
      return Promise.resolve(vals.includes(VALID) // hash + legacy-plaintext params (Phase 10)
        ? [{ id: 1, plan: "free", scopes: ["gold"], status: "approved", expires_at: null, approved_at: null }]
        : []);
    }
    return Promise.resolve([{ d: 0, m: 0, b: 0 }]);
  };
  const buckets = new Map();
  const limited = (ip, bucket, cap) => {
    const k = ip + "|" + bucket, n = (buckets.get(k) || 0) + 1;
    buckets.set(k, n);
    return n > (bucket === "v1-key-miss" ? missCap : cap);
  };
  mountClients({
    app, okAdmin: () => false, limited, clientIp: () => "1.2.3.4",
    EMAIL_RE: /@/, clean: (s) => String(s || ""), getOverview: async () => ({ items: {} }),
    getRates: async () => ({}), BY_SYM: {}, CATALOG: [], sendMail: async () => {}, sqlImpl,
  });
  const requireKey = routes.find((r) => r.path === "/v1/overview").handlers[0];
  const call = async (key) => {
    const res = { code: 200, body: null,
      status(c) { this.code = c; return this; },
      json(b) { this.body = b; return this; },
      set() { return this; } };
    let nexted = false;
    await requireKey({ headers: { "x-api-key": key }, path: "/v1/price", body: {} }, res, () => { nexted = true; });
    return { code: res.code, nexted };
  };
  return { call, selects: () => selects };
}

test("unknown-key spray is 429'd before the DB past the miss cap", async () => {
  const h = harness({ missCap: 5 });
  for (let i = 0; i < 5; i++) assert.equal((await h.call(unknown(i))).code, 401);
  assert.equal(h.selects(), 5);
  for (let i = 5; i < 25; i++) assert.equal((await h.call(unknown(i))).code, 429);
  assert.equal(h.selects(), 5, "no further DB lookups once capped");
});

test("cached valid key still passes while spray is capped", async () => {
  const h = harness({ missCap: 2 });
  assert.equal((await h.call(VALID)).nexted, true);
  await h.call(unknown(1)); await h.call(unknown(2));
  assert.equal((await h.call(unknown(3))).code, 429);
  assert.equal((await h.call(VALID)).nexted, true, "cached key unaffected");
});

test("50 concurrent same unknown key = 1 SELECT", async () => {
  const h = harness();
  const out = await Promise.all(Array.from({ length: 50 }, () => h.call(unknown(99))));
  assert.ok(out.every((o) => o.code === 401));
  assert.equal(h.selects(), 1);
});

test("50 concurrent same valid key = 1 SELECT, all pass", async () => {
  const h = harness();
  const out = await Promise.all(Array.from({ length: 50 }, () => h.call(VALID)));
  assert.ok(out.every((o) => o.nexted));
  assert.equal(h.selects(), 1);
});
