// egress-fetch.test.mjs — upstream body-size cap (unbounded r.text() defect).
import test from "node:test";
import assert from "node:assert/strict";
import { fetchTextCached, setEgressRecorder, MAX_RESPONSE_BYTES } from "../egress-fetch.js";

const enc = new TextEncoder();
let seq = 0;
const url = () => `https://example.invalid/${++seq}`; // unique: no validator-cache bleed

function streamResponse(chunks, { status = 200, headers = {}, onCancel, onRead } = {}) {
  let i = 0;
  return {
    status,
    ok: status >= 200 && status < 300,
    headers: new Headers(headers),
    body: {
      getReader: () => ({
        read: async () => { onRead?.(); return i < chunks.length ? { done: false, value: chunks[i++] } : { done: true }; },
        cancel: async () => { onCancel?.(); },
      }),
    },
    text: async () => { throw new Error("text() must not be used when a stream exists"); },
  };
}

test("oversized streamed body is cancelled at the cap and never retried", async () => {
  let calls = 0, cancelled = false, recorded = 0;
  setEgressRecorder((n) => { recorded += n; });
  try {
    const chunk = enc.encode("x".repeat(1024));
    const fetchFn = async () => { calls++; return streamResponse([chunk, chunk, chunk], { onCancel: () => { cancelled = true; } }); };
    await assert.rejects(
      fetchTextCached(url(), { maxResponseBytes: 2048 }, 1, fetchFn),
      (e) => e.code === "ERR_RESPONSE_TOO_LARGE" && e.bytesRead > 2048,
    );
    assert.equal(calls, 1, "oversize must not be re-downloaded by the retry");
    assert.equal(cancelled, true, "stream must be cancelled, not drained");
    assert.ok(recorded > 2048, "partial download still counts toward egress");
  } finally { setEgressRecorder(null); }
});

test("default cap bounds a body far above MAX_RESPONSE_BYTES without materialising it", async () => {
  let cancelled = false;
  const chunk = new Uint8Array(1024 * 1024).fill(120);
  const chunks = Array.from({ length: 64 }, () => chunk); // 64 MiB offered
  const fetchFn = async () => streamResponse(chunks, { onCancel: () => { cancelled = true; } });
  await assert.rejects(
    fetchTextCached(url(), {}, 1, fetchFn),
    (e) => e.code === "ERR_RESPONSE_TOO_LARGE" && e.bytesRead <= MAX_RESPONSE_BYTES + chunk.byteLength,
  );
  assert.equal(cancelled, true);
});

test("body at/under the cap returns intact, multibyte split across chunks included", async () => {
  const full = enc.encode("héllo — سعر الذهب ✓");
  const fetchFn = async () => streamResponse([full.slice(0, 2), full.slice(2, 9), full.slice(9)]);
  assert.equal(await fetchTextCached(url(), {}, 0, fetchFn), "héllo — سعر الذهب ✓");
});

test("node-stream (async-iterable) bodies are capped and destroyed too", async () => {
  let destroyed = false;
  const fetchFn = async () => ({
    status: 200, ok: true, headers: new Headers(),
    body: {
      destroy: () => { destroyed = true; },
      async *[Symbol.asyncIterator]() { yield Buffer.alloc(3000, 120); yield Buffer.alloc(3000, 120); },
    },
    text: async () => { throw new Error("text() must not be used when a stream exists"); },
  });
  await assert.rejects(
    fetchTextCached(url(), { maxResponseBytes: 4096 }, 1, fetchFn),
    (e) => e.code === "ERR_RESPONSE_TOO_LARGE",
  );
  assert.equal(destroyed, true);
});

test("non-stream fallback still refuses an oversized text() body, no retry", async () => {
  let calls = 0;
  const fetchFn = async () => { calls++; return { status: 200, ok: true, headers: new Headers(), body: null, text: async () => "x".repeat(5000) }; };
  await assert.rejects(
    fetchTextCached(url(), { maxResponseBytes: 4096 }, 1, fetchFn),
    (e) => e.code === "ERR_RESPONSE_TOO_LARGE",
  );
  assert.equal(calls, 1);
});

test("conditional GET still works: etag cached, 304 returns cached body", async () => {
  const u = url();
  let calls = 0;
  const fetchFn = async (_u, opts) => {
    calls++;
    if (opts.headers["If-None-Match"] === '"v1"') return streamResponse([], { status: 304 });
    return streamResponse([enc.encode('{"ok":1}')], { headers: { etag: '"v1"' } });
  };
  assert.equal(await fetchTextCached(u, {}, 0, fetchFn), '{"ok":1}');
  assert.equal(await fetchTextCached(u, {}, 0, fetchFn), '{"ok":1}');
  assert.equal(calls, 2);
});

test("existing retry contract preserved: 5xx retries once, 4xx does not", async () => {
  let c5 = 0;
  const f5 = async () => { c5++; return c5 === 1 ? streamResponse([], { status: 503 }) : streamResponse([enc.encode("ok")]); };
  assert.equal(await fetchTextCached(url(), {}, 1, f5), "ok");
  assert.equal(c5, 2);
  let c4 = 0;
  const f4 = async () => { c4++; return streamResponse([], { status: 429 }); };
  await assert.rejects(fetchTextCached(url(), {}, 1, f4), /HTTP 429/);
  assert.equal(c4, 1);
});

test("maxResponseBytes cannot raise the ceiling above MAX_RESPONSE_BYTES", async () => {
  const chunk = new Uint8Array(1024 * 1024).fill(120);
  const fetchFn = async () => streamResponse(Array.from({ length: 16 }, () => chunk));
  await assert.rejects(
    fetchTextCached(url(), { maxResponseBytes: 1024 * 1024 * 1024 }, 0, fetchFn),
    (e) => e.code === "ERR_RESPONSE_TOO_LARGE" && e.bytesRead <= MAX_RESPONSE_BYTES + chunk.byteLength,
  );
});

// --- error-body disposal (undrained non-2xx body defect) ---

test("small error body is fully drained (not cancelled), HTTP error preserved, egress recorded", async () => {
  let cancelled = false, recorded = 0;
  setEgressRecorder((n) => { recorded += n; });
  try {
    const body = enc.encode('{"error":"upstream unavailable"}');
    const fetchFn = async () => streamResponse([body.slice(0, 10), body.slice(10)], {
      status: 503, onCancel: () => { cancelled = true; },
    });
    await assert.rejects(fetchTextCached(url(), {}, 0, fetchFn), (e) => e.message === "HTTP 503" && e.status === 503);
    assert.equal(cancelled, false, "fully drained body frees the socket without cancelling it");
    assert.equal(recorded, body.byteLength, "error-body bytes count toward egress");
  } finally { setEgressRecorder(null); }
});

test("oversize error body is cancelled at the 64 KiB drain cap, not downloaded whole", async () => {
  let cancelled = false, reads = 0, recorded = 0;
  setEgressRecorder((n) => { recorded += n; });
  try {
    const chunk = new Uint8Array(16 * 1024).fill(120);
    const fetchFn = async () => streamResponse(Array.from({ length: 16 }, () => chunk), { // 256 KiB offered
      status: 500, onCancel: () => { cancelled = true; }, onRead: () => { reads++; },
    });
    await assert.rejects(fetchTextCached(url(), {}, 0, fetchFn), /HTTP 500/);
    assert.equal(cancelled, true, "oversize error body must be cancelled");
    assert.ok(reads <= 6, `reading must stop at the cap, got ${reads} reads of 16`);
    assert.ok(recorded > 64 * 1024 && recorded <= 64 * 1024 + chunk.byteLength,
      `egress recorded is bytes actually read, got ${recorded}`);
  } finally { setEgressRecorder(null); }
});

test("retry semantics unchanged with error bodies: 5xx retries once, 4xx does not", async () => {
  let recorded = 0;
  setEgressRecorder((n) => { recorded += n; });
  try {
    const errBody = enc.encode("bad gateway");
    let c5 = 0;
    const f5 = async () => { c5++; return c5 === 1 ? streamResponse([errBody], { status: 502 }) : streamResponse([enc.encode("ok")]); };
    assert.equal(await fetchTextCached(url(), {}, 1, f5), "ok");
    assert.equal(c5, 2);
    assert.equal(recorded, errBody.byteLength + 2, "both the error body and the success body are recorded");
    let c4 = 0;
    const f4 = async () => { c4++; return streamResponse([enc.encode("slow down")], { status: 429 }); };
    await assert.rejects(fetchTextCached(url(), {}, 1, f4), /HTTP 429/);
    assert.equal(c4, 1);
  } finally { setEgressRecorder(null); }
});

test("slow-drip error body is cancelled at the drain deadline and does not delay the throw", async () => {
  let cancelled = false, recorded = 0;
  setEgressRecorder((n) => { recorded += n; });
  try {
    const fetchFn = async () => ({
      status: 503, ok: false, headers: new Headers(),
      body: {
        getReader: () => {
          let first = true;
          return {
            read: () => {
              if (first) { first = false; return Promise.resolve({ done: false, value: enc.encode("x".repeat(100)) }); }
              return new Promise(() => {}); // stalls forever
            },
            cancel: async () => { cancelled = true; },
          };
        },
      },
      text: async () => { throw new Error("text() must not be used when a stream exists"); },
    });
    const t0 = Date.now();
    await assert.rejects(fetchTextCached(url(), {}, 0, fetchFn), /HTTP 503/);
    assert.ok(Date.now() - t0 < 2000, "drain deadline must bound the delay");
    assert.equal(cancelled, true, "stalled error body must be cancelled");
    assert.equal(recorded, 100, "bytes read before the stall are recorded");
  } finally { setEgressRecorder(null); }
});

test("disposal failures never mask the HTTP error (read rejects, cancel throws)", async () => {
  const readFails = async () => ({
    status: 500, ok: false, headers: new Headers(),
    body: { getReader: () => ({ read: async () => { throw new Error("socket reset"); }, cancel: async () => {} }) },
    text: async () => { throw new Error("text() must not be used when a stream exists"); },
  });
  await assert.rejects(fetchTextCached(url(), {}, 0, readFails), (e) => e.message === "HTTP 500" && e.status === 500);
  const chunk = new Uint8Array(32 * 1024).fill(120);
  const cancelThrows = async () => streamResponse([chunk, chunk, chunk], {
    status: 500, onCancel: () => { throw new Error("cancel blew up"); },
  });
  await assert.rejects(fetchTextCached(url(), {}, 0, cancelThrows), (e) => e.message === "HTTP 500" && e.status === 500);
});

test("node-stream (async-iterable) error body is capped and destroyed too", async () => {
  let destroyed = false, recorded = 0;
  setEgressRecorder((n) => { recorded += n; });
  try {
    const fetchFn = async () => ({
      status: 502, ok: false, headers: new Headers(),
      body: {
        destroy: () => { destroyed = true; },
        async *[Symbol.asyncIterator]() { for (let i = 0; i < 8; i++) yield Buffer.alloc(40 * 1024, 120); },
      },
      text: async () => { throw new Error("text() must not be used when a stream exists"); },
    });
    await assert.rejects(fetchTextCached(url(), {}, 0, fetchFn), /HTTP 502/);
    assert.equal(destroyed, true);
    assert.ok(recorded > 64 * 1024 && recorded <= 64 * 1024 + 40 * 1024, `recorded ${recorded}`);
  } finally { setEgressRecorder(null); }
});

test("non-stream error body: text() is never called, cancel handle is used, HTTP error preserved", async () => {
  let recorded = 0;
  setEgressRecorder((n) => { recorded += n; });
  try {
    const noBody = async () => ({
      status: 500, ok: false, headers: new Headers(), body: null,
      text: async () => { throw new Error("text() must not materialise an error body"); },
    });
    await assert.rejects(fetchTextCached(url(), {}, 0, noBody), /HTTP 500/);
    let cancelled = false;
    const cancelOnly = async () => ({
      status: 500, ok: false, headers: new Headers(),
      body: { cancel: async () => { cancelled = true; } },
      text: async () => { throw new Error("text() must not materialise an error body"); },
    });
    await assert.rejects(fetchTextCached(url(), {}, 0, cancelOnly), /HTTP 500/);
    assert.equal(cancelled, true);
    assert.equal(recorded, 0, "nothing was read, so nothing is recorded");
  } finally { setEgressRecorder(null); }
});

test("304 without a cached body: HTTP 304, body drained, egress recorded, never retried", async () => {
  let calls = 0, recorded = 0;
  setEgressRecorder((n) => { recorded += n; });
  try {
    const body = enc.encode("not modified?");
    const fetchFn = async (_u, opts) => {
      calls++;
      assert.equal(opts.headers["If-None-Match"], undefined, "no validator was sent, so the 304 is unsolicited");
      return streamResponse([body], { status: 304 });
    };
    await assert.rejects(fetchTextCached(url(), {}, 1, fetchFn), (e) => e.message === "HTTP 304" && e.status === 304);
    assert.equal(calls, 1, "retrying would resend the same unconditional request");
    assert.equal(recorded, body.byteLength);
  } finally { setEgressRecorder(null); }
});

test("304 with a cached body drains any junk body and still returns the cache", async () => {
  const u = url();
  let recorded = 0;
  setEgressRecorder((n) => { recorded += n; });
  try {
    let calls = 0;
    const fetchFn = async (_u, opts) => {
      calls++;
      if (opts.headers["If-None-Match"] === '"v2"') return streamResponse([enc.encode("junk")], { status: 304 });
      return streamResponse([enc.encode('{"ok":2}')], { headers: { etag: '"v2"' } });
    };
    assert.equal(await fetchTextCached(u, {}, 0, fetchFn), '{"ok":2}');
    const afterFirst = recorded;
    assert.equal(await fetchTextCached(u, {}, 0, fetchFn), '{"ok":2}');
    assert.equal(calls, 2);
    assert.equal(recorded - afterFirst, 512 + 4, "headers estimate plus junk bytes actually read");
  } finally { setEgressRecorder(null); }
});
