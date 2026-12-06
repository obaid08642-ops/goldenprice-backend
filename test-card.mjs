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
const getRates = () => ({ rates: { EGP: 50, SAR: 3.75, GEL: 2.7, ETB: 120 } });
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

console.log(`\n${n} tests passed`);
