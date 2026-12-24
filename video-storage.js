// video-storage.js — daily-video bytes live on Cloudflare, never in Neon.
//
// Owner order 2026-12-12: the daily MP4 (~1.7 MB) must NOT be stored in
// the database (Neon free public-network transfer hit 100% because the
// BYTEA file was pulled out of Postgres on origin fills). The DB keeps
// metadata only: date, sha, video URL, poster URL, size, publishedAt.
//
// Two Cloudflare backends, chosen by env (R2 wins when both are set):
//   1. R2 (preferred long-term): objects uploaded via the Cloudflare REST
//      API, served from a public base URL (custom domain or r2.dev), so
//      viewers never touch Render or Neon. Needs R2 enabled on the
//      account (dashboard + payment method; free tier 10 GB, egress $0).
//   2. Workers KV (interim, no billing surface): values up to 25 MiB
//      (the episode is ~1.7 MB), free plan 1,000 writes/day and
//      100,000 reads/day — we write 2 keys/day and read once per sha
//      per process (in-memory cache in server.js), then serve
//      Range/ETag from memory. KV has no public URL, so the backend
//      proxies; Neon egress for video is still zero.
//
// Env (set on Render, never in chat or git):
//   CF_ACCOUNT_ID, CF_API_TOKEN            (both modes)
//   CF_KV_NAMESPACE_ID                     (KV mode)
//   CF_R2_BUCKET, VIDEO_PUBLIC_BASE_URL    (R2 mode, e.g. https://video.radarprice.org)

export const KV_MAX_VALUE_BYTES = 25 * 1024 * 1024; // Workers KV value cap
// Poster ceiling, matching the 2 MiB policy the publish callers already
// apply. Enforced here too because the legacy-DB migration path passes
// its poster uncapped: an oversized poster must never reach KV (over the
// 25 MiB value cap it would fail AFTER the mp4 PUT, leaving partial
// state) nor land as an unbounded R2 object.
export const POSTER_MAX_BYTES = 2 * 1024 * 1024;

const CF_API = "https://api.cloudflare.com/client/v4";

export function videoStorageConfig(env = process.env) {
  const accountId = String(env.CF_ACCOUNT_ID || "").trim();
  const token = String(env.CF_API_TOKEN || "").trim();
  const namespaceId = String(env.CF_KV_NAMESPACE_ID || "").trim();
  const bucket = String(env.CF_R2_BUCKET || "").trim();
  const publicBase = String(env.VIDEO_PUBLIC_BASE_URL || "").trim().replace(/\/+$/, "");
  if (!accountId || !token) return { mode: null, accountId, token, namespaceId, bucket, publicBase };
  if (bucket && /^https:\/\/[^/]+/.test(publicBase))
    return { mode: "r2", accountId, token, namespaceId, bucket, publicBase };
  if (namespaceId) return { mode: "kv", accountId, token, namespaceId, bucket, publicBase };
  return { mode: null, accountId, token, namespaceId, bucket, publicBase };
}

export function videoKeys(sha) {
  if (!/^[a-f0-9]{8,64}$/i.test(String(sha || ""))) throw new Error("invalid video sha");
  return { mp4: `video/${sha}.mp4`, poster: `poster/${sha}.jpg` };
}

export function isAbsoluteHttpUrl(u) {
  return /^https?:\/\//i.test(String(u || ""));
}

function storageError(code, status) {
  const e = new Error(code);
  e.code = code;
  if (status) e.status = status;
  return e;
}

async function cfCall(cfg, method, path, { body, contentType, fetchImpl } = {}) {
  const doFetch = fetchImpl || fetch;
  const res = await doFetch(`${CF_API}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${cfg.token}`,
      ...(body ? { "Content-Type": contentType || "application/octet-stream" } : {}),
    },
    body,
    signal: typeof AbortSignal !== "undefined" && AbortSignal.timeout ? AbortSignal.timeout(30000) : undefined,
  });
  return res;
}

function kvPath(cfg, key) {
  return `/accounts/${cfg.accountId}/storage/kv/namespaces/${cfg.namespaceId}/values/${encodeURIComponent(key)}`;
}
function r2Path(cfg, key) {
  return `/accounts/${cfg.accountId}/r2/buckets/${cfg.bucket}/objects/${key.split("/").map(encodeURIComponent).join("/")}`;
}
function objectPath(cfg, key) {
  return cfg.mode === "r2" ? r2Path(cfg, key) : kvPath(cfg, key);
}

// Error/success bodies we never read must not keep downloading or pin the
// socket: cancel whatever stream handle exists, never throw doing it.
function cancelBody(res) {
  try { res?.body?.cancel?.()?.catch?.(() => {}); } catch {}
  try { res?.body?.destroy?.(); } catch {}
}

async function putObject(cfg, key, buf, contentType, fetchImpl) {
  const res = await cfCall(cfg, "PUT", objectPath(cfg, key), { body: buf, contentType, fetchImpl });
  cancelBody(res);
  if (!res.ok) throw storageError("video_storage_upload_failed", res.status);
}

// Streamed, capped read: arrayBuffer() materialised a KV value of ANY size
// (a corrupt/oversized object could OOM the backend on the proxy path).
// The cap is the KV value ceiling itself, so no legitimate episode clips.
// Every body shape is streamed: web ReadableStream (global fetch) via
// getReader, node-fetch's async-iterable stream via for-await (throwing
// out of it destroys the upstream stream). arrayBuffer() remains only for
// a null body, where it can only return empty/tiny bytes; a declared
// Content-Length over the cap rejects before a single byte is pulled.
async function readCapped(res, cap) {
  const declared = Number(res.headers?.get?.("content-length") || 0);
  if (Number.isFinite(declared) && declared > cap) {
    cancelBody(res);
    throw storageError("video_storage_too_large");
  }
  const reader = res.body?.getReader?.();
  if (reader) {
    const chunks = []; let total = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > cap) { try { await reader.cancel(); } catch {} throw storageError("video_storage_too_large"); }
      chunks.push(Buffer.from(value));
    }
    return Buffer.concat(chunks, total);
  }
  if (res.body && typeof res.body[Symbol.asyncIterator] === "function") {
    const chunks = []; let total = 0;
    for await (const value of res.body) {
      total += value.byteLength ?? value.length;
      if (total > cap) throw storageError("video_storage_too_large");
      chunks.push(Buffer.from(value));
    }
    return Buffer.concat(chunks, total);
  }
  if (res.body) { // a body we cannot stream must not be loaded whole
    cancelBody(res);
    throw storageError("video_storage_unreadable_body");
  }
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length > cap) throw storageError("video_storage_too_large");
  return buf;
}

// Upload MP4 (+ optional poster) for one episode. Returns the URLs the
// DB metadata row should store: absolute for R2, backend-relative for KV
// (the proxy endpoint reads KV once per sha, then serves from memory).
export async function uploadVideoAssets(cfg, { buf, posterBuf, sha }, { fetchImpl } = {}) {
  if (!cfg || !cfg.mode) throw storageError("video_storage_not_configured");
  if (!buf || !buf.length) throw storageError("video_empty");
  if (cfg.mode === "kv" && buf.length > KV_MAX_VALUE_BYTES) throw storageError("video_too_large_for_kv");
  const keys = videoKeys(sha);
  await putObject(cfg, keys.mp4, buf, "video/mp4", fetchImpl);
  let posterUrl = null;
  // Oversized poster is dropped, not fatal — same policy as the publish
  // callers (poster over 2 MiB becomes no poster, video still publishes).
  if (posterBuf && posterBuf.length && posterBuf.length <= POSTER_MAX_BYTES) {
    // Best-effort, like the oversized-poster drop above: the MP4 is
    // already stored, so a poster PUT failure must not fail the whole
    // publish and orphan the uploaded video — publish posterless and
    // log the storage error code/status for diagnosis.
    try {
      await putObject(cfg, keys.poster, posterBuf, "image/jpeg", fetchImpl);
      posterUrl = cfg.mode === "r2" ? `${cfg.publicBase}/${keys.poster}` : `/api/video/latest.jpg?v=${sha}`;
    } catch (e) {
      console.error("video poster upload failed", e?.code || e?.message || e, e?.status || "");
      posterUrl = null;
    }
  }
  return {
    storage: cfg.mode === "r2" ? "cloudflare-r2" : "cloudflare-kv",
    videoUrl: cfg.mode === "r2" ? `${cfg.publicBase}/${keys.mp4}` : `/api/video/latest.mp4?v=${sha}`,
    posterUrl,
  };
}

// KV proxy read (R2 never needs this: viewers go straight to the public
// URL). Returns a Buffer, or null when the key is absent.
export async function fetchStoredVideoAsset(cfg, kind, sha, { fetchImpl } = {}) {
  if (!cfg || cfg.mode !== "kv") return null;
  const keys = videoKeys(sha);
  const res = await cfCall(cfg, "GET", kvPath(cfg, kind === "poster" ? keys.poster : keys.mp4), { fetchImpl });
  if (res.status === 404) { cancelBody(res); return null; }
  if (!res.ok) { cancelBody(res); throw storageError("video_storage_read_failed", res.status); }
  return readCapped(res, KV_MAX_VALUE_BYTES);
}

// Best-effort prune of the previous episode's objects so storage stays
// ~one file instead of growing 1.7 MB/day. Never throws, but the result
// is honest: a DELETE the storage API rejected (or never answered) is
// false + a logged status, not the old unconditional true that hid
// prune failures while storage grew. 404 counts as success — the object
// being already gone is the prune's goal state.
export async function deleteVideoAssets(cfg, sha, { fetchImpl } = {}) {
  if (!cfg || !cfg.mode || !sha) return false;
  try {
    const keys = videoKeys(sha);
    let ok = true;
    for (const key of [keys.mp4, keys.poster]) {
      const res = await cfCall(cfg, "DELETE", objectPath(cfg, key), { fetchImpl }).catch(() => null);
      cancelBody(res);
      if (!res || (!res.ok && res.status !== 404)) {
        console.error("video asset delete failed", key, res?.status ?? "no response");
        ok = false;
      }
    }
    return ok;
  } catch {
    return false;
  }
}
