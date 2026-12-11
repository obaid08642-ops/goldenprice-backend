// Radar Price API client — zero dependencies, Node >=18 (global fetch) and browsers.
// Docs: https://radarprice.org/en/developers/  ·  Free key: same page.
// Auth: x-api-key header. /v1/plans needs no key.
export class RadarPriceError extends Error {
  constructor(status, body) {
    super(`Radar Price API ${status}: ${typeof body === "string" ? body : JSON.stringify(body)}`);
    this.name = "RadarPriceError"; this.status = status; this.body = body;
  }
}
export class RadarPrice {
  constructor({ apiKey = "", baseUrl = "https://radarprice.org", timeoutMs = 15000, fetchImpl } = {}) {
    this.apiKey = apiKey; this.baseUrl = baseUrl.replace(/\/$/, "");
    this.timeoutMs = timeoutMs; this.fetch = fetchImpl || globalThis.fetch;
    if (!this.fetch) throw new Error("fetch unavailable: pass fetchImpl (Node >=18 has global fetch)");
  }
  async #get(path, params) {
    const url = new URL(this.baseUrl + path);
    for (const [k, v] of Object.entries(params || {}))
      if (v !== undefined && v !== null) url.searchParams.set(k, String(v));
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), this.timeoutMs);
    try {
      const res = await this.fetch(url, {
        headers: { accept: "application/json", ...(this.apiKey ? { "x-api-key": this.apiKey } : {}) },
        signal: ctrl.signal,
      });
      const text = await res.text();
      let body; try { body = JSON.parse(text); } catch { body = text; }
      if (!res.ok) throw new RadarPriceError(res.status, body);
      return body;
    } finally { clearTimeout(t); }
  }
  plans() { return this.#get("/v1/plans"); }                       // no key needed
  symbols() { return this.#get("/v1/symbols"); }
  overview() { return this.#get("/v1/overview"); }
  price(symbol) { return this.#get(`/v1/price/${encodeURIComponent(symbol)}`); }
  chart(symbol, { days = 365, points = 400 } = {}) {
    return this.#get(`/v1/chart/${encodeURIComponent(symbol)}`, { days, points });
  }
  rates() { return this.#get("/v1/rates"); }                       // USD pairs
  local(country) {                                                 // per-country local prices
    return this.#get(country ? `/v1/local/${encodeURIComponent(country.toUpperCase())}` : "/v1/local");
  }
  currencies() { return this.#get("/v1/currencies"); }             // alias of rates()
  localHistory(country, { series, field, since, limit } = {}) {    // Local plan
    return this.#get(`/v1/local/${encodeURIComponent(country.toUpperCase())}/history`,
      { series, field, since, limit });
  }
  usage() { return this.#get("/v1/usage"); }
}
export default RadarPrice;
