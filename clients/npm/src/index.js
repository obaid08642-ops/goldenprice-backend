// Radar Price API client — zero dependencies, Node >=18 (global fetch) and browsers.
// Docs: https://radarprice.org/en/developers/  ·  Free key: same page.
// Auth: x-api-key header. /v1/plans needs no key.
// Safety: every request has a configurable timeout (timeoutMs, default 15s,
// covering headers AND body), a configurable response-size cap
// (maxResponseBytes, default 10 MiB, enforced while streaming so an
// oversized body is cancelled early instead of buffered whole), and every
// method accepts an optional caller AbortSignal: rp.price("GOLD", { signal }).
const DEFAULT_MAX_RESPONSE_BYTES = 10 * 1024 * 1024;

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
  async #get(path, params, signal) {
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
      return await Promise.race([this.#request(url, ctrl), guard]);
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener("abort", onCallerAbort);
    }
  }
  async #request(url, ctrl) {
    const res = await this.fetch(url, {
      headers: { accept: "application/json", ...(this.apiKey ? { "x-api-key": this.apiKey } : {}) },
      signal: ctrl.signal,
    });
    const text = await this.#readText(res, ctrl);
    let body; try { body = JSON.parse(text); } catch { body = text; }
    if (!res.ok) throw new RadarPriceError(res.status, body);
    return body;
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
  plans({ signal } = {}) { return this.#get("/v1/plans", undefined, signal); } // no key needed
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
