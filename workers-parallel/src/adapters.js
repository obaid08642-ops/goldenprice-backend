// Actual price-source fetch adapters for Workers (fetch API only).
//
// Owner rules baked in: no provider names, hosts, URL templates or keys in
// code. Every slot endpoint (shape + URL template + optional key binding
// name) arrives via env bindings at runtime:
//   FEED_SLOTS_JSON   {"slot-a":[{"shape":"chart-meta","url":"<https template with {code}>"}], …}
//   FEED_IDS_JSON     optional per-symbol identifier overrides {"XRP":{"id":"…"},…}
//   FEED_RATES_JSON   optional USD-base rates for currency conversion {"CNY":7.2}
//   <keyEnv>          secret binding named by an endpoint's keyEnv field
//   FEED_USER_AGENT   optional outbound User-Agent
// Public outputs (quotes, attempts, summaries) carry only catalog symbols,
// slot names ("slot-a"…), prices and coded reasons — never a URL, host,
// provider name or key. Error messages are codes for the same reason.
//
// A quote is bound to its catalog symbol two ways: (1) the request URL is
// built from that symbol's own feed identifiers (src/feed-symbols.js), and
// (2) wherever the payload echoes an identifier, it must match the expected
// one exactly or the quote is rejected as symbol-mismatch (anti-mixup).
// Canonical-unit factor and sanity range from the catalog are applied
// before the quote reaches sources.js validateQuote/quorum.
import { SYMBOLS, KIND_OF } from "./catalog-symbols.js";
import { FEED } from "./feed-symbols.js";

export class FeedError extends Error {
  constructor(code) { super(code); this.code = code; }
}
const fail = (code) => { throw new FeedError(code); };

export const SHAPES = [
  "chart-meta", "price-field", "fx-realtime", "fx-convert", "fx-rates",
  "crypto-simple", "crypto-asset", "dex-pairs", "token-attr", "metal-spot",
  "html-commodity", "html-table-lme", "html-anchored", "csv-series",
  "monthly-json", "json-path",
];
// Shapes whose raw price is in feed units and needs the catalog factor.
const FACTOR_BY_DEFAULT = new Set(["chart-meta", "monthly-json"]);
const PLACEHOLDERS = new Set(["sym", "code", "slug", "id", "pair", "base", "quote", "series", "page", "metal", "key"]);
const HTML_SHAPES = new Set(["html-commodity", "html-table-lme", "html-anchored"]);

const clamp = (v, lo, hi, dflt) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : dflt;
};
const num = (v) => {
  if (v === null || v === undefined || v === "" || v === ".") return NaN;
  return Number(String(v).replace(/,/g, ""));
};
function parseJson(text) {
  try { return JSON.parse(text); } catch { fail("parse-fail"); }
}
function stripTags(html) {
  return String(html)
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ").replace(/&amp;/gi, "&")
    .replace(/\s+/g, " ");
}
function echoCheck(actual, allowed) {
  if (actual === null || actual === undefined || actual === "") return false;
  const a = String(actual).trim().toUpperCase();
  if (!allowed.filter(Boolean).some((x) => String(x).trim().toUpperCase() === a)) fail("symbol-mismatch");
  return true;
}
function tsMs(v) {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  if (Number.isFinite(n) && n > 0) return n < 1e12 ? n * 1000 : n; // sec vs ms
  const d = Date.parse(String(v));
  return Number.isFinite(d) ? d : null;
}

// ---- config -------------------------------------------------------------
function parseEnvJson(env, name) {
  const raw = env?.[name];
  if (raw === undefined || raw === null || raw === "") return null;
  if (typeof raw === "object") return raw;
  try { return JSON.parse(raw); } catch { fail("config-invalid"); }
}

export function parseSlotConfig(env = {}) {
  const slots = parseEnvJson(env, "FEED_SLOTS_JSON");
  if (!slots || typeof slots !== "object" || Array.isArray(slots)) fail("config-invalid");
  const overrides = parseEnvJson(env, "FEED_IDS_JSON") || {};
  for (const sym of Object.keys(overrides)) if (!SYMBOLS.has(sym)) fail("config-invalid");
  const out = {};
  for (const [slot, endpoints] of Object.entries(slots)) {
    if (!/^slot-[a-z0-9-]+$/.test(slot) || !Array.isArray(endpoints) || !endpoints.length) fail("config-invalid");
    out[slot] = endpoints.map((ep) => validateEndpoint(ep));
  }
  if (!Object.keys(out).length) fail("config-invalid");
  return { slots: out, overrides };
}

function validateEndpoint(ep) {
  if (!ep || typeof ep !== "object" || !SHAPES.includes(ep.shape)) fail("config-invalid");
  if (typeof ep.url !== "string" || !ep.url) fail("config-invalid");
  for (const m of ep.url.matchAll(/\{([a-z]+)\}/g)) if (!PLACEHOLDERS.has(m[1])) fail("config-invalid");
  // Template must be a real https URL once placeholders are stubbed, with no
  // embedded credentials. Literal keys in the template are the owner's env
  // choice, but keyEnv is the supported route (never logged either way).
  let u;
  try { u = new URL(ep.url.replace(/\{[a-z]+\}/g, "x")); } catch { fail("config-invalid"); }
  if (u.protocol !== "https:" || u.username || u.password) fail("config-invalid");
  if (ep.keyEnv !== undefined && !/^[A-Z][A-Z0-9_]*$/.test(ep.keyEnv)) fail("config-invalid");
  if ((ep.url.includes("{key}") || ep.keyParam || ep.keyHeader) && !ep.keyEnv) fail("config-invalid");
  if (ep.shape === "json-path" && typeof ep.pricePath !== "string") fail("config-invalid");
  if (ep.anchorRegex !== undefined && (typeof ep.anchorRegex !== "string" || ep.anchorRegex.length > 300)) fail("config-invalid");
  return {
    ...ep,
    timeoutMs: clamp(ep.timeoutMs, 100, 30000, 8000),
    retries: Math.round(clamp(ep.retries, 0, 2, 1)),
    rangeWiden: clamp(ep.rangeWiden, 1, 10, 1),
  };
}

export function feedCtx(sym, overrides = {}) {
  const feed = FEED[sym];
  if (!feed) return null;
  const o = overrides[sym] || {};
  const pair = o.pair || feed.pair;
  const [base, quote] = pair ? pair.split("/") : [null, null];
  return {
    sym, kind: KIND_OF.get(sym), feed,
    code: o.code || feed.code, slug: o.slug || feed.slug,
    id: o.id || o.slug || feed.slug, pair, base, quote,
    series: o.series || feed.series, page: o.page || feed.page,
    metal: o.slug || feed.slug,
  };
}

function endpointMatches(ep, ctx) {
  if (ep.kinds && !ep.kinds.includes(ctx.kind) && !ep.kinds.includes("*")) return false;
  if (ep.symbols && !ep.symbols.includes(ctx.sym)) return false;
  if (ep.excludeSymbols?.includes(ctx.sym)) return false;
  if (ep.monthly !== undefined && !!ep.monthly !== !!ctx.feed.monthly) return false;
  if (ep.manual !== undefined && !!ep.manual !== !!ctx.feed.manual) return false;
  if (ep.requires) {
    const req = Array.isArray(ep.requires) ? ep.requires : [ep.requires];
    for (const r of req) {
      if (r === "monthly" ? !ctx.feed.monthly : r === "manual" ? !ctx.feed.manual : !ctx[r]) return false;
    }
  }
  // Every placeholder in the template must resolve for this symbol.
  for (const m of ep.url.matchAll(/\{([a-z]+)\}/g)) {
    if (m[1] !== "key" && !ctx[m[1]]) return false;
  }
  return true;
}

export function resolveEndpoint(config, slot, sym) {
  const ctx = feedCtx(sym, config.overrides);
  if (!ctx) return null;
  const ep = (config.slots[slot] || []).find((e) => endpointMatches(e, ctx));
  return ep ? { endpoint: ep, ctx } : null;
}

// ---- parsers: (text, ctx, endpoint, envRates) -> {price, ts?, payloadTs?}
const PARSERS = {
  "chart-meta"(text, ctx) {
    const meta = parseJson(text)?.chart?.result?.[0]?.meta;
    if (!meta || !echoCheck(meta.symbol, [ctx.code])) fail("parse-fail");
    return { price: num(meta.regularMarketPrice), payloadTs: tsMs(meta.regularMarketTime) };
  },
  "price-field"(text, ctx) {
    const j = parseJson(text);
    echoCheck(j?.symbol, [ctx.sym, ctx.code, ctx.pair]);
    return { price: num(j?.price), payloadTs: tsMs(j?.timestamp ?? j?.ts) };
  },
  "fx-realtime"(text, ctx) {
    const b = parseJson(text)?.["Realtime Currency Exchange Rate"];
    if (!b) fail("parse-fail");
    if (!echoCheck(b["1. From_Currency Code"], [ctx.base])) fail("parse-fail");
    if (!echoCheck(b["3. To_Currency Code"], [ctx.quote])) fail("parse-fail");
    return { price: num(b["5. Exchange Rate"]), payloadTs: tsMs(b["6. Last Refreshed"]) };
  },
  "fx-convert"(text, ctx) {
    const j = parseJson(text);
    echoCheck(j?.query?.from ?? j?.from, [ctx.base]);
    echoCheck(j?.query?.to ?? j?.to, [ctx.quote]);
    return { price: num(j?.result), payloadTs: tsMs(j?.date) };
  },
  "fx-rates"(text, ctx, ep) {
    if (!ctx.base || !ctx.quote) fail("not-applicable");
    const j = parseJson(text);
    const tableBase = (ep.baseCurrency || "USD").toUpperCase();
    echoCheck(j?.base, [tableBase]);
    const rates = j?.rates || {};
    const rateOf = (cur) => (cur === tableBase ? 1 : num(rates[cur]));
    const rb = rateOf(ctx.base), rq = rateOf(ctx.quote);
    if (!(rb > 0) || !(rq > 0)) fail("parse-fail");
    return { price: rq / rb, payloadTs: tsMs(j?.date) };
  },
  "crypto-simple"(text, ctx) {
    const j = parseJson(text);
    const row = j?.[ctx.id];
    // A response naming only other assets is a mixup, not a parse error.
    if (!row) fail(j && Object.keys(j).length ? "symbol-mismatch" : "parse-fail");
    const payloadTs = tsMs(row.last_updated_at);
    return { price: num(row.usd), payloadTs, ts: payloadTs };
  },
  "crypto-asset"(text, ctx) {
    const d = parseJson(text)?.data;
    if (!d) fail("parse-fail");
    const echoed = echoCheck(d.symbol, [ctx.sym]) || echoCheck(d.id, [ctx.id, ctx.slug]);
    if (!echoed) fail("parse-fail");
    return { price: num(d.priceUsd), payloadTs: tsMs(d.timestamp) };
  },
  "dex-pairs"(text, ctx) {
    const pairs = parseJson(text)?.pairs;
    if (!Array.isArray(pairs) || !pairs.length) fail("parse-fail");
    const hit = pairs.find((p) =>
      String(p?.baseToken?.symbol || "").toUpperCase() === ctx.sym ||
      (ctx.id && String(p?.baseToken?.address || "").toLowerCase() === String(ctx.id).toLowerCase()));
    if (!hit) fail("symbol-mismatch");
    return { price: num(hit.priceUsd) };
  },
  "token-attr"(text, ctx) {
    const a = parseJson(text)?.data?.attributes;
    if (!a) fail("parse-fail");
    echoCheck(a.symbol, [ctx.sym]);
    return { price: num(a.price_usd ?? a.priceUsd) };
  },
  "metal-spot"(text, ctx) {
    const j = parseJson(text);
    const rate = j?.rate;
    if (!rate) fail("parse-fail");
    echoCheck(j.metal ?? rate.metal, [ctx.slug, ctx.sym]);
    const cur = j.currency ?? rate.currency;
    if (cur && String(cur).toUpperCase() !== "USD") fail("not-applicable");
    return {
      price: num(rate.price ?? rate.ask ?? rate.bid ?? rate.last),
      payloadTs: tsMs(rate.timestamp ?? j.timestamp),
    };
  },
  "html-commodity"(text, ctx, ep, rates) {
    const t = stripTags(text);
    const m = /(?:rose|fell|climbed|dropped|increased|decreased|gained|slipped|edged|declined|advanced|surged|jumped|eased|held|traded|retreated|rebounded)[^.]{0,40}?\bto\s+([\d,.]+)\s+(USD|CNY)\/(T|Lbs)/i.exec(t);
    if (!m) fail("parse-fail");
    let price = num(m[1]);
    if (m[2].toUpperCase() === "CNY") {
      if (!(rates?.CNY > 0)) fail("rate-missing");
      price = price / rates.CNY;
    }
    // Canonical unit is USD/ton except uranium (USD/lb); normalize both ways
    // (the reference backend took the page unit as-is).
    const perLb = /^lbs$/i.test(m[3]);
    if (perLb && ctx.sym !== "URANIUM") price *= 2204.62;
    if (!perLb && ctx.sym === "URANIUM") price /= 2204.62;
    return { price };
  },
  "html-table-lme"(text, ctx) {
    const order = ["COPPER", "TIN", "LEAD", "ZINC", "ALUMINUM", "NICKEL"];
    const idx = order.indexOf(ctx.sym);
    if (idx < 0) fail("not-applicable");
    const n = "([\\d,]+(?:\\.\\d+)?)";
    const re = new RegExp(`Copper\\s+${n}\\s+${n}\\s+Tin\\s+${n}\\s+${n}\\s+Lead\\s+${n}\\s+${n}\\s+Zinc\\s+${n}\\s+${n}\\s+Aluminium\\s+${n}\\s+${n}\\s+Nickel\\s+${n}`);
    const m = re.exec(stripTags(text));
    if (!m) fail("parse-fail");
    return { price: num(m[1 + idx * 2]) };
  },
  "html-anchored"(text, ctx, ep) {
    // Anchored extraction only. The reference backend's "first plausible
    // number on the page" scrape is deliberately NOT ported: it can bind
    // another asset's number to this symbol with no echo to catch it.
    const patterns = ep.anchorRegex
      ? [new RegExp(ep.anchorRegex, "i")]
      : [
          /data-test=["']last-price["'][^>]*>\s*\$?\s*([\d,]+(?:\.\d+)?)/i,
          /(?:class|id)=["'][^"']*last-price[^"']*["'][^>]*>\s*\$?\s*([\d,]+(?:\.\d+)?)/i,
        ];
    for (const re of patterns) {
      const m = re.exec(text);
      if (m) return { price: num(m[1]) };
    }
    fail("parse-fail");
  },
  "csv-series"(text, ctx) {
    const rows = String(text).trim().split(/\r?\n/).slice(1)
      .map((l) => l.split(",")).filter((x) => x[1] && x[1] !== "." && num(x[1]) > 0);
    if (!rows.length) fail("parse-fail");
    const [day, value] = rows[rows.length - 1];
    const ts = tsMs(day);
    if (!ts) fail("parse-fail");
    return { price: num(value), ts, payloadTs: ts };
  },
  "monthly-json"(text, ctx) {
    const series = parseJson(text)?.series;
    const pts = series?.[ctx.sym];
    if (!pts?.length) fail(series && Object.keys(series).length ? "symbol-mismatch" : "parse-fail");
    const [day, value] = pts[pts.length - 1];
    const ts = tsMs(day);
    if (!ts) fail("parse-fail");
    return { price: num(value), ts, payloadTs: ts };
  },
  "json-path"(text, ctx, ep) {
    const j = parseJson(text);
    const at = (path) => String(path).split(".").reduce(
      (o, k) => (o === null || o === undefined ? undefined : o[/^\d+$/.test(k) ? Number(k) : k]), j);
    if (ep.symbolPath) echoCheck(at(ep.symbolPath), [ctx.sym, ctx.code, ctx.slug, ctx.id, ctx.pair]);
    const payloadTs = ep.tsPath ? tsMs(at(ep.tsPath)) : null;
    return { price: num(at(ep.pricePath)), payloadTs };
  },
};

// ---- fetch core -----------------------------------------------------------
async function fetchOnce(fetchFn, url, init, timeoutMs, stats) {
  const controller = new AbortController();
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => { controller.abort(); reject(new FeedError("timeout")); }, timeoutMs);
  });
  try {
    stats.httpRequests++;
    return await Promise.race([fetchFn(url, { ...init, signal: controller.signal }), timeout]);
  } catch (e) {
    if (e instanceof FeedError) { stats.timeouts++; throw e; }
    if (e?.name === "AbortError") { stats.timeouts++; fail("timeout"); }
    fail("network-error");
  } finally {
    clearTimeout(timer);
  }
}

export function createSlotFetcher(env = {}, deps = {}) {
  const config = deps.config || parseSlotConfig(env);
  const fetchFn = deps.fetch || fetch;
  const sleep = deps.sleep || ((ms) => new Promise((r) => setTimeout(r, ms)));
  const random = deps.random || Math.random;
  const now = deps.now || Date.now;
  const rates = deps.rates || parseEnvJson(env, "FEED_RATES_JSON") || {};
  const maxBytes = clamp(env.FEED_MAX_BYTES, 10_000, 10_000_000, 2_000_000);
  const stats = { httpRequests: 0, retries: 0, timeouts: 0 };

  async function fetchSlot(slot, sym) {
    if (!SYMBOLS.has(sym)) fail("symbol-mismatch");
    const resolved = resolveEndpoint(config, slot, sym);
    if (!resolved) fail("slot-not-configured");
    const { endpoint: ep, ctx } = resolved;

    let key = null;
    if (ep.keyEnv) {
      key = env[ep.keyEnv];
      if (!key && (ep.url.includes("{key}") || ep.keyParam || ep.keyHeader)) fail("key-missing");
    }
    let url = ep.url.replace(/\{([a-z]+)\}/g, (_, name) =>
      encodeURIComponent(name === "key" ? key : ctx[name]));
    if (ep.keyParam && key) {
      const u = new URL(url);
      u.searchParams.set(ep.keyParam, key);
      url = u.toString();
    }
    const headers = {
      accept: HTML_SHAPES.has(ep.shape) || ep.shape === "csv-series" ? "text/html, text/plain" : "application/json",
      ...(env.FEED_USER_AGENT ? { "user-agent": env.FEED_USER_AGENT } : {}),
      ...(ep.headers || {}),
      ...(ep.keyHeader && key ? { [ep.keyHeader]: key } : {}),
    };
    const init = { method: "GET", headers, cf: { cacheEverything: false } };

    let lastErr;
    for (let attempt = 0; attempt <= ep.retries; attempt++) {
      if (attempt > 0) {
        stats.retries++;
        await sleep(Math.min(2000, 250 * 2 ** (attempt - 1)) + Math.floor(random() * 100));
      }
      let res;
      try {
        res = await fetchOnce(fetchFn, url, init, ep.timeoutMs, stats);
      } catch (e) {
        lastErr = e;
        if (attempt < ep.retries) continue; // timeout/network: bounded retry
        throw e;
      }
      if (res.status === 429 || res.status >= 500) {
        lastErr = new FeedError(res.status === 429 ? "http-429" : "http-5xx");
        const retryAfter = Number(res.headers?.get?.("retry-after"));
        if (attempt < ep.retries) {
          if (Number.isFinite(retryAfter) && retryAfter > 0) await sleep(Math.min(2000, retryAfter * 1000));
          continue;
        }
        throw lastErr;
      }
      if (!res.ok) fail("http-4xx"); // client error: retrying cannot help
      const buf = await res.arrayBuffer();
      if (buf.byteLength > maxBytes) fail("body-too-large");
      const text = new TextDecoder().decode(buf);
      const parsed = PARSERS[ep.shape](text, ctx, ep, rates);
      const applyFactor = ep.applyFactor ?? FACTOR_BY_DEFAULT.has(ep.shape);
      const factor = ep.factor !== undefined ? num(ep.factor) : applyFactor ? ctx.feed.factor : 1;
      const price = parsed.price * factor;
      if (!Number.isFinite(price) || price <= 0) fail("parse-fail");
      const { min, max } = ctx.feed;
      if (min !== null && max !== null &&
          (price < min / ep.rangeWiden || price > max * ep.rangeWiden)) fail("out-of-range");
      return {
        symbol: sym, price,
        ts: parsed.ts ?? now(),
        payloadTs: parsed.payloadTs ?? null,
      };
    }
    throw lastErr || new FeedError("network-error");
  }

  return {
    fetchSlot, stats,
    slots: Object.keys(config.slots),
    resolve: (slot, sym) => !!resolveEndpoint(config, slot, sym),
  };
}

export async function fetchSlotOnce(env, slot, sym, deps = {}) {
  return createSlotFetcher(env, deps).fetchSlot(slot, sym);
}
