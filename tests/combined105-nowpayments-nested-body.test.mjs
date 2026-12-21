// NOWPayments IPN: the HMAC is computed over a recursively key-sorted
// copy of the caller-supplied JSON body BEFORE the signature is checked,
// and the handler is async under Express 4 (a rejection is unhandled and
// Node >= 15 exits the process; server.js installs no handler). A body
// nested ~5k deep is ~30 KB — far under the 256 KB express.json limit,
// and JSON.parse accepts it — yet sortKeys overflowed the stack with a
// RangeError. Anyone could crash the backend with one unauthenticated
// POST whenever NOWPAYMENTS_IPN_SECRET is configured. Over-deep bodies
// must be a plain 401, and a correctly signed ordinary IPN must still
// pass the signature gate exactly as before.
import { test } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { mountClients } from "../clients.js";

const SECRET = "test-ipn-secret";

function harness() {
  const routes = [];
  const app = {
    use: () => {}, put: () => {}, delete: () => {},
    get: () => {},
    post: (path, ...handlers) => routes.push({ path, handlers }),
  };
  mountClients({
    app, okAdmin: () => false, limited: () => false, clientIp: () => "1.2.3.4",
    EMAIL_RE: /@/, clean: (s) => String(s || ""), getOverview: async () => ({ items: {} }),
    getRates: async () => ({}), BY_SYM: {}, CATALOG: [], sendMail: async () => {},
    sqlImpl: () => Promise.resolve([]),
  });
  const handler = routes.find((r) => r.path === "/api/billing/nowpayments").handlers[0];
  return async (body, sig) => {
    const res = { code: 200, body: null,
      status(c) { this.code = c; return this; },
      json(b) { this.body = b; return this; },
      end() { return this; } };
    await handler({ body, headers: sig ? { "x-nowpayments-sig": sig } : {} }, res);
    return res;
  };
}

function deepObject(depth) {
  const root = {}; let cur = root;
  for (let i = 0; i < depth; i++) { cur.a = {}; cur = cur.a; }
  cur.a = 1;
  return root;
}
function deepArray(depth) {
  let cur = 1;
  for (let i = 0; i < depth; i++) cur = [cur];
  return { a: cur };
}
const sign = (sortedJson) =>
  crypto.createHmac("sha512", SECRET).update(sortedJson).digest("hex");

test("deeply nested IPN body is 401, not a stack-overflow rejection", async () => {
  process.env.NOWPAYMENTS_IPN_SECRET = SECRET;
  try {
    const call = harness();
    // ~30 KB on the wire at depth 5000: inside the 256 KB body limit.
    assert.equal((await call(deepObject(5000))).code, 401);
    assert.equal((await call(deepObject(30000), "00".repeat(64))).code, 401);
    assert.equal((await call(deepArray(30000))).code, 401);
  } finally { delete process.env.NOWPAYMENTS_IPN_SECRET; }
});

test("correctly signed ordinary IPN still passes the signature gate", async () => {
  process.env.NOWPAYMENTS_IPN_SECRET = SECRET;
  try {
    const call = harness();
    // Flat IPN shape, keys deliberately unsorted in the body; the HMAC is
    // over the key-sorted JSON, as NOWPayments computes it. A non-finished
    // status stops before any DB work once past the gate + storage check,
    // so 200 (storage present) or 503 (storage absent) both prove the
    // signature was accepted; 401 would mean it was not.
    const body = { payment_status: "waiting", payment_id: 123, order_id: "1:pro", price_amount: 19 };
    const sorted = JSON.stringify({ order_id: "1:pro", payment_id: 123, payment_status: "waiting", price_amount: 19 });
    const res = await call(body, sign(sorted));
    assert.ok(res.code === 200 || res.code === 503, `expected past-the-gate, got ${res.code}`);
    // Modest nesting (well within any real IPN) signs and verifies too.
    const nested = { payment_status: "waiting", meta: { b: { d: 1, c: 2 }, a: [3, { f: 4, e: 5 }] } };
    const nestedSorted = JSON.stringify({ meta: { a: [3, { e: 5, f: 4 }], b: { c: 2, d: 1 } }, payment_status: "waiting" });
    const res2 = await call(nested, sign(nestedSorted));
    assert.ok(res2.code === 200 || res2.code === 503, `expected past-the-gate, got ${res2.code}`);
  } finally { delete process.env.NOWPAYMENTS_IPN_SECRET; }
});

test("wrong or missing signature on an ordinary body is still 401", async () => {
  process.env.NOWPAYMENTS_IPN_SECRET = SECRET;
  try {
    const call = harness();
    const body = { payment_status: "finished", order_id: "1:pro", price_amount: 19, payment_id: 123 };
    assert.equal((await call(body, "00".repeat(64))).code, 401);
    assert.equal((await call(body)).code, 401);
    assert.equal((await call(null)).code, 401);
    assert.equal((await call("not-an-object")).code, 401);
  } finally { delete process.env.NOWPAYMENTS_IPN_SECRET; }
});
