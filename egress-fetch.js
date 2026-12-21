// egress-fetch.js — shared upstream fetch helpers that minimise Render
// bandwidth (2026-12-10 egress audit). Render meters outbound bandwidth
// (Hobby workspace: 5 GB/mo, suspension past the allowance without a card
// on file), and the backend's own upstream polling was ~106 MB/day
// service-initiated. Three mechanisms, no freshness change:
//   1. Conditional GET: remember ETag/Last-Modified per URL and revalidate
//      with If-None-Match/If-Modified-Since; a 304 returns the cached body
//      and transfers headers only. Upstreams without validators behave
//      exactly as before.
//   2. No retry on 4xx: the old helpers retried every failure once after
//      250 ms, so a 429/403 upstream cost double egress and double quota
//      for the same answer. Retry once only on network errors and 5xx.
//   3. Explicit Accept-Encoding: node-fetch already negotiates gzip by
//      default; stating it keeps that true if the fetch implementation
//      changes, and adds brotli where the runtime can decode it (it
//      cannot today — node-fetch decodes gzip/deflate only — so brotli
//      is deliberately NOT advertised).
// Bodies are cached in memory only, capped per body and per entry count,
// so a scrape loop cannot grow the process without bound. Reads are also
// capped (mechanism 4): MAX_BODY only gated the cache, so r.text() used to
// materialise an upstream body of ANY size — a misbehaving upstream (or a
// small gzip body that expands hugely) could OOM the whole backend inside
// one 12-30 s timeout window, and the retry then downloaded it again.
// Bodies are now streamed and cancelled the moment they pass the cap;
// oversize is non-retryable for the same reason 4xx is.

const MAX_ENTRIES = 64;
const MAX_BODY = 1_500_000; // chars; larger bodies are never cached
// Decoded-byte ceiling for one upstream response. >5x the cache cap and far
// above the largest legitimate bodies here (scraped HTML pages, the monthly
// JSON at ~96 KB), so no real source is clipped, while worst-case memory
// per in-flight fetch stays a small fraction of the instance. Callers with
// a known-smaller payload may tighten it via opts.maxResponseBytes.
export const MAX_RESPONSE_BYTES = 8 * 1024 * 1024;
const validators = new Map(); // url -> { etag, lastModified, body }

// Bandwidth guardrail hook (cadence plan B): server.js registers a recorder
// so every upstream body counts towards the monthly egress projection.
// Body length is pre-compression, i.e. conservative (over-counts vs the
// gzipped wire bytes Render meters) — the guard errs towards slowing early.
let egressRecorder = null;
export function setEgressRecorder(fn) { egressRecorder = fn; }
function recordEgress(bytes) { try { egressRecorder?.(bytes, "upstream"); } catch {} }

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function remember(url, etag, lastModified, body) {
  if (!etag && !lastModified) return;
  if (body.length > MAX_BODY) return;
  validators.delete(url);
  validators.set(url, { etag, lastModified, body });
  while (validators.size > MAX_ENTRIES) validators.delete(validators.keys().next().value);
}

function tooLargeError(bytesRead, cap) {
  const err = new Error(`upstream response too large (>${cap} bytes)`);
  err.code = "ERR_RESPONSE_TOO_LARGE";
  err.bytesRead = bytesRead;
  err.nonRetryable = true; // re-downloading the same body only doubles the harm
  return err;
}

// Stream the body counting DECODED bytes (what actually lands in memory —
// a gzip bomb is small on the wire) and cancel as soon as the cap is
// crossed, instead of r.text() materialising the whole thing first.
async function readBodyCapped(r, cap) {
  const reader = r.body?.getReader?.(); // global fetch (undici) web stream
  const iterable = !reader && r.body?.[Symbol.asyncIterator] ? r.body : null; // node-fetch stream
  if (!reader && !iterable) {
    // No stream (older fetch impl / test double): still refuse oversize,
    // though the body was already materialised by text() in that case.
    const body = await r.text();
    if (body.length > cap) throw tooLargeError(body.length, cap);
    return body;
  }
  const charset = /charset=([^;\s]+)/i.exec(r.headers?.get?.("content-type") || "")?.[1]?.replace(/^"|"$/g, "");
  let decoder;
  try { decoder = new TextDecoder(charset || "utf-8"); } catch { decoder = new TextDecoder("utf-8"); }
  let bytes = 0;
  let out = "";
  const take = async (value, cancel) => {
    if (!value) return;
    const chunk = typeof value === "string" ? null : value instanceof Uint8Array ? value : new Uint8Array(value);
    bytes += chunk ? chunk.byteLength : value.length;
    if (bytes > cap) {
      try { await cancel(); } catch {}
      throw tooLargeError(bytes, cap);
    }
    out += chunk ? decoder.decode(chunk, { stream: true }) : value;
  };
  if (reader) {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      await take(value, () => reader.cancel());
    }
  } else {
    for await (const value of iterable) await take(value, () => r.body.destroy?.());
  }
  out += decoder.decode();
  return out;
}

/** GET text with conditional revalidation. Throws Error(`HTTP <status>`)
 *  on non-2xx exactly like the helpers it replaces. */
export async function fetchTextCached(url, opts = {}, retries = 1, fetchFn = fetch) {
  const { maxResponseBytes, ...fetchOpts } = opts;
  const cap = Number.isFinite(maxResponseBytes) && maxResponseBytes > 0
    ? Math.min(maxResponseBytes, MAX_RESPONSE_BYTES)
    : MAX_RESPONSE_BYTES;
  let lastErr;
  for (let i = 0; i <= retries; i++) {
    try {
      const hit = validators.get(url);
      const headers = { "Accept-Encoding": "gzip, deflate", ...(fetchOpts.headers || {}) };
      if (hit?.etag) headers["If-None-Match"] = hit.etag;
      if (hit?.lastModified) headers["If-Modified-Since"] = hit.lastModified;
      // Hard timeout: a hung upstream must never stall its cadence
      // scheduler (the next tick is only armed after fn() settles).
      // 12 s keeps worst-case in-tick source fallback inside the
      // 180-210 s fast-class intervals even with the one retry.
      const signal = fetchOpts.signal || (typeof AbortSignal !== "undefined" && AbortSignal.timeout ? AbortSignal.timeout(12_000) : undefined);
      const r = await fetchFn(url, { ...fetchOpts, headers, signal });
      if (r.status === 304 && hit) { recordEgress(512); return hit.body; } // headers only
      if (!r.ok) {
        const err = new Error(`HTTP ${r.status}`);
        err.status = r.status;
        throw err;
      }
      const body = await readBodyCapped(r, cap);
      recordEgress(body.length);
      remember(url, r.headers.get("etag"), r.headers.get("last-modified"), body);
      return body;
    } catch (err) {
      lastErr = err;
      const status = err?.status;
      // 4xx (incl. 429) will not change 250 ms later — retrying only
      // doubles egress and upstream quota burn. Network errors and 5xx
      // keep the single retry the loops were built around.
      if (err?.code === "ERR_RESPONSE_TOO_LARGE") recordEgress(err.bytesRead || cap);
      if (err?.nonRetryable) break;
      if (status && status >= 400 && status < 500) break;
      if (i < retries) await sleep(250);
    }
  }
  throw lastErr;
}

export async function getText(url, opts = {}, retries = 1) {
  return fetchTextCached(url, opts, retries);
}

export async function getJSON(url, opts = {}, retries = 1) {
  return JSON.parse(await fetchTextCached(url, opts, retries));
}

/** Test hook: number of cached validator entries. */
export function _validatorCount() {
  return validators.size;
}
