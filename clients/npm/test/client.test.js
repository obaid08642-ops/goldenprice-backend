import { test } from "node:test";
import assert from "node:assert/strict";
import { RadarPrice, RadarPriceError } from "../src/index.js";

function mockFetch(capture, { status = 200, body = { ok: true } } = {}) {
  return async (url, opts) => {
    capture.url = String(url); capture.headers = opts.headers;
    return { ok: status < 300, status, text: async () => JSON.stringify(body) };
  };
}
test("sends x-api-key and hits price path", async () => {
  const c = {}; const rp = new RadarPrice({ apiKey: "k1", fetchImpl: mockFetch(c) });
  assert.deepEqual(await rp.price("GOLD"), { ok: true });
  assert.equal(c.url, "https://radarprice.org/v1/price/GOLD");
  assert.equal(c.headers["x-api-key"], "k1");
});
test("plans works without key; chart params encoded", async () => {
  const c = {}; const rp = new RadarPrice({ fetchImpl: mockFetch(c) });
  await rp.plans(); assert.equal(c.headers["x-api-key"], undefined);
  await rp.chart("BTC", { days: 30, points: 100 });
  assert.equal(c.url, "https://radarprice.org/v1/chart/BTC?days=30&points=100");
});
test("local uppercases country; errors carry status", async () => {
  const c = {}; const rp = new RadarPrice({ apiKey: "k", fetchImpl: mockFetch(c) });
  await rp.local("eg"); assert.ok(c.url.endsWith("/v1/local/EG"));
  const bad = new RadarPrice({ fetchImpl: mockFetch({}, { status: 401, body: { error: "missing or invalid x-api-key" } }) });
  await assert.rejects(() => bad.overview(), (e) => e instanceof RadarPriceError && e.status === 401);
});

test("currencies + localHistory paths/params", async () => {
  const c = {}; const rp = new RadarPrice({ apiKey: "k", fetchImpl: mockFetch(c) });
  await rp.currencies(); assert.ok(c.url.endsWith("/v1/currencies"));
  await rp.localHistory("eg", { series: "fuel", field: "petrol95", since: "2026-12-01", limit: 50 });
  assert.equal(c.url, "https://radarprice.org/v1/local/EG/history?series=fuel&field=petrol95&since=2026-12-01&limit=50");
});
