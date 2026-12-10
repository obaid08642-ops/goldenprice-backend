// test-card-function.mjs — end-to-end tests for the Pages Function at
// web/functions/api/card/[[path]].js, driven against the REAL backend
// card handlers (card.js mounted on a fake app, fixture data — the
// test-card.mjs pattern) with fetch/caches stubbed at the globals the
// Function uses. Run from the repo root:  node test-card-function.mjs
//
// Covers the 2026-12-08 share flow: crawler UA -> OG document (og:image
// in the sharer's context, og:title naming the unit) -> og:image fetch
// returns the PNG; human UA -> 302 to the asset page itself with no
// backend call; CF-Connecting-IP forwarded as X-Forwarded-For; edge
// cache absorbing repeat fetches.
import assert from "node:assert";
import fs from "node:fs";
import { mountCard } from "./card.js";

let n = 0;
const okAsync = async (name, fn) => { await fn(); n++; console.log("PASS", name); };

// ---- backend: the real card handlers behind a fetch-shaped adapter ----
const T = Date.UTC(2026, 11, 5, 12, 0, 0);
const deps = {
  limited: () => false,
  clientIp: (req) => req.headers["x-forwarded-for"] || "0.0.0.0",
  getOverview: async () => ({ items: { GOLD: { price: 2400, changePct: 1.25, t: T }, SILVER: { price: 30, changePct: -0.5, t: T } } }),
  getRates: () => ({ rates: { EGP: 50, SAR: 3.75, GEL: 2.7, ETB: 120 } }),
  dailyHistory: async () => [
    { date: "2026-12-01", value: 2350 }, { date: "2026-12-02", value: 2360 },
    { date: "2026-12-03", value: 2370 }, { date: "2026-12-04", value: 2380 },
    { date: "2026-12-05", value: 2390 },
  ],
  getCacheHistory: () => ({}),
};
const routes = {};
mountCard({ app: { get: (p, h) => { routes[p] = h; } }, ...deps });

const upstreamCalls = [];
let failMode = null; // when set, the upstream answers this status (or throws for "throw")
globalThis.fetch = async (target, init = {}) => {
  const u = new URL(target);
  upstreamCalls.push({ url: u, headers: init.headers || {} });
  if (failMode === "throw") throw new Error("upstream down");
  if (failMode) return new Response(JSON.stringify({ error: "injected" }), { status: failMode, headers: { "content-type": "application/json" } });
  const m = /^\/api\/card\/([^/]+)\/([^/]+)$/.exec(u.pathname);
  assert.ok(m, `upstream URL shape: ${u.pathname}`);
  const res = {
    statusCode: 200, headers: {}, body: null,
    set(h) { Object.assign(this.headers, h); return this; },
    status(c) { this.statusCode = c; return this; },
    json(o) { this.body = o; return this; },
    send(b) { this.body = b; return this; },
  };
  await routes["/api/card/:cc/:file"](
    { params: { cc: m[1], file: m[2] }, query: Object.fromEntries(u.searchParams), headers: { accept: init.headers?.accept, "x-forwarded-for": init.headers?.["x-forwarded-for"] } },
    res);
  const hdrs = new Headers();
  for (const [k, v] of Object.entries(res.headers)) hdrs.set(k, v);
  let body = res.body;
  if (Buffer.isBuffer(body)) body = new Uint8Array(body);
  else if (body && typeof body === "object") { body = JSON.stringify(body); if (!hdrs.has("content-type")) hdrs.set("content-type", "application/json"); }
  return new Response(body, { status: res.statusCode, headers: hdrs });
};

const cacheStore = new Map();
globalThis.caches = {
  default: {
    match: async (req) => { const r = cacheStore.get(req.url); return r ? r.clone() : undefined; },
    put: async (req, res) => { cacheStore.set(req.url, res); },
  },
};

let onRequest;
try {
  ({ onRequest } = await import(new URL("./web/functions/api/card/[[path]].js", import.meta.url).href));
} catch {
  const src = fs.readFileSync(new URL("./web/functions/api/card/[[path]].js", import.meta.url), "utf8");
  ({ onRequest } = await import(`data:text/javascript;base64,${Buffer.from(src).toString("base64")}`));
}

const waits = [];
async function call(url, headers) {
  const res = await onRequest({ request: new Request(url, { headers }), waitUntil: (p) => waits.push(p) });
  await Promise.all(waits.splice(0));
  return res;
}

const WA = { "user-agent": "WhatsApp/2.24.81", accept: "*/*", "cf-connecting-ip": "203.0.113.7" };
const HUMAN = { "user-agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15", accept: "text/html,application/xhtml+xml" };
const SHARE_URL = "https://radarprice.org/api/card/sa/gold?lang=ar&unit=gram&back=%2Far%2Fsa%2Fgold%2F";
const arGram = JSON.parse(fs.readFileSync(new URL("./web/src/i18n/lang/ar.json", import.meta.url), "utf8")).ui.u_gram;

let ogImageUrl = null;
await okAsync("(a) crawler fetch of the share URL returns the OG document in context", async () => {
  const before = upstreamCalls.length;
  const res = await call(SHARE_URL, WA);
  assert.equal(res.status, 200);
  assert.match(res.headers.get("content-type"), /^text\/html/);
  const html = await res.text();
  const m = /og:image" content="([^"]+)"/.exec(html);
  assert.ok(m, "og:image present");
  ogImageUrl = m[1].replaceAll("&amp;", "&"); // attribute entity decoding, as a crawler does
  assert.ok(ogImageUrl.includes("/api/card/sa/gold.png?lang=ar&unit=gram"), `og:image carries lang+unit: ${ogImageUrl}`);
  const title = /og:title" content="([^"]+)"/.exec(html)?.[1] || "";
  assert.ok(title.includes(arGram), `og:title names the selected unit (${arGram}): ${title}`);
  assert.equal(upstreamCalls.length, before + 1, "exactly one backend call");
  const up = upstreamCalls[upstreamCalls.length - 1];
  assert.equal(up.url.searchParams.get("back"), null, "function-only `back` is stripped upstream");
  assert.equal(up.headers.accept, "text/html", "crawler share fetch forces the document variant");
  assert.equal(up.headers["x-forwarded-for"], "203.0.113.7", "CF-Connecting-IP forwarded as X-Forwarded-For");
});

await okAsync("(a2) the og:image URL itself returns the 1200x630 PNG; repeats hit the edge cache", async () => {
  const before = upstreamCalls.length;
  const res = await call(ogImageUrl, { "user-agent": "WhatsApp/2.24.81", accept: "image/png,*/*", "cf-connecting-ip": "203.0.113.7" });
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("content-type"), "image/png");
  const buf = Buffer.from(await res.arrayBuffer());
  assert.deepEqual([...buf.subarray(0, 4)], [0x89, 0x50, 0x4e, 0x47], "PNG magic");
  assert.equal(buf.readUInt32BE(16), 1200, "PNG width");
  assert.equal(buf.readUInt32BE(20), 630, "PNG height");
  assert.equal(upstreamCalls.length, before + 1, "first image fetch went upstream once");
  const again = await call(ogImageUrl, { "user-agent": "facebookexternalhit/1.1", accept: "image/png,*/*", "cf-connecting-ip": "198.51.100.4" });
  assert.equal(again.status, 200);
  assert.equal(upstreamCalls.length, before + 1, "repeat image fetch served from the edge cache (no backend call)");
  const shareAgain = await call(SHARE_URL, WA);
  assert.equal(shareAgain.status, 200);
  assert.equal(upstreamCalls.length, before + 1, "repeat share fetch also served from the edge cache");
});

await okAsync("(b) human tap on the share URL 302s to the asset page, no backend call", async () => {
  const before = upstreamCalls.length;
  const res = await call(SHARE_URL, HUMAN);
  assert.equal(res.status, 302);
  assert.equal(res.headers.get("location"), "https://radarprice.org/ar/sa/gold/", "lands on the sharer's exact page");
  assert.equal(upstreamCalls.length, before, "redirect is answered at the edge");
  const noBack = await call("https://radarprice.org/api/card/sa/gold?lang=ar&unit=gram", HUMAN);
  assert.equal(noBack.headers.get("location"), "https://radarprice.org/ar/sa/gold/", "canonical fallback without `back`");
  const tail = await call("https://radarprice.org/api/card/ae/acme?lang=en&back=%2Fen%2Fp%2Facme%2F", HUMAN);
  assert.equal(tail.headers.get("location"), "https://radarprice.org/en/p/acme/", "tail-asset `back` honoured");
  const evil = await call("https://radarprice.org/api/card/sa/gold?lang=ar&back=https%3A%2F%2Fevil.example%2Fx%2F", HUMAN);
  assert.equal(evil.headers.get("location"), "https://radarprice.org/ar/sa/gold/", "foreign `back` rejected (no open redirect)");
  const wrongLang = await call("https://radarprice.org/api/card/sa/gold?lang=ar&back=%2Fen%2Feg%2Fgold%2F", HUMAN);
  assert.equal(wrongLang.headers.get("location"), "https://radarprice.org/ar/sa/gold/", "`back` outside the share's language tree rejected");
  assert.equal(upstreamCalls.length, before, "no redirect touched the backend");
});

await okAsync("(d) the plain .png proxy forwards the real client IP per request", async () => {
  const before = upstreamCalls.length;
  const res = await call("https://radarprice.org/api/card/eg/gold.png?lang=en", { "user-agent": "Mozilla/5.0", accept: "image/png", "cf-connecting-ip": "198.51.100.23" });
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("content-type"), "image/png");
  assert.equal(upstreamCalls.length, before + 1);
  assert.equal(upstreamCalls[upstreamCalls.length - 1].headers["x-forwarded-for"], "198.51.100.23");
});

await okAsync("(d2) a crawler fetching the .png URL as an image keeps the PNG (og:image fetch shape)", async () => {
  const res = await call("https://radarprice.org/api/card/sa/gold.png?lang=ar", { "user-agent": "facebookexternalhit/1.1", accept: "*/*", "cf-connecting-ip": "203.0.113.9" });
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("content-type"), "image/png");
});

await okAsync("(e) stale-if-error: a rendered card is served stale when the backend then 429/502/404s or throws", async () => {
  const img = { "user-agent": "PerplexityBot/1.0", accept: "image/png,*/*", "cf-connecting-ip": "203.0.113.50" };
  const url = "https://radarprice.org/api/card/eg/silver.png?lang=en";
  const first = await call(url, img);
  assert.equal(first.status, 200);
  assert.match(first.headers.get("cache-control"), /stale-while-revalidate=3600/);
  assert.match(first.headers.get("cache-control"), /stale-if-error=86400/);
  const fresh = Buffer.from(await first.arrayBuffer());
  // Expire the fresh edge copy (the sweep re-asks after the 300 s TTL);
  // the 24 h stale copy must remain and answer backend errors.
  for (const k of [...cacheStore.keys()]) if (k.includes("/img/")) cacheStore.delete(k);
  for (const mode of [429, 502, 404, "throw"]) {
    failMode = mode;
    const res = await call(url, img);
    assert.equal(res.status, 200, `stale served on upstream ${mode}`);
    assert.equal(res.headers.get("x-card-stale"), "1");
    assert.deepEqual(Buffer.from(await res.arrayBuffer()), fresh, "stale body is the rendered card");
  }
  failMode = null;
});

await okAsync("(f) no stale copy: errors keep their status, gain bounded cache + Retry-After", async () => {
  const img = { "user-agent": "PerplexityBot/1.0", accept: "image/png,*/*", "cf-connecting-ip": "203.0.113.51" };
  failMode = 429;
  const limited = await call("https://radarprice.org/api/card/eg/platinum.png?lang=en", img);
  assert.equal(limited.status, 429, "limiter verdict is never masked without a stale copy");
  assert.equal(limited.headers.get("retry-after"), "120");
  assert.match(limited.headers.get("cache-control"), /max-age=60/);
  failMode = 404;
  const missing = await call("https://radarprice.org/api/card/eg/platinum.png?lang=en", img);
  assert.equal(missing.status, 404);
  assert.match(missing.headers.get("cache-control"), /max-age=600/);
  failMode = "throw";
  const down = await call("https://radarprice.org/api/card/eg/platinum.png?lang=en", img);
  assert.equal(down.status, 502);
  failMode = null;
  // The HTML variant is untouched by stale logic: a limited HTML
  // client still gets the backend's landing semantics, not an image.
  failMode = 429;
  const html = await call("https://radarprice.org/api/card/eg/gold.png?lang=en", HUMAN);
  assert.equal(html.status, 429, "html variant does not serve the stale image");
  assert.equal(html.headers.get("x-card-stale"), null);
  failMode = null;
});

console.log(`\n${n} tests passed`);
