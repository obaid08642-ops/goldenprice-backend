// node embed-badge.test.mjs — local-price embed badge tests.
// Fixtures only: no network, no DB, no live prices.
import assert from "node:assert";
import {
  defaultBadgeConfig, sanitizeBadgeConfig, effectiveBadgeConfig, badgeEnabled,
  buildBadgePayload, renderBadgeHtml, renderBadgeSvg, buildSnippet, mountEmbedBadges,
} from "./embed-badge.js";

// ---- flag: ON by default (Phase 7), env wins, per-variant switches ----
assert.equal(defaultBadgeConfig().enabled, true);
assert.equal(badgeEnabled(defaultBadgeConfig(), "gold-gram"), true);
assert.equal(effectiveBadgeConfig(null, {}).enabled, true);
assert.equal(effectiveBadgeConfig({ enabled: true }, { EMBED_BADGES_ENABLED: "0" }).enabled, false);
assert.equal(effectiveBadgeConfig(null, { EMBED_BADGES_ENABLED: "1" }).enabled, true);
{
  const { config, errors } = sanitizeBadgeConfig({ enabled: true, variants: { fuel: false, popup: true } });
  assert.equal(badgeEnabled(config, "fuel"), false);
  assert.equal(badgeEnabled(config, "spot"), true);
  assert.ok(errors.some((e) => e.includes("popup"))); // pop formats have no registry entry
}

// ---- payload fixtures ----
const GOLD = { sym: "GOLD", slug: "gold", kind: "precious", name: "Gold", pricing: "market", units: [{ key: "gram", f: 1 / 31.1035 }] };
const GAS = { sym: "GASOLINE", slug: "gasoline", kind: "energy", name: "Gasoline", pricing: "administered", units: [{ key: "gallon", f: 1 }, { key: "litre", f: 1 / 3.785411784 }] };
const BTC = { sym: "BTC", slug: "bitcoin", kind: "crypto", name: "Bitcoin", pricing: "market", units: [{ key: "coin", f: 1 }] };
const rates = { USD: 1, EGP: 50, SAR: 3.75 };
const deps = (over = {}) => ({
  asset: GOLD, item: { price: 3110.35, changePct: 1.25 }, rates,
  site: "https://radarprice.org", costsFuel: {}, goldPremium: {}, localFactors: {}, ...over,
});

// Gold gram, board row present: observed price leads, publisher + date shown.
let p = buildBadgePayload({ variant: "gold-gram", cc: "EG", lang: "ar", karat: 24 }, deps({
  goldPremium: { EG: { cur: "EGP", date: "2026-12-10", grams: { 24: 6845 }, src: "شعبة الذهب والمجوهرات" } },
}));
assert.equal(p.basis, "board");
assert.equal(p.valueText, "6,845.00 EGP");
assert.ok(p.note.includes("شعبة الذهب والمجوهرات") && p.note.includes("2026-12-10"));
assert.equal(p.href, "https://radarprice.org/ar/eg/gold/");

// Gold gram, no board, factor present: labelled estimate, factor applied.
p = buildBadgePayload({ variant: "gold-gram", cc: "EG", lang: "en", karat: 24 }, deps({
  localFactors: { EG: { goldGram: { factor: 1.035, date: "2026-12-10" } } },
}));
assert.equal(p.basis, "factor-estimate");
assert.equal(p.value, 100 * 50 * 1.035); // 3110.35/31.1035 = $100/g
assert.ok(p.note.startsWith("Estimate"));

// Gold gram, neither: converted, labelled as such, karat scales.
p = buildBadgePayload({ variant: "gold-gram", cc: "EG", lang: "en", karat: 21 }, deps());
assert.equal(p.basis, "converted");
assert.equal(p.value, 100 * 50 * (21 / 24));
assert.ok(p.note.includes("Converted"));

// Fuel, verified costs row: local price + source + date.
p = buildBadgePayload({ variant: "fuel", cc: "SA", lang: "en" }, deps({
  asset: GAS, item: { price: 3.785411784 },
  costsFuel: { SA: { cur: "SAR", petrol95: 2.33, date: "2026-12-01", src: "Saudi Aramco" } },
}));
assert.equal(p.basis, "local-fuel");
assert.equal(p.valueText, "2.33 SAR");
assert.ok(p.note.includes("Saudi Aramco") && p.note.includes("2026-12-01"));
assert.equal(p.href, "https://radarprice.org/en/sa/gasoline/");

// Fuel, no row: benchmark caption, never "local".
p = buildBadgePayload({ variant: "fuel", cc: "SA", lang: "en" }, deps({ asset: GAS, item: { price: 3.785411784 } }));
assert.equal(p.basis, "benchmark");
assert.ok(p.note.includes("not the local pump price"));

// Spot: converted into local currency.
p = buildBadgePayload({ variant: "spot", cc: "EG", lang: "en" }, deps({ asset: BTC, item: { price: 100000, changePct: -2 } }));
assert.equal(p.basis, "converted");
assert.equal(p.valueText, "5,000,000 EGP");
assert.equal(p.href, "https://radarprice.org/en/eg/bitcoin/");

// Validation / no fabrication.
assert.equal(buildBadgePayload({ variant: "popup", cc: "EG" }, deps()).status, 400);
assert.equal(buildBadgePayload({ variant: "gold-gram", cc: "XX" }, deps()).status, 400);
assert.equal(buildBadgePayload({ variant: "gold-gram", cc: "EG" }, deps({ asset: BTC })).status, 400);
assert.equal(buildBadgePayload({ variant: "spot", cc: "EG" }, deps({ asset: null })).status, 404);
assert.equal(buildBadgePayload({ variant: "spot", cc: "EG" }, deps({ asset: BTC, item: null })).status, 503);

// Render: visible attribution link to the country asset page, honest rel.
p = buildBadgePayload({ variant: "gold-gram", cc: "EG", lang: "ar", karat: 21 }, deps());
const html = renderBadgeHtml(p);
assert.ok(html.includes('href="https://radarprice.org/ar/eg/gold/"'));
assert.ok(html.includes('rel="noopener"') && !html.includes("nofollow") && !html.includes("sponsored"));
assert.ok(html.includes("الأسعار من رادار الأسعار") && html.includes('dir="rtl"'));
const svg = renderBadgeSvg(p);
assert.ok(svg.startsWith("<svg") && svg.includes("الأسعار من رادار الأسعار"));

// ---- snippet generation (exact strings; widget page mirrors these) ----
assert.equal(
  buildSnippet({ method: "iframe", sym: "GOLD", variant: "gold-gram", cc: "EG", lang: "ar", karat: 21, href: "https://radarprice.org/ar/eg/gold/", title: "Gold 21K · per gram · EG" }),
  '<iframe src="https://radarprice.org/embed/GOLD?variant=gold-gram&cc=EG&lang=ar&karat=21" width="300" height="118" style="border:0;border-radius:12px" loading="lazy" title="Gold 21K · per gram · EG"></iframe>\n<p style="font:12px system-ui,sans-serif;margin:4px 0"><a href="https://radarprice.org/ar/eg/gold/">الأسعار من رادار الأسعار</a></p>');
// Optional attribution off: no external link in any method (in-card line stays).
assert.equal(
  buildSnippet({ method: "iframe", sym: "GOLD", variant: "gold-gram", cc: "EG", lang: "ar", karat: 21, href: "https://radarprice.org/ar/eg/gold/", title: "Gold 21K · per gram · EG", attribution: false }),
  '<iframe src="https://radarprice.org/embed/GOLD?variant=gold-gram&cc=EG&lang=ar&karat=21" width="300" height="118" style="border:0;border-radius:12px" loading="lazy" title="Gold 21K · per gram · EG"></iframe>');
assert.equal(
  buildSnippet({ method: "img", sym: "GOLD", variant: "gold-gram", cc: "EG", lang: "ar", karat: 21, href: "https://radarprice.org/ar/eg/gold/", title: "Gold 21K · per gram · EG", attribution: false }),
  '<img src="https://radarprice.org/embed/badge.svg?sym=GOLD&variant=gold-gram&cc=EG&lang=ar&karat=21" width="300" height="118" alt="Gold 21K · per gram · EG — Radar Price" loading="lazy" style="border:0;border-radius:12px">');
assert.equal(
  buildSnippet({ method: "img", sym: "GOLD", variant: "gold-gram", cc: "EG", lang: "ar", karat: 21, href: "https://radarprice.org/ar/eg/gold/", title: "Gold 21K · per gram · EG" }),
  '<a href="https://radarprice.org/ar/eg/gold/" target="_blank" rel="noopener"><img src="https://radarprice.org/embed/badge.svg?sym=GOLD&variant=gold-gram&cc=EG&lang=ar&karat=21" width="300" height="118" alt="Gold 21K · per gram · EG — Radar Price" loading="lazy" style="border:0;border-radius:12px"></a>');
assert.equal(
  buildSnippet({ method: "script", sym: "GASOLINE", variant: "fuel", cc: "SA", lang: "ar" }),
  '<div data-gp-widget="GASOLINE" data-variant="fuel" data-cc="SA" data-lang="ar"></div>\n<script async src="https://radarprice.org/widget.js"></script>');
assert.equal(
  buildSnippet({ method: "script", sym: "GASOLINE", variant: "fuel", cc: "SA", lang: "ar", href: "https://radarprice.org/ar/sa/gasoline/", attribution: false }),
  '<div data-gp-widget="GASOLINE" data-variant="fuel" data-cc="SA" data-lang="ar"></div>\n<script async src="https://radarprice.org/widget.js"></script>');

// ---- routes: flag OFF renders nothing new; flag ON serves + ETag/304 ----
function fakeApp() {
  const routes = {};
  return { routes, get: (path, fn) => { routes[path] = fn; } };
}
function fakeRes() {
  return { statusCode: 200, headers: {}, body: null,
    status(c) { this.statusCode = c; return this; },
    type() { return this; },
    set(h, v) { if (typeof h === "string") this.headers[h] = v; else Object.assign(this.headers, h); return this; },
    json(o) { this.body = o; return this; },
    send(b) { this.body = b; return this; },
    end() { this.body = ""; return this; } };
}
const mount = (cfg) => {
  const app = fakeApp();
  const api = mountEmbedBadges({
    app, limited: () => false, clientIp: () => "203.0.113.1",
    getOverview: async () => ({ items: { GOLD: { price: 3110.35, changePct: 1.25 } } }),
    getRates: () => ({ rates }), bySym: { GOLD },
    loadConfig: async () => cfg, site: "https://radarprice.org",
    // Hermetic: empty local rows, so the converted-price assertion below
    // cannot be hijacked by a real board/fuel row in web/src/data.
    localData: { costsFuel: {}, goldPremium: {}, localFactors: {} },
  });
  return { app, api };
};
{
  // OFF: handleBadge declines (legacy card renders), badge.svg 404s,
  // public config reports disabled.
  const { app, api } = mount({ ...defaultBadgeConfig(), enabled: false });
  const req = { query: { variant: "gold-gram", cc: "EG", lang: "ar", karat: "21" }, headers: {} };
  assert.equal(await api.handleBadge(req, fakeRes(), "GOLD"), false);
  const res = fakeRes();
  await app.routes["/embed/badge.svg"]({ query: { sym: "GOLD", variant: "gold-gram", cc: "EG" }, headers: {} }, res);
  assert.equal(res.statusCode, 404);
  const cfgRes = fakeRes();
  await app.routes["/api/embed-badges"]({}, cfgRes);
  assert.equal(cfgRes.body.enabled, false);
  assert.equal(cfgRes.headers["Cache-Control"], "public, max-age=300");
}
{
  // ON: badge HTML + ETag, conditional request 304s, SVG serves.
  const { app, api } = mount({ enabled: true, variants: { "gold-gram": true, fuel: true, spot: true } });
  const req = { query: { variant: "gold-gram", cc: "EG", lang: "en", karat: "24" }, headers: {} };
  const res = fakeRes();
  assert.equal(await api.handleBadge(req, res, "GOLD"), true);
  assert.equal(res.statusCode, 200);
  assert.ok(res.body.includes("5,000.00 EGP") && res.headers.ETag && res.headers["Cache-Control"].includes("s-maxage=300"));
  const res304 = fakeRes();
  await api.handleBadge({ ...req, headers: { "if-none-match": res.headers.ETag } }, res304, "GOLD");
  assert.equal(res304.statusCode, 304);
  const svgRes = fakeRes();
  await app.routes["/embed/badge.svg"]({ query: { sym: "GOLD", variant: "gold-gram", cc: "EG", lang: "en" }, headers: {} }, svgRes);
  assert.equal(svgRes.statusCode, 200);
  assert.ok(svgRes.headers["Content-Type"].startsWith("image/svg+xml"));
}

console.log("embed-badge.test.mjs OK");
