// test-card.mjs — fixture tests for card.js share-card routes.
// Run from the repo root:  node test-card.mjs
// No network, no DB: mountCard / mountBriefCard are driven through a fake
// express app with stubbed data sources, in the #348 matrix style:
// {en, ar, ka, om} x {asset, brief} x {image, HTML}.
//
// Host-awareness contract (mirror of web/src/data/languages.ts hostOf /
// absLangUrl): landing-page targets for world-hosted languages (ka, om, …)
// point at world.radarprice.org directly; main-hosted languages (en, ar, …)
// keep the apex URLs they had before. The PNG variant is untouched by the
// landing logic (PNG magic + image/png + Vary: Accept asserted for every
// case; byte-identity vs the pre-fix renderer was verified separately by
// hashing both revisions' output over this same fixture matrix).
import assert from "node:assert";
import { mountCard, mountBriefCard } from "./card.js";

let n = 0;
const ok = (name, fn) => { fn(); n++; console.log("PASS", name); };
const okAsync = async (name, fn) => { await fn(); n++; console.log("PASS", name); };

const T = Date.UTC(2026, 11, 5, 12, 0, 0); // fixed item timestamp -> deterministic renders
const getOverview = async () => ({
  items: {
    GOLD: { price: 2400, changePct: 1.25, t: T },
    SILVER: { price: 30, changePct: -0.5, t: T },
  },
});
const getRates = () => ({ rates: { EGP: 50, SAR: 3.75, GEL: 2.7, ETB: 120, PKR: 280, INR: 83, NPR: 133, BDT: 110, GBP: 0.79, KES: 129, USD: 1 } });
const dailyHistory = async () => [
  { date: "2026-12-01", value: 2350 }, { date: "2026-12-02", value: 2360 },
  { date: "2026-12-03", value: 2370 }, { date: "2026-12-04", value: 2380 },
  { date: "2026-12-05", value: 2390 },
];
const getCacheHistory = () => ({});
const deps = { limited: () => false, clientIp: () => "127.0.0.1", getOverview, getRates, dailyHistory, getCacheHistory };

function makeApp() {
  const routes = {};
  return { routes, get: (p, h) => { routes[p] = h; } };
}
function makeRes() {
  return {
    statusCode: 200, headers: {}, body: null,
    set(h) { Object.assign(this.headers, h); return this; },
    status(c) { this.statusCode = c; return this; },
    json(o) { this.body = o; return this; },
    send(b) { this.body = b; return this; },
  };
}

const assetApp = makeApp();
mountCard({ app: assetApp, ...deps });
const briefApp = makeApp();
mountBriefCard({ app: briefApp, ...deps });

const HTML_ACCEPT = "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,*/*;q=0.8";
const IMG_ACCEPT = "image/png,image/*;q=0.8,*/*;q=0.5";

// cc per language: a country the language's card route serves (gold asset).
const CASES = [
  { lang: "en", cc: "EG", host: "https://radarprice.org" },
  { lang: "ar", cc: "EG", host: "https://radarprice.org" },
  { lang: "ka", cc: "GE", host: "https://world.radarprice.org" },
  { lang: "om", cc: "ET", host: "https://world.radarprice.org" },
];

async function callAsset({ lang, cc }, accept) {
  const res = makeRes();
  await assetApp.routes["/api/card/:cc/:file"](
    { params: { cc, file: "gold.png" }, query: { lang }, headers: { accept } }, res);
  return res;
}
async function callBrief({ lang }, accept) {
  const res = makeRes();
  await briefApp.routes["/api/card/brief/today.png"](
    { params: {}, query: { lang }, headers: { accept } }, res);
  return res;
}

for (const c of CASES) {
  await okAsync(`asset HTML landing is host-aware (${c.lang})`, async () => {
    const res = await callAsset(c, HTML_ACCEPT);
    assert.equal(res.statusCode, 200);
    assert.match(res.headers["Content-Type"], /^text\/html/);
    assert.equal(res.headers["Vary"], "Accept");
    const html = String(res.body);
    // "into the site" button + browse link both live on the language's own host
    assert.ok(html.includes(`href="${c.host}/${c.lang}/${c.cc.toLowerCase()}/gold/"`), "target URL host");
    assert.ok(html.includes(`href="${c.host}/${c.lang}/${c.cc.toLowerCase()}/"`), "browse URL host");
    if (c.host === "https://world.radarprice.org") {
      assert.ok(!html.includes(`href="https://radarprice.org/${c.lang}/`), "no apex landing link for a world language");
    }
    // og:image still addresses the card PNG exactly as before (apex API URL)
    assert.ok(html.includes(`https://radarprice.org/api/card/${c.cc.toLowerCase()}/gold.png`), "og:image unchanged");
  });

  await okAsync(`asset PNG variant untouched (${c.lang})`, async () => {
    const res = await callAsset(c, IMG_ACCEPT);
    assert.equal(res.statusCode, 200);
    assert.equal(res.headers["Content-Type"], "image/png");
    assert.equal(res.headers["Vary"], "Accept");
    assert.ok(Buffer.isBuffer(res.body), "PNG body is a Buffer");
    assert.deepEqual([...res.body.subarray(0, 8)], [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], "PNG magic");
    assert.ok(res.body.length > 5000, "PNG has real content");
  });

  await okAsync(`brief HTML landing is host-aware (${c.lang})`, async () => {
    const res = await callBrief(c, HTML_ACCEPT);
    assert.equal(res.statusCode, 200);
    assert.match(res.headers["Content-Type"], /^text\/html/);
    assert.equal(res.headers["Vary"], "Accept");
    const html = String(res.body);
    if (c.lang === "en" || c.lang === "ar") {
      // ar/en keep the EG gold page on the apex, exactly as before
      assert.ok(html.includes(`href="https://radarprice.org/${c.lang}/eg/gold/"`), "brief target unchanged for main languages");
      assert.ok(html.includes(`href="https://radarprice.org/"`), "brief browse unchanged for main languages");
    } else {
      // world languages land on their own host's root, not the apex root
      assert.ok(html.includes(`href="${c.host}/"`), "brief target on world host");
      assert.ok(!html.includes(`href="https://radarprice.org/"`), "no apex landing link for a world language");
    }
    assert.ok(html.includes("https://radarprice.org/api/card/brief/today.png"), "brief og:image unchanged");
  });

  await okAsync(`brief PNG variant untouched (${c.lang})`, async () => {
    const res = await callBrief(c, IMG_ACCEPT);
    assert.equal(res.statusCode, 200);
    assert.equal(res.headers["Content-Type"], "image/png");
    assert.equal(res.headers["Vary"], "Accept");
    assert.ok(Buffer.isBuffer(res.body), "PNG body is a Buffer");
    assert.deepEqual([...res.body.subarray(0, 8)], [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], "PNG magic");
    assert.ok(res.body.length > 5000, "PNG has real content");
  });
}

ok("matrix size is the full 4 langs x 2 cards x 2 variants", () => {
  assert.equal(n, 16);
});

// ---------- share context: ?unit= / ?karat= (2026-12-08) ----------
// Fixture math: GOLD = 2400 USD/oz, SILVER = 30 USD/oz, EGP = 50/USD.
// The HTML landing's context line prints the value as text, so the exact
// rendered price is assertable without OCR; PNGs are asserted by buffer
// (in)equality across parameter variants.
const fmtEn = (v) => {
  const d = v >= 100000 ? 0 : v >= 1 ? 2 : 4;
  return new Intl.NumberFormat("en-US", { minimumFractionDigits: d, maximumFractionDigits: d }).format(v);
};
const OZ_G = 31.1035;
const EG_OUNCE = fmtEn(2400 * 50); // "120,000"
const EG_GRAM = fmtEn((2400 / OZ_G) * 50);
const EG_GRAM_21K = fmtEn((2400 / OZ_G) * 50 * (21 / 24));

async function callAssetQ(query, accept, file = "gold.png", cc = "EG") {
  const res = makeRes();
  await assetApp.routes["/api/card/:cc/:file"](
    { params: { cc, file }, query, headers: { accept } }, res);
  return res;
}

await okAsync("unit=ounce renders the ounce price and names it (og:title + og:image)", async () => {
  const res = await callAssetQ({ lang: "en", unit: "ounce" }, HTML_ACCEPT);
  assert.equal(res.statusCode, 200);
  const html = String(res.body);
  assert.ok(html.includes(`${EG_OUNCE} EGP`), "ounce value in context line");
  assert.ok(html.includes("per ounce in EGP"), "og:title names ounce");
  assert.ok(html.includes("api/card/eg/gold.png?unit=ounce"), "og:image carries the unit");
});

await okAsync("unit=gram renders the gram price and names it", async () => {
  const res = await callAssetQ({ lang: "en", unit: "gram" }, HTML_ACCEPT);
  const html = String(res.body);
  assert.ok(html.includes(`${EG_GRAM} EGP`), "gram value in context line");
  assert.ok(html.includes("per gram in EGP"), "og:title names gram");
  assert.ok(html.includes("api/card/eg/gold.png?unit=gram"), "og:image carries the unit");
  assert.ok(!html.includes(`${EG_OUNCE} EGP`), "ounce value absent");
});

await okAsync("no params renders the country default (EG gram, bare og:image)", async () => {
  const res = await callAssetQ({ lang: "en" }, HTML_ACCEPT);
  const html = String(res.body);
  assert.ok(html.includes(`${EG_GRAM} EGP`), "default gram value for EG");
  assert.ok(html.includes("per gram in EGP"), "og:title names the country default");
  assert.ok(html.includes(`content="https://radarprice.org/api/card/eg/gold.png"`), "og:image stays bare without context");
});

await okAsync("unit variants render different PNGs; repeats are byte-identical", async () => {
  const g1 = await callAssetQ({ lang: "en", unit: "gram" }, IMG_ACCEPT);
  const g2 = await callAssetQ({ lang: "en", unit: "gram" }, IMG_ACCEPT);
  const o1 = await callAssetQ({ lang: "en", unit: "ounce" }, IMG_ACCEPT);
  assert.ok(Buffer.isBuffer(g1.body) && Buffer.isBuffer(o1.body));
  assert.ok(!g1.body.equals(o1.body), "gram PNG differs from ounce PNG");
  assert.ok(g1.body.equals(g2.body), "gram PNG stable across repeats (cache key includes unit)");
});

await okAsync("karat=21 prices per gram x 21/24 and names the karat", async () => {
  const res = await callAssetQ({ lang: "en", karat: "21" }, HTML_ACCEPT);
  const html = String(res.body);
  assert.ok(html.includes(`${EG_GRAM_21K} EGP`), "21K gram value in context line");
  assert.ok(html.includes("21K"), "og:title names the karat");
  assert.ok(html.includes("api/card/eg/gold.png?karat=21"), "og:image carries the karat");
  const withUnit = await callAssetQ({ lang: "en", unit: "gram", karat: "21" }, HTML_ACCEPT);
  assert.ok(String(withUnit.body).includes(`${EG_GRAM_21K} EGP`), "unit=gram&karat=21 agrees with karat alone");
});

await okAsync("invalid unit / karat fall back to the country default, never honoured blindly", async () => {
  const badUnit = await callAssetQ({ lang: "en", unit: "parsec" }, HTML_ACCEPT);
  assert.ok(String(badUnit.body).includes(`${EG_GRAM} EGP`), "unit=parsec -> EG gram default");
  const badKarat = await callAssetQ({ lang: "en", karat: "99" }, HTML_ACCEPT);
  assert.ok(String(badKarat.body).includes(`${EG_GRAM} EGP`), "karat=99 -> EG gram default");
  assert.ok(!String(badKarat.body).includes("karat=99"), "invalid karat not propagated to og:image");
  const silverKarat = await callAssetQ({ lang: "en", karat: "21" }, HTML_ACCEPT, "silver.png");
  assert.ok(String(silverKarat.body).includes(`${fmtEn((30 / OZ_G) * 50)} EGP`), "karat ignored for silver (purities, not karats); EG silver defaults to gram");
});

await okAsync("share route (bare slug) always answers the OG document", async () => {
  for (const accept of [IMG_ACCEPT, HTML_ACCEPT]) {
    const res = await callAssetQ({ lang: "en", unit: "gram" }, accept, "gold");
    assert.equal(res.statusCode, 200);
    assert.match(res.headers["Content-Type"], /^text\/html/);
    const html = String(res.body);
    assert.ok(html.includes("per gram in EGP"), "share document names the unit");
    assert.ok(html.includes(`og:url" content="https://radarprice.org/en/eg/gold/"`), "og:url is the asset page");
    assert.ok(html.includes("api/card/eg/gold.png?unit=gram"), "og:image carries the context");
  }
  const missing = await callAssetQ({ lang: "en" }, HTML_ACCEPT, "nope");
  assert.equal(missing.statusCode, 404, "unknown share slug 404s");
});

// ---------- per-country default units + tola / g10 (2026-12-08) ----------
// ?unit= validates against the units available in the requested country;
// no ?unit= renders that country's default (catalog.js defaultUnitFor).
const PK_TOLA = fmtEn(2400 * (11.6638 / OZ_G) * 280); // GOLD 2400 USD/oz, PKR 280
const IN_G10 = fmtEn(2400 * (10 / OZ_G) * 83); // INR 83
const IN_SILVER_KILO = fmtEn(30 * (1000 / OZ_G) * 83);
const GB_GRAM = fmtEn((2400 / OZ_G) * 0.79);

await okAsync("unit=tola renders for PK gold and names tola", async () => {
  const res = await callAssetQ({ lang: "en", unit: "tola" }, HTML_ACCEPT, "gold.png", "PK");
  const html = String(res.body);
  assert.ok(html.includes(`${PK_TOLA} PKR`), "tola value in context line");
  assert.ok(html.includes("per tola in PKR"), "og:title names tola");
  assert.ok(html.includes("api/card/pk/gold.png?unit=tola"), "og:image carries tola");
});

await okAsync("no-param PK card defaults to tola", async () => {
  const res = await callAssetQ({ lang: "en" }, HTML_ACCEPT, "gold.png", "PK");
  const html = String(res.body);
  assert.ok(html.includes(`${PK_TOLA} PKR`), "PK default is the tola value");
  assert.ok(html.includes("per tola in PKR"), "og:title names tola by default");
  assert.ok(html.includes(`content="https://radarprice.org/api/card/pk/gold.png"`), "og:image bare without context");
});

await okAsync("unit=g10 renders for IN gold; no-param IN gold defaults to g10", async () => {
  const res = await callAssetQ({ lang: "en", unit: "g10" }, HTML_ACCEPT, "gold.png", "IN");
  const html = String(res.body);
  assert.ok(html.includes(`${IN_G10} INR`), "g10 value in context line");
  assert.ok(html.includes("per 10 grams in INR"), "og:title names 10 grams");
  assert.ok(html.includes("api/card/in/gold.png?unit=g10"), "og:image carries g10");
  const def = await callAssetQ({ lang: "en" }, HTML_ACCEPT, "gold.png", "IN");
  assert.ok(String(def.body).includes(`${IN_G10} INR`), "IN gold default is g10");
});

await okAsync("IN silver defaults to kilo and honours unit=kilo", async () => {
  const def = await callAssetQ({ lang: "en" }, HTML_ACCEPT, "silver.png", "IN");
  assert.ok(String(def.body).includes(`${IN_SILVER_KILO} INR`), "IN silver default is the kilo value");
  const res = await callAssetQ({ lang: "en", unit: "kilo" }, HTML_ACCEPT, "silver.png", "IN");
  assert.ok(String(res.body).includes(`${IN_SILVER_KILO} INR`), "unit=kilo agrees with the default");
});

await okAsync("unit=tola / unit=g10 outside their countries fall back to the country default", async () => {
  const tolaEg = await callAssetQ({ lang: "en", unit: "tola" }, HTML_ACCEPT, "gold.png", "EG");
  const html = String(tolaEg.body);
  assert.ok(html.includes(`${EG_GRAM} EGP`), "unit=tola on EG -> gram default value");
  assert.ok(!html.includes("unit=tola"), "unavailable unit not propagated to og:image");
  const g10Eg = await callAssetQ({ lang: "en", unit: "g10" }, HTML_ACCEPT, "gold.png", "EG");
  assert.ok(String(g10Eg.body).includes(`${EG_GRAM} EGP`), "unit=g10 on EG -> gram default value");
});

await okAsync("no-param US gold defaults to ounce; GB gold to gram", async () => {
  const us = await callAssetQ({ lang: "en" }, HTML_ACCEPT, "gold.png", "US");
  assert.ok(String(us.body).includes(`${fmtEn(2400 * 1)} USD`), "US default is the ounce value");
  assert.ok(String(us.body).includes("per ounce in USD"), "og:title names ounce for US");
  const gb = await callAssetQ({ lang: "en" }, HTML_ACCEPT, "gold.png", "GB");
  assert.ok(String(gb.body).includes(`${GB_GRAM} GBP`), "GB default is the gram value");
});

// ---------- rate limiter: after the render cache, per real IP ----------
// A counting limiter with its own threshold stands in for server.js's
// limited(); card.js must call it with the production budget (2000) and
// only on cache misses.
function makeCountingLimiter(threshold) {
  const counts = new Map(); const budgets = [];
  return {
    budgets,
    limited(ip, name, budget) {
      budgets.push(budget);
      const k = `${ip}|${name}`;
      const c = (counts.get(k) || 0) + 1;
      counts.set(k, c);
      return c > threshold;
    },
    countFor(ip) { return counts.get(`${ip}|card`) || 0; },
  };
}
const xffIp = (req) => req.headers["x-forwarded-for"] || "0.0.0.0";

const lim = makeCountingLimiter(3);
const limApp = makeApp();
mountCard({ app: limApp, limited: lim.limited, clientIp: xffIp, getOverview, getRates, dailyHistory, getCacheHistory });
async function callLim(ip, cc, file, query, accept) {
  const res = makeRes();
  await limApp.routes["/api/card/:cc/:file"](
    { params: { cc, file }, query, headers: { accept, "x-forwarded-for": ip } }, res);
  return res;
}

await okAsync("limiter: cache hits are free, HTML clients never see bare JSON", async () => {
  const A = "203.0.113.1";
  let r = await callLim(A, "EG", "gold.png", { lang: "en" }, HTML_ACCEPT); // miss 1
  assert.equal(r.statusCode, 200);
  r = await callLim(A, "EG", "gold.png", { lang: "en" }, HTML_ACCEPT); // cache hit
  assert.equal(r.statusCode, 200);
  assert.equal(lim.countFor(A), 1, "second identical request consumed no budget");
  r = await callLim(A, "EG", "gold.png", { lang: "ar" }, HTML_ACCEPT); // miss 2
  assert.equal(r.statusCode, 200);
  r = await callLim(A, "SA", "gold.png", { lang: "en" }, HTML_ACCEPT); // miss 3
  assert.equal(r.statusCode, 200);
  r = await callLim(A, "EG", "silver.png", { lang: "en" }, HTML_ACCEPT); // miss 4: over threshold, but HTML
  assert.equal(r.statusCode, 200, "limited HTML client still gets the landing");
  assert.match(r.headers["Content-Type"], /^text\/html/);
  r = await callLim(A, "EG", "silver.png", { lang: "en" }, IMG_ACCEPT); // miss 5: over threshold, image
  assert.equal(r.statusCode, 429, "limited image client gets the 429");
  assert.equal(r.body?.error, "too many requests");
  const B = "198.51.100.9";
  r = await callLim(B, "SA", "gold.png", { lang: "ar" }, HTML_ACCEPT); // B's first miss
  assert.equal(r.statusCode, 200, "a different client IP has its own bucket");
  assert.equal(lim.countFor(B), 1);
  assert.ok(lim.budgets.length > 0 && lim.budgets.every((b) => b === 2000), "card budget is 2000/hr/IP");
});

const lim2 = makeCountingLimiter(1);
const limBriefApp = makeApp();
mountBriefCard({ app: limBriefApp, limited: lim2.limited, clientIp: xffIp, getOverview, getRates });
async function callLimBrief(ip, query, accept) {
  const res = makeRes();
  await limBriefApp.routes["/api/card/brief/today.png"](
    { params: {}, query, headers: { accept, "x-forwarded-for": ip } }, res);
  return res;
}

await okAsync("brief limiter: same discipline (after cache, HTML grace)", async () => {
  const C = "192.0.2.44";
  let r = await callLimBrief(C, { lang: "en" }, IMG_ACCEPT); // miss 1
  assert.equal(r.statusCode, 200);
  r = await callLimBrief(C, { lang: "en" }, IMG_ACCEPT); // cache hit
  assert.equal(r.statusCode, 200);
  assert.equal(lim2.countFor(C), 1, "brief cache hit consumed no budget");
  r = await callLimBrief(C, { lang: "ar" }, IMG_ACCEPT); // miss 2: over threshold
  assert.equal(r.statusCode, 429);
  r = await callLimBrief(C, { lang: "ar" }, HTML_ACCEPT); // over threshold, but HTML
  assert.equal(r.statusCode, 200, "limited brief HTML client gets the landing");
  assert.ok(lim2.budgets.every((b) => b === 2000), "brief budget is 2000/hr/IP");
});

console.log(`\n${n} tests passed`);
