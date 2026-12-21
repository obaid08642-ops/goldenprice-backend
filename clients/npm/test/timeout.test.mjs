import { test } from "node:test";
import assert from "node:assert/strict";
import { RadarPrice, RadarPriceError } from "../src/index.js";

// Real Response/ReadableStream mocks: the old client consumed res.text()
// with no byte cap, so a hostile/broken endpoint could force unbounded
// memory growth inside the timeout window.
function streamedResponse({ chunkBytes = 256, chunks = 256, status = 200 } = {}) {
  const state = { pulledBytes: 0, cancelled: false };
  let sent = 0;
  const body = new ReadableStream({
    pull(controller) {
      if (sent >= chunks) { controller.close(); return; }
      sent += 1;
      state.pulledBytes += chunkBytes;
      controller.enqueue(new Uint8Array(chunkBytes).fill(0x61)); // "a…"
    },
    cancel() { state.cancelled = true; },
  });
  return { res: new Response(body, { status }), state, totalBytes: chunkBytes * chunks };
}

test("default response cap is finite and bounded", () => {
  const rp = new RadarPrice({ fetchImpl: async () => { throw new Error("unused"); } });
  assert.equal(rp.maxResponseBytes, 10 * 1024 * 1024);
  assert.equal(rp.timeoutMs, 15000);
});

test("streamed body over maxResponseBytes is rejected and reader cancelled early", async () => {
  const { res, state, totalBytes } = streamedResponse(); // 64 KiB total
  const rp = new RadarPrice({ maxResponseBytes: 1024, fetchImpl: async () => res });
  await assert.rejects(
    () => rp.overview(),
    (e) => e.code === "ERR_RESPONSE_TOO_LARGE" && e.maxResponseBytes === 1024,
  );
  assert.equal(state.cancelled, true);
  assert.ok(state.pulledBytes < totalBytes, `pulled ${state.pulledBytes} of ${totalBytes}`);
  // Cap + the chunk crossing it + one prefetched chunk (stream high-water mark).
  assert.ok(state.pulledBytes <= 1024 + 2 * 256, `pulled ${state.pulledBytes}, cap 1024 + slack`);
});

test("configurable cap: same body passes with a larger cap; split multi-byte chars decode", async () => {
  const payload = new TextEncoder().encode(JSON.stringify({ note: "€".repeat(600) }));
  const makeRes = () => new Response(new ReadableStream({
    start(controller) {
      // Split inside a 3-byte € sequence on purpose.
      controller.enqueue(payload.slice(0, 11));
      controller.enqueue(payload.slice(11));
      controller.close();
    },
  }), { status: 200 });
  const small = new RadarPrice({ maxResponseBytes: 1024, fetchImpl: async () => makeRes() });
  await assert.rejects(() => small.overview(), (e) => e.code === "ERR_RESPONSE_TOO_LARGE");
  const large = new RadarPrice({ maxResponseBytes: 8192, fetchImpl: async () => makeRes() });
  assert.deepEqual(await large.overview(), { note: "€".repeat(600) });
});

test("text()-only fallback response over cap is rejected", async () => {
  const rp = new RadarPrice({
    maxResponseBytes: 16,
    fetchImpl: async () => ({ ok: true, status: 200, text: async () => "x".repeat(100) }),
  });
  await assert.rejects(() => rp.plans(), (e) => e.code === "ERR_RESPONSE_TOO_LARGE");
});

test("error status with streamed body still throws RadarPriceError", async () => {
  const rp = new RadarPrice({
    fetchImpl: async () => new Response(JSON.stringify({ error: "nope" }), { status: 401 }),
  });
  await assert.rejects(
    () => rp.overview(),
    (e) => e instanceof RadarPriceError && e.status === 401 && e.body.error === "nope",
  );
});

test("timeout rejects even when fetchImpl ignores the abort signal", { timeout: 3000 }, async () => {
  let seenSignal;
  const rp = new RadarPrice({
    timeoutMs: 30,
    fetchImpl: (url, opts) => { seenSignal = opts.signal; return new Promise(() => {}); },
  });
  const started = Date.now();
  await assert.rejects(
    () => rp.price("GOLD"),
    (e) => e.name === "AbortError" && /timed out/i.test(e.message),
  );
  assert.ok(Date.now() - started < 2000, "must reject near timeoutMs, not hang");
  assert.equal(seenSignal.aborted, true);
});

test("timeout covers a stalled body read, not just response headers", { timeout: 3000 }, async () => {
  const rp = new RadarPrice({
    timeoutMs: 30,
    fetchImpl: async () => new Response(new ReadableStream({ pull() {} }), { status: 200 }),
  });
  await assert.rejects(
    () => rp.overview(),
    (e) => e.name === "AbortError" && /timed out/i.test(e.message),
  );
});

test("invalid timeoutMs / maxResponseBytes are rejected in the constructor", () => {
  const fetchImpl = async () => { throw new Error("unused"); };
  for (const timeoutMs of [0, -1, NaN, Infinity, "15000"]) {
    assert.throws(() => new RadarPrice({ timeoutMs, fetchImpl }), RangeError, `timeoutMs=${timeoutMs}`);
  }
  for (const maxResponseBytes of [0, -1, NaN, Infinity, 1.5, "1024"]) {
    assert.throws(
      () => new RadarPrice({ maxResponseBytes, fetchImpl }), RangeError,
      `maxResponseBytes=${maxResponseBytes}`,
    );
  }
});

test("caller signal: pre-aborted rejects without calling fetch", async () => {
  let calls = 0;
  const rp = new RadarPrice({ fetchImpl: async () => { calls += 1; return new Response("{}"); } });
  const ctrl = new AbortController();
  ctrl.abort();
  await assert.rejects(() => rp.price("GOLD", { signal: ctrl.signal }), (e) => e.name === "AbortError");
  assert.equal(calls, 0);
});

test("caller signal: abort mid-flight rejects even if fetchImpl ignores signals", { timeout: 3000 }, async () => {
  const rp = new RadarPrice({ timeoutMs: 60000, fetchImpl: () => new Promise(() => {}) });
  const ctrl = new AbortController();
  const pending = rp.chart("BTC", { days: 30, signal: ctrl.signal });
  setTimeout(() => ctrl.abort(), 20);
  await assert.rejects(pending, (e) => e.name === "AbortError");
});

test("caller signal is not leaked into query params", async () => {
  let seenUrl;
  const rp = new RadarPrice({
    fetchImpl: async (url) => { seenUrl = String(url); return new Response(JSON.stringify({ ok: true })); },
  });
  const ctrl = new AbortController();
  assert.deepEqual(await rp.localHistory("eg", { series: "fuel", signal: ctrl.signal }), { ok: true });
  assert.equal(seenUrl, "https://radarprice.org/v1/local/EG/history?series=fuel");
});
