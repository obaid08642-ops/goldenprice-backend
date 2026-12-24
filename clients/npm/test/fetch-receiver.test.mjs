import { test } from "node:test";
import assert from "node:assert/strict";
import { RadarPrice } from "../src/index.js";

// Native fetch in browsers (and Workers) checks its receiver: stored
// unbound on the client and called as this.fetch(...) it throws
// TypeError "Illegal invocation" before any network activity, because
// `this` is the RadarPrice instance, not window/globalThis. Node's
// fetch performs no receiver check, so the rest of this suite (which
// always injects arrow-function mocks) never saw it. This fake models
// the browser contract: it only accepts globalThis as receiver.
function receiverEnforcingFetch(capture) {
  return function (url, opts) {
    if (this !== globalThis)
      throw new TypeError("Failed to execute 'fetch' on 'Window': Illegal invocation");
    capture.url = String(url);
    capture.headers = opts.headers;
    return Promise.resolve(new Response(JSON.stringify({ ok: true }), { status: 200 }));
  };
}

test("default global fetch is called with globalThis as receiver (browser contract)", async () => {
  const capture = {};
  const original = globalThis.fetch;
  globalThis.fetch = receiverEnforcingFetch(capture);
  try {
    const rp = new RadarPrice({ apiKey: "k1" });
    assert.deepEqual(await rp.price("GOLD"), { ok: true });
  } finally {
    globalThis.fetch = original;
  }
  assert.equal(capture.url, "https://radarprice.org/v1/price/GOLD");
  assert.equal(capture.headers["x-api-key"], "k1");
});

test("caller-passed unbound native-like fetchImpl also works", async () => {
  const capture = {};
  const rp = new RadarPrice({ fetchImpl: receiverEnforcingFetch(capture) });
  assert.deepEqual(await rp.plans(), { ok: true });
  assert.equal(capture.url, "https://radarprice.org/v1/plans");
});

test("non-function fetchImpl is rejected in the constructor", () => {
  for (const fetchImpl of ["fetch", 42, {}]) {
    assert.throws(() => new RadarPrice({ fetchImpl }), TypeError, `fetchImpl=${typeof fetchImpl}`);
  }
});
