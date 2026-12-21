// egress-fetch.test.mjs — upstream body-size cap (unbounded r.text() defect).
import test from "node:test";
import assert from "node:assert/strict";
import { fetchTextCached, setEgressRecorder, MAX_RESPONSE_BYTES } from "../egress-fetch.js";

const enc = new TextEncoder();
let seq = 0;
const url = () => `https://example.invalid/${++seq}`; // unique: no validator-cache bleed

function streamResponse(chunks, { status = 200, headers = {}, onCancel } = {}) {
  let i = 0;
  return {
    status,
    ok: status >= 200 && status < 300,
    headers: new Headers(headers),
    body: {
      getReader: () => ({
        read: async () => (i < chunks.length ? { done: false, value: chunks[i++] } : { done: true }),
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
