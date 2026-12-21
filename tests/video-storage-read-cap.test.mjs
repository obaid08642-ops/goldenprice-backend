// video-storage-read-cap.test.mjs — the KV proxy read cap must bound the
// bytes actually pulled, for every fetch body shape. Before: readCapped
// only streamed when body.getReader existed; a node-fetch-shaped body
// (async-iterable, no getReader — node-fetch is this repo's fetch in
// server.js) fell through to arrayBuffer(), loading the ENTIRE object
// before the 25 MiB comparison. A declared Content-Length over the cap
// was also ignored, downloading up to the cap before rejecting.
// Run: node --test tests/video-storage-read-cap.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { fetchStoredVideoAsset, KV_MAX_VALUE_BYTES } from "../video-storage.js";

const cfg = { mode: "kv", accountId: "a", token: "t", namespaceId: "n" };
const SHA = "abcdef12";
const MiB = 1024 * 1024;

test("async-iterable (node-fetch shape) oversize body is cut at the cap, not loaded whole", async () => {
  let produced = 0, returned = false;
  const chunk = Buffer.alloc(MiB, 7);
  const body = {
    [Symbol.asyncIterator]() {
      return {
        async next() {
          if (produced >= 60 * MiB) return { done: true };
          produced += chunk.length;
          return { done: false, value: chunk };
        },
        async return() { returned = true; return { done: true }; },
      };
    },
  };
  // Faithful node-fetch semantics: arrayBuffer() drains the whole stream.
  const res = {
    status: 200, ok: true, body,
    arrayBuffer: async () => {
      const parts = [];
      for await (const c of body) parts.push(c);
      return Buffer.concat(parts);
    },
  };
  await assert.rejects(
    fetchStoredVideoAsset(cfg, "mp4", SHA, { fetchImpl: async () => res }),
    (e) => e.code === "video_storage_too_large",
  );
  assert.equal(returned, true, "upstream iterator must be closed on cap breach");
  assert.ok(produced <= KV_MAX_VALUE_BYTES + 2 * MiB,
    `produced ${produced / MiB} MiB, expected <= ${(KV_MAX_VALUE_BYTES / MiB) + 2} MiB (cap + in-flight)`);
});

test("declared Content-Length over the cap rejects before reading any body bytes", async () => {
  let reads = 0, cancelled = false;
  const res = {
    status: 200, ok: true,
    headers: { get: (n) => n.toLowerCase() === "content-length" ? String(KV_MAX_VALUE_BYTES + 1) : null },
    body: {
      getReader: () => ({
        read: async () => { reads += 1; return { done: false, value: new Uint8Array(MiB) }; },
        cancel: async () => { cancelled = true; },
      }),
      cancel: async () => { cancelled = true; },
    },
  };
  await assert.rejects(
    fetchStoredVideoAsset(cfg, "mp4", SHA, { fetchImpl: async () => res }),
    (e) => e.code === "video_storage_too_large",
  );
  assert.equal(reads, 0, "no body bytes may be pulled when the declared length already breaches the cap");
  assert.equal(cancelled, true, "declared-oversize body must be cancelled, not left downloading");
});

test("under-cap bodies pass byte-identical in every shape", async () => {
  const data = Buffer.from("mp4-bytes");
  const iterable = {
    status: 200, ok: true,
    body: { async *[Symbol.asyncIterator]() { yield data.subarray(0, 4); yield data.subarray(4); } },
    arrayBuffer: async () => data,
  };
  assert.deepEqual(await fetchStoredVideoAsset(cfg, "mp4", SHA, { fetchImpl: async () => iterable }), data);
  // Null-body / arrayBuffer-only shape (existing test doubles, empty 200s).
  const noBody = { status: 200, ok: true, arrayBuffer: async () => data };
  assert.deepEqual(await fetchStoredVideoAsset(cfg, "poster", SHA, { fetchImpl: async () => noBody }), data);
  // Reader shape with a truthful under-cap Content-Length.
  let i = 0;
  const readerRes = {
    status: 200, ok: true,
    headers: { get: (n) => n.toLowerCase() === "content-length" ? String(data.length) : null },
    body: { getReader: () => ({ read: async () => i++ === 0 ? { done: false, value: data } : { done: true }, cancel: async () => {} }) },
  };
  assert.deepEqual(await fetchStoredVideoAsset(cfg, "mp4", SHA, { fetchImpl: async () => readerRes }), data);
});
