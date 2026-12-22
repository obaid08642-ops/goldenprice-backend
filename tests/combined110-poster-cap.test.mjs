import test from "node:test";
import assert from "node:assert/strict";
import { videoStorageConfig, uploadVideoAssets, POSTER_MAX_BYTES } from "../video-storage.js";

const SHA = "0123456789abcdef";
const kvEnv = { CF_ACCOUNT_ID: "acct", CF_API_TOKEN: "tok", CF_KV_NAMESPACE_ID: "ns1" };
const r2Env = { ...kvEnv, CF_R2_BUCKET: "b", VIDEO_PUBLIC_BASE_URL: "https://video.example.org" };
const mock = () => { const calls = []; const fn = async (url, opts = {}) => { calls.push({ url, opts }); return { ok: true, status: 200 }; }; fn.calls = calls; return fn; };

test("poster cap constant matches the 2 MiB caller policy", () => {
  assert.equal(POSTER_MAX_BYTES, 2 * 1024 * 1024);
});

test("oversized poster is dropped before any PUT, video still uploads (KV)", async () => {
  const fetchImpl = mock();
  const up = await uploadVideoAssets(videoStorageConfig(kvEnv),
    { buf: Buffer.alloc(100), posterBuf: Buffer.alloc(POSTER_MAX_BYTES + 1), sha: SHA }, { fetchImpl });
  assert.equal(up.posterUrl, null);
  assert.equal(fetchImpl.calls.length, 1);
  assert.match(fetchImpl.calls[0].url, /video%2F/);
});

test("oversized poster is dropped in R2 mode too (no unbounded object)", async () => {
  const fetchImpl = mock();
  const up = await uploadVideoAssets(videoStorageConfig(r2Env),
    { buf: Buffer.alloc(100), posterBuf: Buffer.alloc(30 * 1024 * 1024), sha: SHA }, { fetchImpl });
  assert.equal(up.posterUrl, null);
  assert.equal(fetchImpl.calls.length, 1);
});

test("poster exactly at cap still uploads", async () => {
  const fetchImpl = mock();
  const up = await uploadVideoAssets(videoStorageConfig(kvEnv),
    { buf: Buffer.alloc(100), posterBuf: Buffer.alloc(POSTER_MAX_BYTES), sha: SHA }, { fetchImpl });
  assert.equal(up.posterUrl, `/api/video/latest.jpg?v=${SHA}`);
  assert.equal(fetchImpl.calls.length, 2);
});
