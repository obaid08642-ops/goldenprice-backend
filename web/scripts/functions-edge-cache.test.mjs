// Edge-cache contract for the public proxy Functions (2027-01-02):
// Pages Functions bypass the zone CDN cache (repeat requests stayed
// DYNAMIC/MISS live), so oembed/embed/widget/openapi now answer
// repeats from caches.default like card already did, and cacheable
// 200s carry s-maxage + stale directives for any shared cache that
// can sit in front. Pins: repeat canonical URL = no second backend
// fetch; invented query params collapse onto the canonical entry;
// errors/private/conditional/auth requests are never served from or
// written to the shared copy; content-type splits (embed HTML vs
// badge SVG) cannot cross.
// Run: node web/scripts/functions-edge-cache.test.mjs
import { onRequest as oembed } from "../functions/oembed.js";
import { onRequest as embed } from "../functions/embed/[symbol].js";
import { onRequest as widget } from "../functions/widget.js.js";
import { onRequest as openapi } from "../functions/openapi.json.js";
import { onRequest as card } from "../functions/api/card/[[path]].js";
import { sharedCacheControl } from "../functions/_lib/edge-cache.js";

let fails = 0;
const check = (name, ok) => { console.log(`${ok ? "OK  " : "FAIL"} ${name}`); if (!ok) fails++; };
const tick = () => new Promise((r) => setImmediate(r));

// In-memory Cache API stand-in keyed by request URL.
function installCache() {
  const store = new Map();
  globalThis.caches = { default: {
    async match(key) { const hit = store.get(key.url); return hit ? hit.clone() : undefined; },
    async put(key, res) { store.set(key.url, res.clone()); },
  } };
  return store;
}
const ctx = (url, headers = {}, method = "GET") =>
  ({ request: new Request(url, { method, headers }), waitUntil: (p) => p });

let fetchCalls = 0;
const stubFetch = (make) => { fetchCalls = 0; globalThis.fetch = async () => { fetchCalls++; return make(); }; };

// --- sharedCacheControl unit pins ---
check("absent upstream CC -> pinned s-maxage policy",
  sharedCacheControl(null) === "public, max-age=300, s-maxage=300, stale-while-revalidate=600, stale-if-error=86400");
check("upstream max-age respected as s-maxage",
  sharedCacheControl("public, max-age=60") === "public, max-age=60, s-maxage=60, stale-while-revalidate=600, stale-if-error=86400");
check("private/no-store/no-cache -> null (never shared)",
  sharedCacheControl("private, max-age=60") === null &&
  sharedCacheControl("no-store") === null &&
  sharedCacheControl("no-cache") === null);

// --- oembed: repeat + canonical collapse + error/auth discipline ---
installCache();
stubFetch(() => new Response(JSON.stringify({ title: "gold" }),
  { status: 200, headers: { "content-type": "application/json" } }));
let res = await oembed(ctx("https://radarprice.org/oembed?url=https%3A%2F%2Fradarprice.org%2Fen%2Feg%2Fgold%2F"));
await tick();
check("oembed 200 carries s-maxage+SWR", (res.headers.get("cache-control") || "").includes("s-maxage=300") &&
  res.headers.get("cache-control").includes("stale-while-revalidate=600"));
res = await oembed(ctx("https://radarprice.org/oembed?x=invented&url=https%3A%2F%2Fradarprice.org%2Fen%2Feg%2Fgold%2F"));
check("oembed repeat (invented param) served from edge, no 2nd fetch",
  res.status === 200 && fetchCalls === 1 && (await res.text()).includes("gold"));
res = await oembed(ctx("https://radarprice.org/oembed?url=https%3A%2F%2Fradarprice.org%2Fen%2Feg%2Fgold%2F",
  { authorization: "Bearer x" }));
check("oembed auth request bypasses edge copy", fetchCalls === 2);
await tick();

installCache();
stubFetch(() => new Response(JSON.stringify({ error: "nope" }),
  { status: 404, headers: { "content-type": "application/json" } }));
res = await oembed(ctx("https://radarprice.org/oembed?url=https%3A%2F%2Fexample.com%2F"));
await tick();
res = await oembed(ctx("https://radarprice.org/oembed?url=https%3A%2F%2Fexample.com%2F"));
check("oembed 404 never edge-stored (2 fetches, no-store)",
  fetchCalls === 2 && res.headers.get("cache-control") === "no-store");

// --- widget: repeat hit, conditional bypass, private upstream ---
installCache();
stubFetch(() => new Response("/* widget */",
  { status: 200, headers: { "content-type": "application/javascript", "cache-control": "public, max-age=300" } }));
res = await widget(ctx("https://radarprice.org/widget.js?v=1"));
await tick();
check("widget 200 gains s-maxage", (res.headers.get("cache-control") || "").includes("s-maxage=300"));
res = await widget(ctx("https://radarprice.org/widget.js?v=2"));
check("widget repeat (query dropped) from edge, no 2nd fetch", fetchCalls === 1 && (await res.text()) === "/* widget */");
res = await widget(ctx("https://radarprice.org/widget.js", { "if-none-match": '"abc"' }));
check("widget conditional request bypasses edge copy", fetchCalls === 2);
await tick();

installCache();
stubFetch(() => new Response("/* widget */",
  { status: 200, headers: { "content-type": "application/javascript", "cache-control": "private, max-age=300" } }));
res = await widget(ctx("https://radarprice.org/widget.js"));
await tick();
check("widget private upstream CC untouched", res.headers.get("cache-control") === "private, max-age=300");
res = await widget(ctx("https://radarprice.org/widget.js"));
check("widget private 200 never edge-stored", fetchCalls === 2);

// --- embed: HTML repeat + badge SVG split ---
installCache();
stubFetch(() => new Response("<html>embed</html>",
  { status: 200, headers: { "content-type": "text/html; charset=utf-8" } }));
res = await embed(ctx("https://radarprice.org/embed/GOLD?x=1", { accept: "text/html" }));
await tick();
check("embed 200 carries s-maxage", (res.headers.get("cache-control") || "").includes("s-maxage=300"));
res = await embed(ctx("https://radarprice.org/embed/GOLD?x=2", { accept: "text/html" }));
check("embed repeat from edge, no 2nd fetch", fetchCalls === 1);
stubFetch(() => new Response("<svg/>",
  { status: 200, headers: { "content-type": "image/svg+xml" } }));
res = await embed(ctx("https://radarprice.org/embed/badge.svg?variant=spot&sym=gold", { accept: "image/svg+xml" }));
await tick();
res = await embed(ctx("https://radarprice.org/embed/badge.svg?sym=GOLD&variant=spot", { accept: "image/svg+xml" }));
check("badge.svg canonical repeat from edge (SVG, sandbox kept)",
  fetchCalls === 1 && res.headers.get("content-security-policy") === "sandbox" &&
  (res.headers.get("content-type") || "").includes("image/svg+xml"));

// --- openapi: repeat hit; HEAD never stored/served from edge ---
installCache();
const spec = JSON.stringify({ openapi: "3.1.0", info: { title: "t", version: "1" }, paths: { "/v1": {} } });
stubFetch(() => new Response(spec, { status: 200, headers: { "content-type": "application/json" } }));
res = await openapi(ctx("https://radarprice.org/openapi.json"));
await tick();
check("openapi 200 carries s-maxage", (res.headers.get("cache-control") || "").includes("s-maxage=300"));
res = await openapi(ctx("https://radarprice.org/openapi.json"));
check("openapi repeat from edge, no 2nd fetch", fetchCalls === 1 && (await res.text()) === spec);

// --- card img: s-maxage added, existing SWR/SIE kept ---
installCache();
stubFetch(() => new Response("PNGDATA", { status: 200, headers: { "content-type": "image/png" } }));
res = await card(ctx("https://radarprice.org/api/card/eg/gold.png", { accept: "image/png" }));
await tick();
const cardCc = res.headers.get("cache-control") || "";
check("card img 200 s-maxage+SWR+SIE", cardCc.includes("s-maxage=300") &&
  cardCc.includes("stale-while-revalidate=3600") && cardCc.includes("stale-if-error=86400"));

delete globalThis.caches;
console.log(fails ? `functions-edge-cache FAIL (${fails})` : "functions-edge-cache OK");
process.exit(fails ? 1 : 0);
