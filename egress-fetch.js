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
// so a scrape loop cannot grow the process without bound.

const MAX_ENTRIES = 64;
const MAX_BODY = 1_500_000; // chars; larger bodies are never cached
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

/** GET text with conditional revalidation. Throws Error(`HTTP <status>`)
 *  on non-2xx exactly like the helpers it replaces. */
export async function fetchTextCached(url, opts = {}, retries = 1, fetchFn = fetch) {
  let lastErr;
  for (let i = 0; i <= retries; i++) {
    try {
      const hit = validators.get(url);
      const headers = { "Accept-Encoding": "gzip, deflate", ...(opts.headers || {}) };
      if (hit?.etag) headers["If-None-Match"] = hit.etag;
      if (hit?.lastModified) headers["If-Modified-Since"] = hit.lastModified;
      // Hard timeout: a hung upstream must never stall its cadence
      // scheduler (the next tick is only armed after fn() settles).
      // 12 s keeps worst-case in-tick source fallback inside the
      // 180-210 s fast-class intervals even with the one retry.
      const signal = opts.signal || (typeof AbortSignal !== "undefined" && AbortSignal.timeout ? AbortSignal.timeout(12_000) : undefined);
      const r = await fetchFn(url, { ...opts, headers, signal });
      if (r.status === 304 && hit) { recordEgress(512); return hit.body; } // headers only
      if (!r.ok) {
        const err = new Error(`HTTP ${r.status}`);
        err.status = r.status;
        throw err;
      }
      const body = await r.text();
      recordEgress(body.length);
      remember(url, r.headers.get("etag"), r.headers.get("last-modified"), body);
      return body;
    } catch (err) {
      lastErr = err;
      const status = err?.status;
      // 4xx (incl. 429) will not change 250 ms later — retrying only
      // doubles egress and upstream quota burn. Network errors and 5xx
      // keep the single retry the loops were built around.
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
