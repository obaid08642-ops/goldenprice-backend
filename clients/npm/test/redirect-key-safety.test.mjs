import { test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { RadarPrice, RadarPriceError } from "../src/index.js";

// fetch's default redirect following strips only Authorization cross-origin;
// x-api-key is a custom header and used to ride any 3xx to any origin
// (proven against two local servers before this fix). These tests pin the
// manual-following policy: key only same-origin, no https downgrade, no
// non-http(s) target, capped hops, opaque redirects refused.

function serve(handler) {
  return new Promise((resolve) => {
    const srv = http.createServer(handler);
    srv.listen(0, "127.0.0.1", () =>
      resolve({ srv, base: `http://127.0.0.1:${srv.address().port}` }));
  });
}
const json = (res, body = { ok: true }) => {
  res.setHeader("content-type", "application/json");
  res.end(JSON.stringify(body));
};

test("cross-origin redirect drops x-api-key (real servers)", async () => {
  let seenKey = "unset";
  const b = await serve((req, res) => { seenKey = req.headers["x-api-key"] ?? null; json(res); });
  const a = await serve((req, res) => {
    res.writeHead(302, { location: `${b.base}/v1/price/GOLD` }); res.end();
  });
  try {
    const rp = new RadarPrice({ apiKey: "k-secret", baseUrl: a.base });
    assert.deepEqual(await rp.price("GOLD"), { ok: true });
    assert.equal(seenKey, null);
  } finally { a.srv.close(); b.srv.close(); }
});

test("same-origin redirect keeps x-api-key (real server)", async () => {
  let seenKey = null;
  const a = await serve((req, res) => {
    if (req.url === "/v1/price/GOLD") {
      res.writeHead(301, { location: "/v1/price/GOLD2" }); res.end();
    } else { seenKey = req.headers["x-api-key"] ?? null; json(res); }
  });
  try {
    const rp = new RadarPrice({ apiKey: "k-secret", baseUrl: a.base });
    assert.deepEqual(await rp.price("GOLD"), { ok: true });
    assert.equal(seenKey, "k-secret");
  } finally { a.srv.close(); }
});

test("https -> http downgrade redirect is refused, key never re-sent", async () => {
  let calls = 0;
  const fetchImpl = async () => {
    calls++;
    return new Response(null, { status: 302, headers: { location: "http://radarprice.org/v1/price/GOLD" } });
  };
  const rp = new RadarPrice({ apiKey: "k", fetchImpl });
  await assert.rejects(() => rp.price("GOLD"),
    (e) => e instanceof RadarPriceError && e.status === 302 && /https to http/.test(e.body));
  assert.equal(calls, 1);
});

test("non-http(s) redirect target is refused", async () => {
  const fetchImpl = async () =>
    new Response(null, { status: 302, headers: { location: "file:///etc/passwd" } });
  const rp = new RadarPrice({ apiKey: "k", fetchImpl });
  await assert.rejects(() => rp.price("GOLD"),
    (e) => e instanceof RadarPriceError && /non-http/.test(e.body));
});

test("opaque redirect (browser manual mode) is refused with status 0", async () => {
  const fetchImpl = async () => ({ type: "opaqueredirect", status: 0, ok: false,
    headers: { get: () => null }, text: async () => "" });
  const rp = new RadarPrice({ apiKey: "k", fetchImpl });
  await assert.rejects(() => rp.price("GOLD"),
    (e) => e instanceof RadarPriceError && e.status === 0);
});

test("redirect loop is capped", async () => {
  let calls = 0;
  const fetchImpl = async () => {
    calls++;
    return new Response(null, { status: 302, headers: { location: "/v1/price/GOLD" } });
  };
  const rp = new RadarPrice({ apiKey: "k", fetchImpl });
  await assert.rejects(() => rp.price("GOLD"),
    (e) => e instanceof RadarPriceError && /too many redirects/.test(e.body));
  assert.ok(calls <= 11, `calls=${calls}`);
});

test("plans() never sends the key even when one is configured", async () => {
  let headers;
  const fetchImpl = async (url, opts) => {
    headers = opts.headers;
    assert.equal(opts.redirect, "manual");
    return new Response(JSON.stringify({ plans: [] }), { status: 200 });
  };
  const rp = new RadarPrice({ apiKey: "k-secret", fetchImpl });
  await rp.plans();
  assert.equal(headers["x-api-key"], undefined);
});

test("network failure honours RadarPriceError with status 0", async () => {
  const rp = new RadarPrice({ apiKey: "k",
    fetchImpl: async () => { throw new TypeError("fetch failed"); } });
  await assert.rejects(() => rp.price("GOLD"),
    (e) => e instanceof RadarPriceError && e.status === 0 && /fetch failed/.test(e.body));
});

test("non-JSON 200 body is a RadarPriceError, not a silent string", async () => {
  const rp = new RadarPrice({ apiKey: "k",
    fetchImpl: async () => new Response("<html>oops</html>", { status: 200 }) });
  await assert.rejects(() => rp.price("GOLD"),
    (e) => e instanceof RadarPriceError && e.status === 200 && /non-JSON/.test(e.body));
});
