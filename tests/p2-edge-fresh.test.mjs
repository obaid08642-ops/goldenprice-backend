// Phase 2 slice D: edge fresh-price injection transform + fallback.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  _resetMemoForTests, convertPrice, fmtPrice, injectFresh, isInjectablePath,
  loadSnapshot, normalizeSnapshot, renderTemplate, transformJsonLd,
  resolveSnapshotPointer, isSnapshotPointer,
} from "../web/functions/_lib/edge-fresh.js";
import { onRequest } from "../web/functions/_middleware.js";

const T = Date.UTC(2026, 11, 31, 10, 30);
const snap = {
  updated: T,
  items: {
    GOLD: { price: 2600, t: T },
    STOCKX: { price: 25, t: T },
    SPX: { price: 6000.5, t: T },
  },
  rates: { USD: 1, EGP: 50, SAR: 3.75 },
};
const goldCfg = { sym: "GOLD", mode: "local", cur: "EGP", native: null, factor: 1 / 31.1034768, lang: "ar", tpl: null, suffix: "<small>EGP</small>", prefix: "" };

test("convert: local gram price = USD/oz * factor * rate", () => {
  const v = convertPrice(goldCfg, snap.items.GOLD, snap.rates);
  assert.ok(Math.abs(v - (2600 / 31.1034768) * 50) < 1e-9);
});

test("convert: native-currency stock divides by native rate first", () => {
  const cfg = { sym: "STOCKX", mode: "local", cur: "EGP", native: "SAR", factor: 1, lang: "en" };
  assert.ok(Math.abs(convertPrice(cfg, snap.items.STOCKX, snap.rates) - (25 / 3.75) * 50) < 1e-9);
});

test("convert: global and raw, missing rate/price refuse injection", () => {
  assert.equal(convertPrice({ ...goldCfg, mode: "global" }, snap.items.GOLD, snap.rates), 2600 * goldCfg.factor);
  assert.equal(convertPrice({ sym: "SPX", mode: "raw", factor: 1 }, snap.items.SPX, {}), 6000.5);
  assert.equal(convertPrice(goldCfg, snap.items.GOLD, {}), null);
  assert.equal(convertPrice(goldCfg, { price: null }, snap.rates), null);
  assert.equal(convertPrice(goldCfg, { price: -5 }, snap.rates), null);
});

test("fmt parity with web format.ts adaptive digits", () => {
  assert.equal(fmtPrice("en", 1234.567), "1,234.57");
  assert.equal(fmtPrice("en", 0.86414), "0.8641");
  assert.equal(fmtPrice("en", 150000.4), "150,000");
  assert.equal(fmtPrice("en", null), null);
});

test("template: {p} and {t} rendered, suffix/prefix kept", () => {
  const out = renderTemplate({ ...goldCfg, tpl: "السعر {p} جنيه · {t}" }, snap.items.GOLD, snap.rates);
  assert.match(out, /السعر 4,179.60 جنيه · 2026-12-31 10:30 UTC/);
  assert.equal(renderTemplate(goldCfg, snap.items.GOLD, snap.rates), "4,179.60<small>EGP</small>");
});

test("jsonld: Dataset value/dateModified, FAQ answer, WebPage updated", () => {
  const doc = JSON.stringify([
    { "@type": "WebPage", description: "old 1", dateModified: "2026-12-30T00:00:00.000Z" },
    { "@type": "FAQPage", mainEntity: [{ "@type": "Question", acceptedAnswer: { "@type": "Answer", text: "old" } }] },
    { "@type": "Dataset", dateModified: "2026-12-30T00:00:00.000Z", variableMeasured: [
      { "@type": "PropertyValue", value: 1, unitText: "EGP" },
      { "@type": "PropertyValue", value: 2, unitText: "USD" },
    ] },
  ]);
  const cfg = { ...goldCfg, tpl: "now {p}", metaTpl: "desc {p}" };
  const out = JSON.parse(transformJsonLd(doc, cfg, snap.items.GOLD, snap.rates));
  assert.equal(out[0].dateModified, "2026-12-31T10:30:00.000Z");
  assert.match(out[0].description, /^desc 4,179.60$/);
  assert.match(out[1].mainEntity[0].acceptedAnswer.text, /^now /);
  assert.ok(Math.abs(out[2].variableMeasured[0].value - 4179.60) < 0.01);
  assert.equal(out[2].variableMeasured[1].value, 2600);
});

test("jsonld: unparseable / unrecognised shapes byte-identical", () => {
  assert.equal(transformJsonLd("not json", goldCfg, snap.items.GOLD, snap.rates), "not json");
  const other = JSON.stringify([{ "@type": "BreadcrumbList", itemListElement: [] }]);
  assert.equal(transformJsonLd(other, goldCfg, snap.items.GOLD, snap.rates), other);
});

test("normalize: origin pair and Phase-4 single document both accepted", () => {
  const a = normalizeSnapshot({ updated: T, items: snap.items }, { rates: snap.rates });
  assert.equal(a.rates.EGP, 50);
  const b = normalizeSnapshot({ updated: T, items: snap.items, rates: snap.rates }, null);
  assert.equal(b.items.GOLD.price, 2600);
  assert.equal(normalizeSnapshot({}, null), null);
});

test("loadSnapshot: origin fetch, memoised; failure falls to stale cache; none -> null", async () => {
  _resetMemoForTests();
  let calls = 0;
  const fetchImpl = async (url) => {
    calls++;
    const body = url.endsWith("/api/rates") ? { rates: snap.rates } : { updated: T, items: snap.items };
    return new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
  };
  const s1 = await loadSnapshot({}, { fetchImpl, now: 1000, cache: null });
  const s2 = await loadSnapshot({}, { fetchImpl, now: 2000, cache: null });
  assert.equal(s1.items.GOLD.price, 2600);
  assert.equal(s2, s1);
  assert.equal(calls, 2); // overview+rates once, memo serves the second

  _resetMemoForTests();
  const dead = async () => { throw new Error("down"); };
  const staleCache = { match: async () => new Response(JSON.stringify(snap)), put: async () => {} };
  const s3 = await loadSnapshot({}, { fetchImpl: dead, now: 5000, cache: staleCache });
  assert.equal(s3.items.GOLD.price, 2600); // stale-if-error

  _resetMemoForTests();
  const s4 = await loadSnapshot({}, { fetchImpl: dead, now: 9000, cache: null });
  assert.equal(s4, null); // fail open to baked HTML
});

test("loadSnapshot: SNAPSHOT_URL (Phase 4 R2) single-document swap", async () => {
  _resetMemoForTests();
  const fetchImpl = async () => new Response(JSON.stringify(snap), { status: 200 });
  const s = await loadSnapshot({ SNAPSHOT_URL: "https://snap.example/latest.json" }, { fetchImpl, now: 1000, cache: null });
  assert.equal(s.rates.SAR, 3.75);
});

test("isInjectablePath: asset/home/tail only", () => {
  assert.equal(isInjectablePath("/ar/eg/gold/"), true);
  assert.equal(isInjectablePath("/ar/eg/"), true);
  assert.equal(isInjectablePath("/en/p/bitcoin/"), true);
  assert.equal(isInjectablePath("/ar/eg/gold/cities/cairo/"), false);
  assert.equal(isInjectablePath("/robots.txt"), false);
  assert.equal(isInjectablePath("/"), false);
});

// Minimal HTMLRewriter double: records handlers, applies element/text
// transforms to a fixture string by regex-free manual dispatch.
class FakeRewriter {
  constructor() { this.handlers = []; }
  on(sel, h) { this.handlers.push([sel, h]); return this; }
  transform(res) { res.__handlers = this.handlers; return res; }
}

test("injectFresh: registers price/meta/jsonld handlers; no snapshot = untouched", () => {
  const res = new Response("<html></html>", { headers: { "content-type": "text/html" } });
  const out = injectFresh(res, snap, FakeRewriter);
  assert.deepEqual(out.__handlers.map(([s]) => s), [
    "[data-edge-price]", "meta[data-edge-meta]", 'script[type="application/ld+json"][data-edge-jsonld]',
  ]);
  const res2 = new Response("<html></html>");
  assert.equal(injectFresh(res2, null, FakeRewriter), res2);
});

test("handlers: hero element inner content replaced with fresh figure", () => {
  const res = new Response("<html></html>");
  const [, handler] = injectFresh(res, snap, FakeRewriter).__handlers[0];
  const attrs = {
    "data-edge-sym": "GOLD", "data-edge-mode": "local", "data-edge-cur": "EGP",
    "data-edge-factor": String(1 / 31.1034768), "data-edge-lang": "ar",
    // Real HTMLRewriter getAttribute returns raw source, entities undecoded
    // (lol-html) — the mock must too, or the live "<small>EGP</small>"
    // literal-text price-box defect (2027-01-01) passes unseen.
    "data-edge-suffix": "&lt;small&gt;EGP&lt;/small&gt;",
  };
  let inner = null, asof = null;
  handler.element({
    getAttribute: (n) => attrs[n] ?? null,
    setInnerContent: (v) => { inner = v; },
    setAttribute: (n, v) => { if (n === "data-edge-asof") asof = v; },
  });
  assert.equal(inner, "4,179.60<small>EGP</small>");
  assert.equal(asof, "2026-12-31T10:30:00.000Z");
});

test("middleware: kill switch and non-asset paths pass through; snapshot failure serves baked", async () => {
  const baked = () => new Response("<html>baked</html>", { headers: { "content-type": "text/html" } });
  const ctx = (url, env = {}) => ({ request: new Request(url), env, next: async () => baked(), waitUntil: () => {} });
  assert.equal(await (await onRequest(ctx("https://radarprice.org/ar/eg/gold/", { EDGE_FRESH: "off" }))).text(), "<html>baked</html>");
  assert.equal(await (await onRequest(ctx("https://radarprice.org/robots.txt"))).text(), "<html>baked</html>");
  // No HTMLRewriter in Node + unreachable origin stubbed via env origin:
  // loadSnapshot fails -> baked HTML, status/headers untouched.
  _resetMemoForTests();
  const out = await onRequest(ctx("https://radarprice.org/ar/eg/gold/", { SNAPSHOT_URL: "https://127.0.0.1:9/x.json" }));
  assert.equal(out.status, 200);
  assert.equal(await out.text(), "<html>baked</html>");
});

test("pointer: latest.json followed to epoch doc, key resolved relative (slice 6)", async () => {
  const ptr = { v: 1, seq: 42, updated: T, key: "snapshot/42.json", sha256: "x", bytes: 1 };
  assert.equal(isSnapshotPointer(ptr), true);
  assert.equal(isSnapshotPointer(snap), false);
  // bucket-root key must not double the snapshot/ segment, prefixes kept
  assert.equal(resolveSnapshotPointer(ptr, "https://snapshot.radarprice.org/snapshot/latest.json"),
    "https://snapshot.radarprice.org/snapshot/42.json");
  assert.equal(resolveSnapshotPointer(ptr, "https://cdn.example/bucket/snapshot/latest.json"),
    "https://cdn.example/bucket/snapshot/42.json");
  assert.equal(resolveSnapshotPointer(ptr, "https://cdn.example/latest.json"),
    "https://cdn.example/snapshot/42.json");
  assert.equal(resolveSnapshotPointer({ key: "42.json" }, "https://cdn.example/snap/latest.json"),
    "https://cdn.example/snap/42.json");
  assert.equal(resolveSnapshotPointer({ key: "/snapshot/42.json" }, "https://cdn.example/x/latest.json"),
    "https://cdn.example/snapshot/42.json");
  // hostile keys rejected
  assert.equal(resolveSnapshotPointer({ key: "../secret.json" }, "https://cdn.example/snapshot/latest.json"), null);
  assert.equal(resolveSnapshotPointer({ key: "https://evil.example/snapshot/42.json" }, "https://cdn.example/snapshot/latest.json"), null);
  assert.equal(resolveSnapshotPointer({ key: "//evil.example/x.json" }, "https://cdn.example/snapshot/latest.json"), null);

  _resetMemoForTests();
  const seen = [];
  const epoch = { seq: 42, updated: T, items: snap.items, rates: { base: "USD", rates: snap.rates, updated: T } };
  const fetchImpl = async (url) => {
    seen.push(url);
    return new Response(JSON.stringify(url.endsWith("latest.json") ? ptr : epoch), { status: 200 });
  };
  const s = await loadSnapshot(
    { SNAPSHOT_URL: "https://snapshot.radarprice.org/snapshot/latest.json" },
    { fetchImpl, now: 1000, cache: null });
  assert.deepEqual(seen, [
    "https://snapshot.radarprice.org/snapshot/latest.json",
    "https://snapshot.radarprice.org/snapshot/42.json",
  ]);
  assert.equal(s.items.GOLD.price, 2600);
  assert.equal(s.rates.EGP, 50); // nested rates doc unwrapped

  // pointer chain and seq mismatch fail open to baked HTML (null)
  for (const badEpoch of [{ key: "snapshot/43.json" }, { ...epoch, seq: 99 }]) {
    _resetMemoForTests();
    const bad = async (url) => new Response(
      JSON.stringify(url.endsWith("latest.json") ? ptr : badEpoch), { status: 200 });
    assert.equal(await loadSnapshot(
      { SNAPSHOT_URL: "https://snapshot.radarprice.org/snapshot/latest.json" },
      { fetchImpl: bad, now: 2000, cache: null }), null);
  }
});

test("entities: raw attribute source decoded once (hero small / tpl / meta)", async () => {
  const { configFromAttrs, decodeEntities } = await import("../web/functions/_lib/edge-fresh.js");
  const cfg = configFromAttrs((n) => ({
    "data-edge-sym": "GOLD", "data-edge-mode": "local", "data-edge-cur": "EGP",
    "data-edge-factor": "0.03215072258749015", "data-edge-lang": "ar",
    "data-edge-suffix": "&lt;small&gt;EGP&lt;/small&gt;",
  }[n] ?? null));
  assert.equal(cfg.suffix, "<small>EGP</small>");
  assert.equal(renderTemplate(cfg, { price: 3526.34 }, { EGP: 53.36 }), "6,049.66<small>EGP</small>");
  assert.equal(decodeEntities("&amp;lt; &quot;x&quot; &#39;y&#x27; &unknown;"), "&lt; \"x\" 'y' &unknown;");
});

test("chip stamp: snapshot assembly fallback; no stamp leaves baked chip", () => {
  const cfg = { sym: "GOLD", mode: "raw", factor: 1, lang: "ar", tpl: "تم التحديث {t}", suffix: "", prefix: "" };
  // Item without t (pusher copies it only when present): assembly stamp.
  assert.equal(renderTemplate(cfg, { price: 2600 }, {}, T), "تم التحديث 2026-12-31 10:30 UTC");
  // Neither stamp: refuse, never render the half-label "تم التحديث ".
  assert.equal(renderTemplate(cfg, { price: 2600 }, {}), null);
  // Item stamp still wins over the fallback.
  assert.equal(renderTemplate(cfg, { price: 2600, t: T }, {}, T + 3600e3), "تم التحديث 2026-12-31 10:30 UTC");
});

test("middleware: uppercase redirect excludes /_astro/ and static assets (live 301->404)", async () => {
  const baked = () => new Response("<html>baked</html>", { headers: { "content-type": "text/html" } });
  const ctx = (url, env = {}) => ({ request: new Request(url), env, next: async () => baked(), waitUntil: () => {} });
  // Case-sensitive hashed Astro asset: must pass through untouched, not
  // 301 to the lowercase name (which 404s — live both domains 2027-01-01).
  for (const asset of [
    "https://radarprice.org/_astro/AssetPage.astro_astro_type_script_index_0_lang.BdIlS287.js",
    "https://radarprice.org/_astro/Base.XyZ123.css",
    "https://radarprice.org/fonts/Inter-Bold.WOFF2",
    "https://radarprice.org/OG.PNG",
    "https://radarprice.org/.well-known/Security.TXT",
  ]) {
    const out = await onRequest(ctx(asset));
    assert.equal(out.status, 200, asset);
    assert.equal(out.headers.get("location"), null, asset);
  }
  // Duplicate slashes on an asset collapse without touching case.
  const dup = await onRequest(ctx("https://radarprice.org/_astro//AssetPage.BdIlS287.js"));
  assert.equal(dup.status, 301);
  assert.equal(dup.headers.get("location"), "https://radarprice.org/_astro/AssetPage.BdIlS287.js");
  // Page routes still canonicalize to lowercase (Phase 8 SEO intent).
  for (const [from, to] of [
    ["https://radarprice.org/EN/US/GOLD/", "https://radarprice.org/en/us/gold/"],
    ["https://radarprice.org//AR//EG//", "https://radarprice.org/ar/eg/"],
    ["https://radarprice.org/EN/US/GOLD.HTML", "https://radarprice.org/en/us/gold.html"],
  ]) {
    const out = await onRequest(ctx(from));
    assert.equal(out.status, 301, from);
    assert.equal(out.headers.get("location"), to, from);
  }
});
