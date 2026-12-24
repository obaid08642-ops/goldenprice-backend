import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  videoStorageConfig, videoKeys, uploadVideoAssets,
  fetchStoredVideoAsset, deleteVideoAssets, KV_MAX_VALUE_BYTES,
} from "../video-storage.js";

const SHA = "0123456789abcdef";
const kvEnv = { CF_ACCOUNT_ID: "acct", CF_API_TOKEN: "tok", CF_KV_NAMESPACE_ID: "ns1" };
const r2Env = { ...kvEnv, CF_R2_BUCKET: "radarprice-video", VIDEO_PUBLIC_BASE_URL: "https://video.radarprice.org/" };

function mockFetch(handler) {
  const calls = [];
  const fn = async (url, opts = {}) => { calls.push({ url, opts }); return handler(url, opts); };
  fn.calls = calls;
  return fn;
}
const okRes = (body) => ({ ok: true, status: 200, arrayBuffer: async () => body });

test("config: unconfigured without account/token; KV interim; R2 wins when both set", () => {
  assert.equal(videoStorageConfig({}).mode, null);
  assert.equal(videoStorageConfig({ CF_ACCOUNT_ID: "a" }).mode, null);
  assert.equal(videoStorageConfig(kvEnv).mode, "kv");
  assert.equal(videoStorageConfig(r2Env).mode, "r2");
  assert.equal(videoStorageConfig(r2Env).publicBase, "https://video.radarprice.org");
  // R2 bucket without a public base falls back to KV, never to the DB.
  assert.equal(videoStorageConfig({ ...kvEnv, CF_R2_BUCKET: "b" }).mode, "kv");
});

test("keys are sha-versioned and reject junk shas", () => {
  assert.deepEqual(videoKeys(SHA), { mp4: `video/${SHA}.mp4`, poster: `poster/${SHA}.jpg` });
  assert.throws(() => videoKeys("../etc/passwd"));
  assert.throws(() => videoKeys(""));
});

test("KV upload: raw PUTs to namespace values, backend-relative URLs back", async () => {
  const fetchImpl = mockFetch(() => okRes());
  const up = await uploadVideoAssets(videoStorageConfig(kvEnv),
    { buf: Buffer.alloc(1700000), posterBuf: Buffer.alloc(1000), sha: SHA }, { fetchImpl });
  assert.equal(up.storage, "cloudflare-kv");
  assert.equal(up.videoUrl, `/api/video/latest.mp4?v=${SHA}`);
  assert.equal(up.posterUrl, `/api/video/latest.jpg?v=${SHA}`);
  assert.equal(fetchImpl.calls.length, 2);
  assert.match(fetchImpl.calls[0].url, /\/accounts\/acct\/storage\/kv\/namespaces\/ns1\/values\/video%2F0123456789abcdef\.mp4$/);
  assert.equal(fetchImpl.calls[0].opts.method, "PUT");
  assert.equal(fetchImpl.calls[0].opts.headers.Authorization, "Bearer tok");
  assert.equal(fetchImpl.calls[0].opts.headers["Content-Type"], "video/mp4");
});

test("R2 upload: object PUTs, absolute public URLs back", async () => {
  const fetchImpl = mockFetch(() => okRes());
  const up = await uploadVideoAssets(videoStorageConfig(r2Env),
    { buf: Buffer.alloc(10), posterBuf: null, sha: SHA }, { fetchImpl });
  assert.equal(up.storage, "cloudflare-r2");
  assert.equal(up.videoUrl, `https://video.radarprice.org/video/${SHA}.mp4`);
  assert.equal(up.posterUrl, null);
  assert.match(fetchImpl.calls[0].url, /\/accounts\/acct\/r2\/buckets\/radarprice-video\/objects\/video\/0123456789abcdef\.mp4$/);
});

test("upload refuses when unconfigured, empty, or over the KV 25 MiB cap", async () => {
  await assert.rejects(uploadVideoAssets(videoStorageConfig({}), { buf: Buffer.alloc(1), sha: SHA }),
    (e) => e.code === "video_storage_not_configured");
  await assert.rejects(uploadVideoAssets(videoStorageConfig(kvEnv), { buf: Buffer.alloc(0), sha: SHA }),
    (e) => e.code === "video_empty");
  await assert.rejects(uploadVideoAssets(videoStorageConfig(kvEnv), { buf: Buffer.alloc(KV_MAX_VALUE_BYTES + 1), sha: SHA }),
    (e) => e.code === "video_too_large_for_kv");
  const fail = mockFetch(() => ({ ok: false, status: 403 }));
  await assert.rejects(uploadVideoAssets(videoStorageConfig(kvEnv), { buf: Buffer.alloc(1), sha: SHA }, { fetchImpl: fail }),
    (e) => e.code === "video_storage_upload_failed" && e.status === 403 && !String(e.message).includes("tok"));
});

test("KV read returns bytes, 404 -> null, R2 mode never proxies", async () => {
  const body = Buffer.from("mp4bytes");
  const fetchImpl = mockFetch(() => okRes(body));
  const got = await fetchStoredVideoAsset(videoStorageConfig(kvEnv), "mp4", SHA, { fetchImpl });
  assert.deepEqual(got, body);
  const nf = mockFetch(() => ({ ok: false, status: 404 }));
  assert.equal(await fetchStoredVideoAsset(videoStorageConfig(kvEnv), "poster", SHA, { fetchImpl: nf }), null);
  assert.equal(await fetchStoredVideoAsset(videoStorageConfig(r2Env), "mp4", SHA, { fetchImpl }), null);
});

test("prune deletes both keys and never throws", async () => {
  const fetchImpl = mockFetch(() => okRes());
  assert.equal(await deleteVideoAssets(videoStorageConfig(kvEnv), SHA, { fetchImpl }), true);
  assert.equal(fetchImpl.calls.length, 2);
  assert.ok(fetchImpl.calls.every((c) => c.opts.method === "DELETE"));
  const boom = mockFetch(() => { throw new Error("down"); });
  // Best-effort: never throws (publish must not block on prune), but the
  // result is honest — a delete that never landed is false, not true.
  assert.equal(await deleteVideoAssets(videoStorageConfig(kvEnv), SHA, { fetchImpl: boom }), false);
});

test("poster PUT failure is best-effort: video still publishes, posterUrl null", async () => {
  // MP4 PUT succeeds, poster PUT is rejected — the stored video must not
  // be orphaned by failing the whole publish over its poster.
  const fetchImpl = mockFetch((url) =>
    url.includes("poster") ? { ok: false, status: 500 } : okRes());
  const up = await uploadVideoAssets(videoStorageConfig(kvEnv),
    { buf: Buffer.alloc(100), posterBuf: Buffer.alloc(100), sha: SHA }, { fetchImpl });
  assert.equal(up.videoUrl, `/api/video/latest.mp4?v=${SHA}`);
  assert.equal(up.posterUrl, null);
  assert.equal(fetchImpl.calls.length, 2);
  // A thrown poster PUT (network) is likewise non-fatal.
  const throwing = mockFetch((url) => {
    if (url.includes("poster")) throw new Error("down");
    return okRes();
  });
  const up2 = await uploadVideoAssets(videoStorageConfig(r2Env),
    { buf: Buffer.alloc(100), posterBuf: Buffer.alloc(100), sha: SHA }, { fetchImpl: throwing });
  assert.equal(up2.videoUrl, `https://video.radarprice.org/video/${SHA}.mp4`);
  assert.equal(up2.posterUrl, null);
});

test("prune: 500 -> false (both keys still attempted), 404 -> true", async () => {
  const fail = mockFetch(() => ({ ok: false, status: 500 }));
  assert.equal(await deleteVideoAssets(videoStorageConfig(kvEnv), SHA, { fetchImpl: fail }), false);
  assert.equal(fail.calls.length, 2);
  // Already gone is the prune's goal state.
  const gone = mockFetch(() => ({ ok: false, status: 404 }));
  assert.equal(await deleteVideoAssets(videoStorageConfig(kvEnv), SHA, { fetchImpl: gone }), true);
  assert.equal(gone.calls.length, 2);
  // One key failing fails the prune even when the other deletes cleanly.
  const mixed = mockFetch((url) => (url.includes("poster") ? { ok: false, status: 403 } : okRes()));
  assert.equal(await deleteVideoAssets(videoStorageConfig(kvEnv), SHA, { fetchImpl: mixed }), false);
});

// Negative check (owner order 2026-12-12): no code path writes video
// bytes into the database anymore. Legacy BYTEA may only be read by the
// one-time migration / transitional serving and set to NULL.
test("server.js never writes BYTEA video bytes", () => {
  const src = readFileSync(new URL("../server.js", import.meta.url), "utf8");
  assert.ok(!/INSERT INTO video_posts[^`]*\bmp4\b/.test(src), "insert must be metadata-only");
  assert.ok(!/\bmp4\s*=\s*\$\{/.test(src), "no mp4 = ${buf} writes");
  assert.ok(!/\bposter\s*=\s*\$\{/.test(src), "no poster = ${buf} writes");
  assert.match(src, /video_url/);
  assert.match(src, /\/api\/admin\/video-migrate/);
});
