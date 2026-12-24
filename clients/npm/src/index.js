// Radar Price API client — zero dependencies, Node >=18 (global fetch) and browsers.
// Docs: https://radarprice.org/en/developers/  ·  Free key: same page.
// Auth: x-api-key header. /v1/plans needs no key.
// Safety: every request has a configurable timeout (timeoutMs, default 15s,
// covering headers AND body), a configurable response-size cap
// (maxResponseBytes, default 10 MiB, enforced while streaming so an
// oversized body is cancelled early instead of buffered whole), and every
// method accepts an optional caller AbortSignal: rp.price("GOLD", { signal }).
// Redirects are followed manually (see #request): fetch's default following
// strips only Authorization cross-origin, so x-api-key would otherwise be
// handed to whatever origin a 3xx points at.
const DEFAULT_MAX_RESPONSE_BYTES = 10 * 1024 * 1024;
const MAX_REDIRECTS = 10;
const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

function abortError(message) {
  try { return new DOMException(message, "AbortError"); }
  catch { const e = new Error(message); e.name = "AbortError"; return e; }
}

export class RadarPriceError extends Error {
  constructor(status, body) {
    super(`Radar Price API ${status}: ${typeof body === "string" ? body : JSON.stringify(body)}`);
    this.name = "RadarPriceError"; this.status = status; this.body = body;
  }
}
export class RadarPrice {
  constructor({ apiKey = "", baseUrl = "https://radarprice.org", timeoutMs = 15000,
    maxResponseBytes = DEFAULT_MAX_RESPONSE_BYTES, fetchImpl } = {}) {
    if (!Number.isFinite(timeoutMs) || timeoutMs <= 0)
      throw new RangeError(`timeoutMs must be a finite number > 0, got ${timeoutMs}`);
    if (!Number.isSafeInteger(maxResponseBytes) || maxResponseBytes <= 0)
      throw new RangeError(`maxResponseBytes must be a positive integer, got ${maxResponseBytes}`);
    this.apiKey = apiKey; this.baseUrl = baseUrl.replace(/\/$/, "");
    this.timeoutMs = timeoutMs; this.maxResponseBytes = maxResponseBytes;
    const impl = fetchImpl || globalThis.fetch;
    if (!impl) throw new Error("fetch unavailable: pass fetchImpl (Node >=18 has global fetch)");
    if (typeof impl !== "function")
      throw new TypeError(`fetchImpl must be a function, got ${typeof impl}`);
    // Bind to globalThis: native fetch in browsers (and Workers) checks its
    // receiver and throws "Illegal invocation" when called as a method of
    // this client instance (this.fetch(...)), so storing globalThis.fetch
    // unbound broke every request outside Node — Node's fetch performs no
    // receiver check, which hid this from the Node test suite. Binding also
    // makes a caller-passed unbound window.fetch work.
    this.fetch = impl.bind(globalThis);
  }
  async #get(path, params, signal, { sendKey = true } = {}) {
    if (signal !== undefined && (signal === null || typeof signal.addEventListener !== "function"))
      throw new TypeError("signal must be an AbortSignal");
    if (signal?.aborted) throw signal.reason ?? abortError("Radar Price API request aborted");
    const url = new URL(this.baseUrl + path);
    for (const [k, v] of Object.entries(params || {}))
      if (v !== undefined && v !== null) url.searchParams.set(k, String(v));
    const ctrl = new AbortController();
    // The guard promise enforces the deadline/cancellation even if a custom
    // fetchImpl ignores the abort signal or the body stream stalls; the
    // signal is still aborted so a well-behaved fetch stops its I/O too.
    let rejectGuard;
    const guard = new Promise((_, reject) => { rejectGuard = reject; });
    const timer = setTimeout(() => {
      const e = abortError(`Radar Price API request timed out after ${this.timeoutMs}ms`);
      ctrl.abort(e); rejectGuard(e);
    }, this.timeoutMs);
    const onCallerAbort = () => {
      const reason = signal.reason ?? abortError("Radar Price API request aborted");
      ctrl.abort(reason); rejectGuard(reason);
    };
    signal?.addEventListener("abort", onCallerAbort, { once: true });
    try {
      return await Promise.race([this.#request(url, ctrl, sendKey), guard]);
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener("abort", onCallerAbort);
    }
  }
  async #request(url, ctrl, sendKey) {
    // Manual redirect following, mirroring the Python client's policy:
    // the key rides only same-origin hops, an https -> http downgrade is
    // refused outright (the body would still be trusted as API JSON),
    // non-http(s) targets are refused, and the hop count is capped.
    // In browsers, redirect:"manual" yields an opaque-redirect response
    // whose Location is unreadable; that is refused with status 0 rather
    // than silently re-issued keyless or followed with the key — point
    // baseUrl at the final origin (the default does not redirect).
    let current = url;
    let withKey = sendKey && !!this.apiKey;
    for (let hop = 0; ; hop++) {
      let res;
      try {
        res = await this.fetch(current, {
          headers: { accept: "application/json", ...(withKey ? { "x-api-key": this.apiKey } : {}) },
          signal: ctrl.signal,
          redirect: "manual",
        });
      } catch (e) {
        // Timeout/caller aborts keep their identity; anything else is a
        // network failure and honours the README contract (RadarPriceError
        // with .status, 0 when no HTTP response was received).
        if (ctrl.signal.aborted || e?.name === "AbortError") throw e;
        throw new RadarPriceError(0, `network error: ${e?.message || e}`);
      }
      if (res.type === "opaqueredirect" || res.status === 0)
        throw new RadarPriceError(0,
          "redirect could not be inspected (opaque redirect); set baseUrl to the final origin");
      const location = REDIRECT_STATUSES.has(res.status)
        ? res.headers?.get?.("location") : null;
      if (!location) {
        const text = await this.#readText(res, ctrl);
        let body; try { body = JSON.parse(text); } catch { body = undefined; }
        if (!res.ok) throw new RadarPriceError(res.status, body ?? text);
        if (body === undefined)
          throw new RadarPriceError(res.status, `non-JSON response body: ${text.slice(0, 200)}`);
        return body;
      }
      try { await res.body?.cancel?.(); } catch { /* freeing the connection only */ }
      if (hop >= MAX_REDIRECTS)
        throw new RadarPriceError(res.status, `too many redirects (>${MAX_REDIRECTS})`);
      let next;
      try { next = new URL(location, current); }
      catch { throw new RadarPriceError(res.status, `invalid redirect Location: ${location}`); }
      if (next.protocol !== "https:" && next.protocol !== "http:")
        throw new RadarPriceError(res.status, `redirect to non-http(s) URL refused: ${next.protocol}`);
      if (current.protocol === "https:" && next.protocol !== "https:")
        throw new RadarPriceError(res.status, "redirect from https to http refused");
      if (next.origin !== current.origin) withKey = false;
      current = next;
    }
  }
  async #readText(res, ctrl) {
    const cap = this.maxResponseBytes;
    const tooLarge = () => {
      const e = new Error(`Radar Price API response exceeded maxResponseBytes (${cap} bytes)`);
      e.code = "ERR_RESPONSE_TOO_LARGE"; e.maxResponseBytes = cap; e.status = res.status;
      return e;
    };
    if (res.body && typeof res.body.getReader === "function") {
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      const parts = [];
      let total = 0;
      try {
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          const chunk = typeof value === "string" ? new TextEncoder().encode(value) : value;
          total += chunk.byteLength;
          if (total > cap) {
            try { await reader.cancel(); } catch { /* already failing with tooLarge */ }
            ctrl.abort();
            throw tooLarge();
          }
          parts.push(decoder.decode(chunk, { stream: true }));
        }
        parts.push(decoder.decode());
        return parts.join("");
      } finally {
        try { reader.releaseLock(); } catch { /* lock already released */ }
      }
    }
    // Fallback for fetchImpls without a readable stream body: the body is
    // already materialised by text(), so the cap can only be checked after
    // the fact here — the streaming path above is the bounded one.
    const text = await res.text();
    if (new TextEncoder().encode(text).byteLength > cap) throw tooLarge();
    return text;
  }
  // No key needed — and none sent, so plans() never exposes it at all.
  plans({ signal } = {}) { return this.#get("/v1/plans", undefined, signal, { sendKey: false }); }
  symbols({ signal } = {}) { return this.#get("/v1/symbols", undefined, signal); }
  overview({ signal } = {}) { return this.#get("/v1/overview", undefined, signal); }
  price(symbol, { signal } = {}) {
    return this.#get(`/v1/price/${encodeURIComponent(symbol)}`, undefined, signal);
  }
  chart(symbol, { days = 365, points = 400, signal } = {}) {
    return this.#get(`/v1/chart/${encodeURIComponent(symbol)}`, { days, points }, signal);
  }
  rates({ signal } = {}) { return this.#get("/v1/rates", undefined, signal); } // USD pairs
  local(country, { signal } = {}) { // per-country local prices
    return this.#get(country ? `/v1/local/${encodeURIComponent(country.toUpperCase())}` : "/v1/local",
      undefined, signal);
  }
  currencies({ signal } = {}) { return this.#get("/v1/currencies", undefined, signal); } // alias of rates()
  localHistory(country, { series, field, since, limit, signal } = {}) { // Local plan
    return this.#get(`/v1/local/${encodeURIComponent(country.toUpperCase())}/history`,
      { series, field, since, limit }, signal);
  }
  usage({ signal } = {}) { return this.#get("/v1/usage", undefined, signal); }
}
export default RadarPrice;
