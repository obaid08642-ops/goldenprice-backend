// oEmbed provider + embed-card as-of/change contract.
// Run: node tests/oembed-embed-timestamp.test.mjs
// RP_ROOT overrides the tree under test (negative gate: point it at a
// pre-slice checkout and this must fail).
import assert from "node:assert";
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const ROOT = process.env.RP_ROOT || new URL("..", import.meta.url).pathname;
const imp = (rel) => import(pathToFileURL(join(ROOT, rel)).href);
const T = Date.UTC(2026, 11, 24, 12, 34, 56); // fixed past stamp

// ---------- embed-badge: as-of + change from existing fields only ----------
const badge = await imp("embed-badge.js");
assert.equal(typeof badge.asOfOf, "function", "asOfOf helper missing");
assert.deepEqual(badge.asOfOf(T), { iso: "2026-12-24T12:34:56.000Z", text: "2026-12-24 12:34" });
for (const bad of [null, undefined, NaN, Infinity, 0, -1, "2026-12-24", Date.now() + 3600e3])
  assert.equal(badge.asOfOf(bad), null, `asOfOf(${bad}) must be null (never invented)`);

const GOLD = { sym: "GOLD", slug: "gold", name: "Gold", kind: "precious" };
const BTC = { sym: "BTC", slug: "bitcoin", name: "Bitcoin <b>", kind: "crypto", tail: true, units: [{ key: "coin", f: 1 }] };
const GAS = { sym: "GASOLINE", slug: "gasoline", name: "Gasoline", kind: "energy" };
const deps = (over) => ({ rates: { EGP: 50 }, site: "https://radarprice.org",
  costsFuel: {}, goldPremium: {}, localFactors: {}, ...over });

// spot: changePct + item.t carried through; rendered escaped with <time>
let p = badge.buildBadgePayload({ variant: "spot", cc: "EG", lang: "en" },
  deps({ asset: BTC, item: { price: 100, changePct: -2.5, t: T } }));
assert.equal(p.changePct, -2.5); assert.equal(p.asOf.iso, "2026-12-24T12:34:56.000Z");
let html = badge.renderBadgeHtml(p);
assert.ok(html.includes('<time datetime="2026-12-24T12:34:56.000Z">as of 2026-12-24 12:34 UTC</time>'), html);
assert.ok(html.includes("▼ 2.50%") && html.includes("Bitcoin &lt;b&gt;") && !html.includes("Bitcoin <b>"));
assert.ok(badge.renderBadgeSvg(p).includes("as of 2026-12-24 12:34 UTC"));

// no stamp / non-finite change: no time line, no NaN% — omission, not invention
p = badge.buildBadgePayload({ variant: "spot", cc: "EG", lang: "ar" },
  deps({ asset: BTC, item: { price: 100, changePct: NaN, t: null } }));
assert.equal(p.asOf, null); assert.equal(p.changePct, null);
html = badge.renderBadgeHtml(p);
assert.ok(!html.includes("<time") && !html.includes("NaN"), html);

// converted gold + factor-estimate + fuel benchmark: spot-derived tiers
p = badge.buildBadgePayload({ variant: "gold-gram", cc: "EG", lang: "en", karat: 21 },
  deps({ asset: GOLD, item: { price: 2600, changePct: 1.25, t: T } }));
assert.equal(p.basis, "converted"); assert.equal(p.changePct, 1.25); assert.equal(p.asOf.text, "2026-12-24 12:34");
p = badge.buildBadgePayload({ variant: "gold-gram", cc: "EG", lang: "en", karat: 21 },
  deps({ asset: GOLD, item: { price: 2600, changePct: 1.25, t: T },
         localFactors: { EG: { goldGram: { factor: 1.1, date: "2026-12-20" } } } }));
assert.equal(p.basis, "factor-estimate"); assert.equal(p.changePct, 1.25);
assert.deepEqual(p.asOf, { date: "2026-12-20" });
p = badge.buildBadgePayload({ variant: "fuel", cc: "EG", lang: "en" },
  deps({ asset: GAS, item: { price: 3.785411784, changePct: 0.5, t: T } }));
assert.equal(p.basis, "benchmark"); assert.equal(p.changePct, 0.5); assert.equal(p.asOf.text, "2026-12-24 12:34");

// board / local-fuel: date is the as-of; change stays null (no such field)
p = badge.buildBadgePayload({ variant: "gold-gram", cc: "EG", lang: "en", karat: 21 },
  deps({ asset: GOLD, item: { price: 2600, changePct: 9, t: T },
         goldPremium: { EG: { grams: { 21: 4000 }, cur: "EGP", src: "Board <x>", date: "2026-12-24" } } }));
assert.equal(p.basis, "board"); assert.equal(p.changePct, null);
assert.deepEqual(p.asOf, { date: "2026-12-24" });
html = badge.renderBadgeHtml(p);
assert.ok(html.includes("as of 2026-12-24") && html.includes("Board &lt;x&gt;") && !html.includes("<time"), html);
console.log("ok embed-badge as-of/change (existing fields only, escaped, omission over invention)");

// ---------- oEmbed builder ----------
assert.ok(existsSync(join(ROOT, "oembed.js")), "oembed.js missing");
const { buildOEmbed } = await imp("oembed.js");
const catalog = [GOLD, BTC, GAS];
const bySym = Object.fromEntries(catalog.map((a) => [a.sym, a]));
const oe = (over) => buildOEmbed({ site: "https://radarprice.org", catalog, bySym, ...over });

let r = oe({ url: "https://radarprice.org/en/eg/gold/", format: "json" });
assert.equal(r.status, 200);
assert.deepEqual([r.body.version, r.body.type, r.body.width, r.body.height, r.body.cache_age],
  ["1.0", "rich", 300, 118, 300]);
assert.ok(r.body.html.includes('src="https://radarprice.org/embed/GOLD"'), r.body.html);
assert.equal(oe({ url: "https://radarprice.org/ar/eg/" }).body.title, "Gold price"); // gold country home
assert.ok(oe({ url: "https://world.radarprice.org/en/p/bitcoin/" }).body.html.includes("/embed/BTC"));
assert.ok(oe({ url: "https://radarprice.org/embed/btc" }).body.html.includes("/embed/BTC"));
assert.ok(oe({ url: "https://radarprice.org/en/p/bitcoin/" }).body.html.includes("Bitcoin &lt;b&gt; price"));
r = oe({ url: "https://radarprice.org/en/eg/gold/", maxwidth: 150 });
assert.deepEqual([r.body.width, r.body.height], [150, 59]);
r = oe({ url: "https://radarprice.org/en/eg/gold/", maxwidth: 9999, maxheight: 59 });
assert.deepEqual([r.body.width, r.body.height], [150, 59]);
assert.equal(oe({ url: "https://radarprice.org/en/eg/gold/", format: "xml" }).status, 501);
assert.equal(oe({}).status, 400);
assert.equal(oe({ url: "not a url" }).status, 400);
for (const u of ["https://example.com/en/eg/gold/", "http://radarprice.org/en/eg/gold/",
                 "https://radarprice.org/en/widget/", "https://radarprice.org/en/eg/nope/",
                 "https://radarprice.org/embed/NOPE", "https://radarprice.org/"])
  assert.equal(oe({ url: u }).status, 404, u);
console.log("ok oEmbed builder (rich/json, shrink-only, 400/404/501, escaped)");

// ---------- Cloudflare proxy ----------
assert.ok(existsSync(join(ROOT, "web/functions/oembed.js")), "web/functions/oembed.js missing");
const proxy = await imp("web/functions/oembed.js");
let seen = null;
globalThis.fetch = async (target, opts) => {
  seen = { target, opts };
  return new Response(JSON.stringify({ version: "1.0" }), { status: 200,
    headers: { "content-type": "application/json", "set-cookie": "x=1", "x-frame-options": "DENY" } });
};
let res = await proxy.onRequest({ request: new Request(
  "https://radarprice.org/oembed?url=https%3A%2F%2Fradarprice.org%2Fen%2Feg%2Fgold%2F&format=json&junk=1") });
assert.equal(res.status, 200);
assert.ok(seen.target.startsWith("https://goldenprice-backend.onrender.com/oembed?url="), seen.target);
assert.ok(!seen.target.includes("junk"), "canonical query drops invented params");
assert.equal(res.headers.get("set-cookie"), null);
assert.equal(res.headers.get("x-frame-options"), null);
assert.equal(res.headers.get("cache-control"), "public, max-age=300, s-maxage=300, stale-while-revalidate=600, stale-if-error=86400");
globalThis.fetch = async () => new Response(JSON.stringify({ error: "no" }),
  { status: 404, headers: { "content-type": "application/json", "cache-control": "public, max-age=300" } });
res = await proxy.onRequest({ request: new Request("https://radarprice.org/oembed?url=x") });
assert.equal(res.status, 404); assert.equal(res.headers.get("cache-control"), "no-store");
globalThis.fetch = async () => new Response("<html>wake</html>",
  { status: 200, headers: { "content-type": "text/html" } });
res = await proxy.onRequest({ request: new Request("https://radarprice.org/oembed?url=x") });
assert.equal(res.status, 502); assert.equal(res.headers.get("cache-control"), "no-store");
res = await proxy.onRequest({ request: new Request("https://radarprice.org/oembed", { method: "POST" }) });
assert.equal(res.status, 405);
console.log("ok oEmbed proxy (canonical query, allowlisted headers, error no-store)");

// ---------- server.js wiring (source pins; server boots on import) ----------
const server = readFileSync(join(ROOT, "server.js"), "utf8");
for (const marker of ['app.get("/oembed"', 'p === "/oembed"', "asOfOf(v.t)", "asOfOf(item.t)",
                      "if (!Number.isFinite(chg)) chg = null;", "${perGram}${chartSvg}${asOfLine}", "sparklineSvg((cache.history && cache.history[sym])"])
  assert.ok(server.includes(marker), `server.js missing ${marker}`);
console.log("ok server.js wiring (/oembed route, CORS open, legacy-card as-of)");
console.log("ALL PASS");
