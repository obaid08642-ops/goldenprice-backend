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
//   5. Error bodies are disposed of, bounded: a non-2xx used to throw
//      without touching r.body, so the socket stayed occupied (and the
//      body could keep downloading unbounded in the background) and its
//      bytes never reached the egress recorder. Error bodies are now
//      drained up to a small cap under a short deadline — a typical small
//      error body drains fully, freeing the socket for reuse — then
//      cancelled/destroyed. Disposal never throws and never masks or
//      materially delays the HTTP error / its retry.
//   6. Validator-cache semantics: the cache key used to be the URL alone,
//      so a variant selected by request headers (language, credentials)
//      could be served another variant's body on a 304, no-store/Vary: *
//      responses were stored anyway, spreading a Headers instance silently
//      dropped every caller header, and the retries argument was unbounded
//      (Infinity retried forever; NaN/negative threw `undefined` without
//      ever fetching). The key now covers the request headers, credentialed
//      / no-store / non-GET / caller-conditional requests bypass the cache,
//      header shapes are normalised via entries(), and retries are capped.

const MAX_ENTRIES = 64;
const MAX_BODY = 1_500_000; // chars; larger bodies are never cached
// Decoded-byte ceiling for one upstream response. >5x the cache cap and far
// above the largest legitimate bodies here (scraped HTML pages, the monthly
// JSON at ~96 KB), so no real source is clipped, while worst-case memory
// per in-flight fetch stays a small fraction of the instance. Callers with
// a known-smaller payload may tighten it via opts.maxResponseBytes.
export const MAX_RESPONSE_BYTES = 8 * 1024 * 1024;
// Error-body disposal bounds: drain at most this many decoded bytes (far
// above any legitimate error payload, far below the success cap), and
// spend at most this long doing it, so a slow-drip error body cannot
// delay the throw/retry — past either bound the body is cancelled.
const MAX_ERROR_BODY_DRAIN_BYTES = 64 * 1024;
const ERROR_BODY_DRAIN_MS = 250;
// Retry ceiling: every caller passes 0 or 1 (default 1); anything above
// this is a bug or an unbounded loop, and each retry re-spends egress and
// upstream quota. 3 keeps a generous bound without changing normal use.
export const MAX_RETRIES = 3;
const validators = new Map(); // cacheKey -> { etag, lastModified, body }
// Entry count alone allowed 64 x 1.5M chars (~96M retained); bound total
// retained chars too, evicting least-recently-used first.
const MAX_CACHE_CHARS = 16 * 1024 * 1024;
let validatorChars = 0;

// Bandwidth guardrail hook (cadence plan B): server.js registers a recorder
// so every upstream body counts towards the monthly egress projection.
// Body length is pre-compression, i.e. conservative (over-counts vs the
// gzipped wire bytes Render meters) — the guard errs towards slowing early.
let egressRecorder = null;
export function setEgressRecorder(fn) { egressRecorder = fn; }
function recordEgress(bytes) { try { egressRecorder?.(bytes, "upstream"); } catch {} }

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Normalise every header shape fetch accepts — plain object, pair array,
// Headers instance — into a Map of lower-cased name -> [sentName, value].
// Spreading a Headers instance ({ ...headers }) yields {} and silently
// dropped all caller headers; entries() is the only faithful conversion.
// Later duplicates win, matching fetch's own last-write behaviour, and the
// caller's casing is preserved for the wire.
function normalizeHeaders(input) {
  const map = new Map();
  if (!input) return map;
  let pairs;
  if (typeof input.entries === "function" && typeof input.get === "function") {
    pairs = input.entries(); // Headers instance
  } else if (Array.isArray(input)) {
    pairs = input;
  } else if (typeof input === "object") {
    pairs = Object.entries(input);
  } else {
    return map;
  }
  for (const pair of pairs) {
    if (!pair) continue;
    const [name, value] = pair;
    if (name == null || value == null) continue;
    const sent = String(name);
    map.set(sent.toLowerCase(), [sent, Array.isArray(value) ? value.join(", ") : String(value)]);
  }
  return map;
}

const hasToken = (value, token) =>
  !!value && value.toLowerCase().split(",").some((t) => t.trim().split("=")[0].trim() === token);

// Cache key for one request, or null when the validator cache must be
// bypassed entirely (neither read nor written):
//  - non-GET: conditional headers and body replay are GET semantics;
//  - Authorization/Cookie: a credentialed variant must never be served to
//    another credential (or stored under a key that retains the secret);
//  - caller-supplied If-None-Match/If-Modified-Since: the caller manages
//    its own validators and they must not be overwritten or replayed;
//  - request Cache-Control: no-store/no-cache (or Pragma: no-cache).
// Otherwise the key is the URL plus every request header (sorted, casing-
// insensitive): stricter than honouring Vary alone — a header the upstream
// does not vary on merely misses the cache — but never serves a variant
// selected by headers the key ignored. Cache-Control/Pragma themselves do
// not select a representation, so they stay out of the key.
function cacheKeyFor(url, method, headerMap) {
  if (method && String(method).toUpperCase() !== "GET") return null;
  if (headerMap.has("authorization") || headerMap.has("cookie")) return null;
  if (headerMap.has("if-none-match") || headerMap.has("if-modified-since")) return null;
  const cc = headerMap.get("cache-control")?.[1];
  if (hasToken(cc, "no-store") || hasToken(cc, "no-cache")) return null;
  if (hasToken(headerMap.get("pragma")?.[1], "no-cache")) return null;
  const parts = [...headerMap.entries()]
    .filter(([name]) => name !== "cache-control" && name !== "pragma")
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([name, [, value]]) => `${name}:${value.trim()}`);
  return `${url}\n${parts.join("\n")}`;
}

function forget(key) {
  const old = validators.get(key);
  if (!old) return;
  validatorChars -= old.body.length;
  validators.delete(key);
}

// Store a fresh 200 under its key — or evict the previous entry when this
// response must not be stored (Cache-Control: no-store, Vary: *, oversize,
// or no validators at all): replaying the old validator afterwards could
// 304 against a representation that has since changed.
function remember(key, responseHeaders, body) {
  if (!key) return;
  const etag = responseHeaders?.get?.("etag");
  const lastModified = responseHeaders?.get?.("last-modified");
  const noStore = hasToken(responseHeaders?.get?.("cache-control"), "no-store");
  const varyStar = hasToken(responseHeaders?.get?.("vary"), "*");
  if (noStore || varyStar || (!etag && !lastModified) || body.length > MAX_BODY) {
    forget(key);
    return;
  }
  forget(key);
  validators.set(key, { etag, lastModified, body });
  validatorChars += body.length;
  while (validators.size > MAX_ENTRIES || validatorChars > MAX_CACHE_CHARS) {
    forget(validators.keys().next().value);
  }
}

// Bound the retries argument: finite values floor-and-clamp to
// [0, MAX_RETRIES], Infinity clamps to the cap, and NaN/negative/garbage
// mean a single attempt (previously NaN/negative never fetched at all and
// threw `undefined`).
function boundRetries(retries) {
  if (retries === Infinity) return MAX_RETRIES;
  if (typeof retries !== "number" || !Number.isFinite(retries) || retries <= 0) return 0;
  return Math.min(Math.floor(retries), MAX_RETRIES);
}

function tooLargeError(bytesRead, cap) {
  const err = new Error(`upstream response too large (>${cap} bytes)`);
  err.code = "ERR_RESPONSE_TOO_LARGE";
  err.bytesRead = bytesRead;
  err.nonRetryable = true; // re-downloading the same body only doubles the harm
  return err;
}

// The two stream shapes the fetch implementations here produce: global
// fetch (undici) web stream reader, or node-fetch async-iterable stream.
function bodyStream(r) {
  let reader = null;
  try { reader = r.body?.getReader?.() || null; } catch { reader = null; }
  const iterable = !reader && r.body?.[Symbol.asyncIterator] ? r.body : null;
  return { reader, iterable };
}

function chunkByteLength(value) {
  if (!value) return 0;
  if (typeof value === "string") return value.length;
  return value.byteLength ?? value.length ?? 0;
}

// Stream the body counting DECODED bytes (what actually lands in memory —
// a gzip bomb is small on the wire) and cancel as soon as the cap is
// crossed, instead of r.text() materialising the whole thing first.
async function readBodyCapped(r, cap) {
  const { reader, iterable } = bodyStream(r);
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
    bytes += chunkByteLength(value);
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

const DRAIN_TIMEOUT = Symbol("drain-timeout");

// Dispose of a non-2xx (or 304) body: drain up to the byte cap under the
// time deadline, then cancel/destroy. Returns decoded bytes actually
// read, for the egress recorder. NEVER throws — a disposal failure must
// not mask the HTTP error — and cancel is fired, not awaited, so a
// wedged stream cannot delay the throw/retry past the deadline.
async function discardErrorBody(r) {
  let bytes = 0;
  const deadline = Date.now() + ERROR_BODY_DRAIN_MS;
  const cancelQuietly = (fn) => { try { fn?.()?.catch?.(() => {}); } catch {} };
  try {
    const { reader, iterable } = bodyStream(r);
    if (!reader && !iterable) {
      // No stream to bound: never call text() here (that materialises an
      // unbounded body — the defect mechanism 4 removed). Cancel/destroy
      // whatever handle exists; bytes read is honestly 0.
      cancelQuietly(() => r.body?.cancel?.());
      try { r.body?.destroy?.(); } catch {}
      return 0;
    }
    const iterator = iterable ? iterable[Symbol.asyncIterator]() : null;
    const cancel = () => {
      if (reader) cancelQuietly(() => reader.cancel());
      else {
        try { r.body.destroy?.(); } catch {}
        cancelQuietly(() => iterator.return?.());
      }
    };
    for (;;) {
      const remaining = deadline - Date.now();
      if (remaining <= 0) { cancel(); break; }
      let timer;
      const timedOut = new Promise((resolve) => { timer = setTimeout(() => resolve(DRAIN_TIMEOUT), remaining); });
      let result;
      try {
        // Promise.race keeps handlers on the read, so a rejection after
        // a timeout-cancel is handled, not unhandled.
        result = await Promise.race([reader ? reader.read() : iterator.next(), timedOut]);
      } catch { break; } // stream error/abort: the HTTP error still wins
      finally { clearTimeout(timer); }
      if (result === DRAIN_TIMEOUT) { cancel(); break; }
      if (!result || result.done) break;
      bytes += chunkByteLength(result.value);
      if (bytes > MAX_ERROR_BODY_DRAIN_BYTES) { cancel(); break; }
    }
  } catch { /* disposal must never mask the HTTP error */ }
  return bytes;
}

/** GET text with conditional revalidation. Throws Error(`HTTP <status>`)
 *  on non-2xx exactly like the helpers it replaces. */
export async function fetchTextCached(url, opts = {}, retries = 1, fetchFn = fetch) {
  const { maxResponseBytes, ...fetchOpts } = opts;
  const cap = Number.isFinite(maxResponseBytes) && maxResponseBytes > 0
    ? Math.min(maxResponseBytes, MAX_RESPONSE_BYTES)
    : MAX_RESPONSE_BYTES;
  const maxRetries = boundRetries(retries);
  const headerMap = normalizeHeaders(fetchOpts.headers);
  const cacheKey = cacheKeyFor(url, fetchOpts.method, headerMap);
  let lastErr;
  for (let i = 0; i <= maxRetries; i++) {
    try {
      const hit = cacheKey ? validators.get(cacheKey) : undefined;
      const headers = {};
      if (!headerMap.has("accept-encoding")) headers["Accept-Encoding"] = "gzip, deflate";
      for (const [sent, value] of headerMap.values()) headers[sent] = value;
      if (hit?.etag) headers["If-None-Match"] = hit.etag;
      if (hit?.lastModified) headers["If-Modified-Since"] = hit.lastModified;
      // Hard timeout: a hung upstream must never stall its cadence
      // scheduler (the next tick is only armed after fn() settles).
      // 12 s keeps worst-case in-tick source fallback inside the
      // 180-210 s fast-class intervals even with the one retry.
      const signal = fetchOpts.signal || (typeof AbortSignal !== "undefined" && AbortSignal.timeout ? AbortSignal.timeout(12_000) : undefined);
      const r = await fetchFn(url, { ...fetchOpts, headers, signal });
      if (r.status === 304 && hit) {
        // A 304 may carry fresher validators; adopt them for next time.
        hit.etag = r.headers.get("etag") || hit.etag;
        hit.lastModified = r.headers.get("last-modified") || hit.lastModified;
        validators.delete(cacheKey); validators.set(cacheKey, hit); // LRU refresh
        // Headers only by spec; drain/cancel any junk body bounded so it
        // cannot occupy the socket, and count what was actually read.
        recordEgress(512 + (await discardErrorBody(r)));
        return hit.body;
      }
      if (!r.ok) {
        // Includes 304 without a cached body (unsolicited — no conditional
        // headers were sent, so there is nothing to serve). Dispose of the
        // body bounded and record its bytes before throwing; previously
        // the body was left to download/occupy the socket unrecorded.
        recordEgress(await discardErrorBody(r));
        const err = new Error(`HTTP ${r.status}`);
        err.status = r.status;
        // A 304 here cannot succeed on retry: the retry would resend the
        // same unconditional request and get the same unusable answer.
        if (r.status === 304) err.nonRetryable = true;
        throw err;
      }
      const body = await readBodyCapped(r, cap);
      recordEgress(body.length);
      remember(cacheKey, r.headers, body);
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
      if (i < maxRetries) await sleep(250);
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
/** Test hook: total retained validator body chars. */
export function _validatorChars() {
  return validatorChars;
}
