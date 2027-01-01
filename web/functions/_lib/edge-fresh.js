// Edge fresh-price injection (Phase 2 slice D).
//
// Baked HTML carries the price from build time; the deploy gate fires at
// most every 150 min and HTML is edge-cached s-maxage=900, so a no-JS
// crawler / AI citation fetcher read a price up to ~3h old while the page
// said "today/live" (audit 07 HIGH-1). This module rewrites ONLY the
// build-time-marked placeholders (data-edge-*) in hero / direct-answer /
// FAQ / meta description / JSON-LD with the freshest snapshot figure, at
// request time, streaming via HTMLRewriter (no whole-page buffering).
//
// No cloaking: the same injection runs for every visitor, bot or human,
// and the injected figure is the same one live.ts polls into the page a
// second later. Fail-open everywhere: any snapshot/parse/transform error
// serves the baked HTML untouched.
//
// Snapshot source:
//   env.SNAPSHOT_URL set  -> the pusher's latest.json POINTER
//                            { seq, updated, key: "snapshot/<seq>.json",
//                              sha256, bytes } (snapshot-push.js), followed
//                            one hop to the immutable epoch document
//                            { seq, updated, items: {SYM:{price,t,...}},
//                              rates: { base, rates: {...} } }. A URL that
//                            already serves the full document (no pointer
//                            key) is accepted as-is, back-compatible.
//   unset (today)         -> origin /api/overview + /api/rates, fetched
//                            through the Cloudflare cache (cf.cacheTtl)
//                            so origin egress stays ~1 fetch / colo / TTL,
//                            never 1 per pageview.
// A stale-if-error copy is kept in the Cache API: if the origin/R2 fetch
// fails, the last good snapshot (declared by its own timestamps, which
// are what get injected) is used; if there is none, baked HTML stands.

export const SNAPSHOT_TTL_MS = 30_000; // isolate-memory freshness window
export const SNAPSHOT_FETCH_TIMEOUT_MS = 800; // latency budget: fail open fast
const STALE_CACHE_KEY = "https://edge-fresh.invalid/snapshot-v1";
const MAX_SNAPSHOT_BYTES = 2 * 1024 * 1024;

// ---- formatting: byte-parity with web/src/lib/format.ts fmt() ----
export function digitsFor(v) {
  if (v >= 100000) return 0;
  if (v >= 10) return 2;
  if (v >= 0.0001 || v === 0) return 4;
  return Math.min(10, Math.ceil(-Math.log10(v)) + 3);
}
const nfCache = new Map();
export function fmtPrice(lang, v) {
  if (v == null || !Number.isFinite(v)) return null;
  const d = digitsFor(Math.abs(v));
  const key = `${lang}|${d}`;
  let f = nfCache.get(key);
  if (!f) {
    try { f = new Intl.NumberFormat(`${lang}-u-nu-latn`, { minimumFractionDigits: d, maximumFractionDigits: d }); }
    catch { f = new Intl.NumberFormat("en-u-nu-latn", { minimumFractionDigits: d, maximumFractionDigits: d }); }
    nfCache.set(key, f);
  }
  if (v !== 0 && Math.abs(v) < 0.5 * 10 ** -d) return `${v > 0 ? "<" : ">-"}${f.format(10 ** -d)}`;
  return f.format(v === 0 ? 0 : v);
}
export const absStamp = (ms) =>
  typeof ms === "number" && Number.isFinite(ms) && ms > 0
    ? `${new Date(ms).toISOString().slice(0, 10)} ${new Date(ms).toISOString().slice(11, 16)} UTC` : null;
export const isoOf = (ms) =>
  typeof ms === "number" && Number.isFinite(ms) && ms > 0 ? new Date(ms).toISOString() : null;

const escHtml = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

// HTMLRewriter (lol-html) getAttribute returns the RAW attribute source —
// character references are NOT decoded, unlike DOM getAttribute. The hero
// suffix ships as data-edge-suffix="&lt;small&gt;EGP&lt;/small&gt;", so the
// handler received that literal string and setInnerContent(html:true)
// printed "<small>EGP</small>" as visible text in the price box (live
// 2027-01-01). Decode the references build-time escHtml/Astro can emit
// (named + numeric) before any template/suffix/prefix is used. Single
// pass: "&amp;lt;" decodes to "&lt;", never to "<".
export const decodeEntities = (s) => typeof s !== "string" ? s : s.replace(
  /&(#x[0-9a-fA-F]+|#\d+|amp|lt|gt|quot|apos);/g,
  (m, body) => {
    if (body[0] === "#") {
      const cp = body[1] === "x" ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10);
      return cp > 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : m;
    }
    return { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" }[body];
  });

// ---- placeholder config (build-time data-edge-* attributes) ----
// data-edge-sym   catalog symbol, e.g. GOLD
// data-edge-mode  local | global | raw   (raw = index points / FX pair /
//                 native-currency quote, no conversion)
// data-edge-cur   page currency code (local mode)
// data-edge-native listing currency code for stocks (local mode divisor)
// data-edge-factor perUnit multiplier for the page unit (local/global)
// data-edge-lang  BCP-47 tag for number formatting
// data-edge-tpl   text template with {p} (formatted price) and/or {t}
//                 (absolute UTC stamp) — answer/FAQ/stamp/meta nodes
// data-edge-suffix literal HTML suffix kept after the number (hero <small>)
export function configFromAttrs(get) {
  const sym = get("data-edge-sym");
  if (!sym || !/^[A-Z0-9._-]{1,24}$/.test(sym)) return null;
  const factor = Number(get("data-edge-factor"));
  return {
    sym,
    mode: ["local", "global", "raw"].includes(get("data-edge-mode")) ? get("data-edge-mode") : "raw",
    cur: get("data-edge-cur") || null,
    native: get("data-edge-native") || null,
    factor: Number.isFinite(factor) && factor > 0 ? factor : 1,
    lang: get("data-edge-lang") || "en",
    tpl: decodeEntities(get("data-edge-tpl")) || null,
    suffix: decodeEntities(get("data-edge-suffix")) || "",
    prefix: decodeEntities(get("data-edge-prefix")) || "",
  };
}

/** Convert a snapshot item to the page figure, mirroring render.ts local():
 *  native-currency stocks convert through USD rates with no unit factor;
 *  everything else is price * unitFactor * pageRate; global is the USD
 *  figure per unit; raw is the quote itself. Null = do not inject. */
export function convertPrice(cfg, item, rates) {
  const price = item?.price;
  if (typeof price !== "number" || !Number.isFinite(price) || price <= 0) return null;
  if (cfg.mode === "raw") return price;
  if (cfg.mode === "global") return price * cfg.factor;
  const rate = rates?.[cfg.cur];
  if (typeof rate !== "number" || !Number.isFinite(rate) || rate <= 0) return null;
  if (cfg.native) {
    const nr = rates?.[cfg.native];
    if (typeof nr !== "number" || !Number.isFinite(nr) || nr <= 0) return null;
    return (price / nr) * rate;
  }
  return price * cfg.factor * rate;
}

export function renderTemplate(cfg, item, rates, fallbackStampMs) {
  const value = convertPrice(cfg, item, rates);
  const formatted = value == null ? null : fmtPrice(cfg.lang, value);
  if (formatted == null) return null;
  if (!cfg.tpl) return `${cfg.prefix}${formatted}${cfg.suffix}`;
  // The updated-chip template is "{t}"-only and snapshot items do not
  // always carry t (the pusher copies it only when the overview item has
  // one): the chip rendered "Updated " with the stamp silently emptied
  // (live 2027-01-01). Fall back to the snapshot's own assembly stamp;
  // with neither, refuse injection so the baked chip stands instead of
  // a broken half-label.
  const stamp = absStamp(item?.t) || absStamp(fallbackStampMs) || "";
  if (!stamp && cfg.tpl.includes("{t}")) return null;
  return cfg.tpl.replaceAll("{p}", formatted).replaceAll("{t}", stamp);
}

// ---- JSON-LD: Dataset values/dateModified, FAQ first answer, WebPage
// dateModified/description. Pure and total: any shape it does not fully
// recognise is returned byte-identical. ----
export function transformJsonLd(text, cfg, item, rates, fallbackStampMs) {
  let doc;
  try { doc = JSON.parse(text); } catch { return text; }
  const value = convertPrice(cfg, item, rates);
  const iso = isoOf(item?.t); // dateModified stays the item's own stamp, never assembly time
  if (value == null && !iso) return text;
  const nodes = Array.isArray(doc) ? doc : [doc];
  let changed = false;
  for (const node of nodes) {
    if (!node || typeof node !== "object") continue;
    if (node["@type"] === "Dataset") {
      if (iso) { node.dateModified = iso; changed = true; }
      if (value != null && Array.isArray(node.variableMeasured)) {
        // First PropertyValue is the page-currency figure (when present),
        // last is the native/USD quote — mirror AssetPage emission order.
        const local = node.variableMeasured.find((v) => v && v.unitText === cfg.cur);
        if (local) { local.value = value; changed = true; }
        const native = node.variableMeasured[node.variableMeasured.length - 1];
        if (native && typeof item?.price === "number") { native.value = item.price; changed = true; }
      }
    } else if (node["@type"] === "FAQPage" && cfg.tpl && value != null) {
      const first = Array.isArray(node.mainEntity) ? node.mainEntity[0] : null;
      const rendered = renderTemplate(cfg, item, rates, fallbackStampMs);
      if (first?.acceptedAnswer && rendered) { first.acceptedAnswer.text = rendered; changed = true; }
    } else if (node["@type"] === "WebPage") {
      if (iso) { node.dateModified = iso; changed = true; }
      if (cfg.metaTpl && value != null) {
        const rendered = renderTemplate({ ...cfg, tpl: cfg.metaTpl }, item, rates, fallbackStampMs);
        if (rendered) { node.description = rendered; changed = true; }
      }
    }
  }
  return changed ? JSON.stringify(doc).replace(/</g, "\\u003c") : text;
}

// ---- snapshot fetching with edge cache + stale-if-error ----
let memo = { at: 0, snap: null };
export function _resetMemoForTests() { memo = { at: 0, snap: null }; }

export function normalizeSnapshot(overview, ratesDoc) {
  const items = overview?.items ?? overview?.overview?.items;
  if (!items || typeof items !== "object") return null;
  let rates = ratesDoc?.rates ?? overview?.rates ?? overview?.overview?.rates ?? null;
  if (rates && typeof rates === "object" && rates.rates && typeof rates.rates === "object") rates = rates.rates;
  if (!rates || typeof rates !== "object") rates = {};
  const updated = overview?.updated ?? overview?.overview?.updated ?? null;
  return { items, rates, updated: typeof updated === "number" ? updated : null };
}

/** Pointer detection + resolution (Phase 13 slice 6). The pusher writes
 *  snapshot/latest.json as a tiny pointer, NOT the full document both
 *  consumers originally expected — pointing SNAPSHOT_URL at latest.json
 *  therefore always failed plausibility and silently fell back. A pointer
 *  is a doc with a string `key` and no `items`. The key is bucket-root
 *  relative ("snapshot/<seq>.json"), so resolve it against the pointer
 *  URL's prefix: strip a trailing "/<first-key-segment>/latest.json"
 *  (or any "/latest.json") before appending, never producing
 *  ".../snapshot/snapshot/<seq>.json". Absolute keys must stay
 *  same-origin; ".." / backslash / non-http(s) keys are rejected.
 *  Returns the epoch URL string, or null when not a usable pointer. */
export function resolveSnapshotPointer(doc, pointerUrl) {
  if (!doc || typeof doc !== "object" || Array.isArray(doc)) return null;
  if (doc.items && typeof doc.items === "object") return null; // full doc
  const key = doc.key;
  if (typeof key !== "string" || !key || key.length > 512) return null;
  if (key.includes("\\") || key.split("/").includes("..")) return null;
  let base;
  try { base = new URL(pointerUrl); } catch { return null; }
  if (base.protocol !== "https:" && base.protocol !== "http:") return null;
  if (/^[a-z][a-z0-9+.-]*:/i.test(key) || key.startsWith("//")) {
    let abs;
    try { abs = new URL(key, base); } catch { return null; }
    return abs.origin === base.origin ? abs.toString() : null;
  }
  if (key.startsWith("/")) return new URL(key, base).toString();
  const clean = key.replace(/^\.\//, "");
  const dir = base.pathname.replace(/\/[^/]*$/, ""); // "/snapshot" or ""
  const firstSeg = clean.split("/")[0];
  const prefix = dir && dir.split("/").pop() === firstSeg
    ? dir.slice(0, dir.length - firstSeg.length - 1) : dir;
  return `${base.origin}${prefix}/${clean}`;
}
export const isSnapshotPointer = (doc) =>
  !!doc && typeof doc === "object" && !Array.isArray(doc) &&
  typeof doc.key === "string" && !(doc.items && typeof doc.items === "object");

async function fetchJsonBounded(url, fetchImpl, cacheTtl = 30) {
  const init = {
    headers: { accept: "application/json" },
    // Cloudflare cache: one origin fetch per colo per TTL window,
    // stale copies may serve while revalidating / on origin error.
    cf: { cacheEverything: true, cacheTtl, cacheTtlByStatus: { "200-299": cacheTtl, "500-599": 0 } },
    signal: typeof AbortSignal !== "undefined" && typeof AbortSignal.timeout === "function"
      ? AbortSignal.timeout(SNAPSHOT_FETCH_TIMEOUT_MS) : undefined,
  };
  const res = await fetchImpl(url, init);
  if (!res || !res.ok) throw new Error(`snapshot ${res?.status}`);
  const declared = Number(res.headers?.get?.("content-length"));
  if (Number.isFinite(declared) && declared > MAX_SNAPSHOT_BYTES) throw new Error("snapshot oversize");
  const text = await res.text();
  if (text.length > MAX_SNAPSHOT_BYTES) throw new Error("snapshot oversize");
  return JSON.parse(text);
}

export async function loadSnapshot(env = {}, deps = {}) {
  const now = deps.now ?? Date.now();
  if (memo.snap && now - memo.at < SNAPSHOT_TTL_MS) return memo.snap;
  const fetchImpl = deps.fetchImpl ?? fetch;
  const cache = deps.cache ?? (typeof caches !== "undefined" ? caches.default : null);
  try {
    let snap;
    if (env.SNAPSHOT_URL) {
      // latest.json pointer -> immutable epoch document (one hop only;
      // a pointer-to-pointer is rejected, never chased). The epoch URL
      // is unique per seq, so it may sit in the colo cache far longer
      // than the pointer.
      let doc = await fetchJsonBounded(env.SNAPSHOT_URL, fetchImpl);
      if (isSnapshotPointer(doc)) {
        const epochUrl = resolveSnapshotPointer(doc, env.SNAPSHOT_URL);
        if (!epochUrl) throw new Error("snapshot pointer unusable");
        const pointerSeq = doc.seq;
        doc = await fetchJsonBounded(epochUrl, fetchImpl, 3600);
        if (isSnapshotPointer(doc)) throw new Error("snapshot pointer chain");
        if (pointerSeq != null && doc?.seq != null && Number(doc.seq) !== Number(pointerSeq))
          throw new Error("snapshot pointer/epoch seq mismatch");
      }
      snap = normalizeSnapshot(doc, doc);
    } else {
      const origin = (env.SNAPSHOT_ORIGIN || "https://api.radarprice.org").replace(/\/$/, "");
      const [overview, rates] = await Promise.all([
        fetchJsonBounded(`${origin}/api/overview`, fetchImpl),
        fetchJsonBounded(`${origin}/api/rates`, fetchImpl),
      ]);
      snap = normalizeSnapshot(overview, rates);
    }
    if (!snap || !snap.items.GOLD) throw new Error("snapshot implausible");
    memo = { at: now, snap };
    if (cache && deps.waitUntil) {
      deps.waitUntil(cache.put(STALE_CACHE_KEY, new Response(JSON.stringify(snap), {
        headers: { "content-type": "application/json", "cache-control": "public, max-age=21600" },
      })).catch(() => {}));
    }
    return snap;
  } catch {
    // Stale-if-error: last good snapshot, its own timestamps declare age.
    if (memo.snap) return memo.snap;
    if (cache) {
      try {
        const hit = await cache.match(STALE_CACHE_KEY);
        if (hit) {
          const snap = normalizeSnapshot(await hit.json(), null);
          if (snap) { memo = { at: now, snap }; return snap; }
        }
      } catch { /* fall through to baked HTML */ }
    }
    return null;
  }
}

// ---- HTMLRewriter handlers ----
class PriceElementHandler {
  constructor(snap) { this.snap = snap; }
  element(el) {
    const cfg = configFromAttrs((n) => el.getAttribute(n));
    if (!cfg) return;
    const rendered = renderTemplate(cfg, this.snap.items[cfg.sym], this.snap.rates, this.snap.updated);
    if (rendered == null) return; // baked figure stands
    // Template/suffix markup is build-time first-party content; the only
    // injected values are formatted numbers and UTC stamps.
    el.setInnerContent(cfg.tpl ? escHtml(rendered) : rendered, { html: !cfg.tpl });
    const t = this.snap.items[cfg.sym]?.t ?? this.snap.updated;
    if (typeof t === "number" && t > 0) el.setAttribute("data-edge-asof", new Date(t).toISOString());
  }
}
class MetaHandler {
  constructor(snap) { this.snap = snap; }
  element(el) {
    const cfg = configFromAttrs((n) => el.getAttribute(n));
    if (!cfg?.tpl) return;
    const rendered = renderTemplate(cfg, this.snap.items[cfg.sym], this.snap.rates, this.snap.updated);
    if (rendered != null) el.setAttribute("content", rendered);
  }
}
class JsonLdHandler {
  constructor(snap) { this.snap = snap; this.buf = ""; this.cfg = null; }
  element(el) {
    this.cfg = configFromAttrs((n) => el.getAttribute(n));
    if (this.cfg) this.cfg.metaTpl = decodeEntities(el.getAttribute("data-edge-meta-tpl")) || null;
  }
  text(chunk) {
    if (!this.cfg) return;
    this.buf += chunk.text;
    if (chunk.lastInTextNode) {
      const out = transformJsonLd(this.buf, this.cfg, this.snap.items[this.cfg.sym], this.snap.rates, this.snap.updated);
      chunk.replace(out, { html: true });
      this.buf = "";
    } else {
      chunk.remove();
    }
  }
}

export function injectFresh(response, snap, Rewriter = globalThis.HTMLRewriter) {
  if (!snap || typeof Rewriter !== "function") return response;
  return new Rewriter()
    .on("[data-edge-price]", new PriceElementHandler(snap))
    .on("meta[data-edge-meta]", new MetaHandler(snap))
    .on('script[type="application/ld+json"][data-edge-jsonld]', new JsonLdHandler(snap))
    .transform(response);
}

/** Only pages that carry placeholders: asset + tail + country home
 *  (gold hero). Everything else passes through untouched — and, once the
 *  zone cache rule is on (owner deploy step), cache HITs never invoke
 *  this Function at all. */
export function isInjectablePath(pathname) {
  const seg = pathname.split("/").filter(Boolean);
  if (seg.length === 2) return true; // /{lang}/{cc}/ home (gold hero)
  if (seg.length === 3) return true; // /{lang}/{cc}/{slug}/ and /{lang}/p/{slug}/
  return false;
}
