// SW stale-loader + geo-over-header regression (owner device check
// 2026-12-22 14:34-14:42 Riyadh, after contain v6 #751 publish + purge):
// Saudi/Georgia/US clean, but Egypt gold intermittently still showed the
// frozen markets layer + fixed TradingView card, and the header was
// invisible in Egypt/Georgia/US under the cream country-switch bar.
//
// Root causes pinned here:
// 1) The ad loader is INLINE in the HTML. HTML shipped
//    max-age=0 + stale-while-revalidate=86400, so the browser cache
//    served a previously visited page's stale HTML (contain v5 loader)
//    instantly and revalidated in the background — intermittent and
//    page-specific (Egypt gold was the visited page). The SW NAV cache
//    (pr-nav-v6, unchanged since before contain v3) also retained
//    pre-v6 page copies, and Base's bare register() never forced an
//    update check, so a long-lived tab/PWA could keep the old worker.
// 2) .geo was position:fixed;top:8px;z-index:80 over the sticky header
//    (z-index:20) — by design it covered the header whenever shown.
//    #753 anchored it below the header, but a later owner device check
//    (2026-12-22) found the fixed card then covered search/chart.
//    Owner 2026-12-24 (#851): suggestion-only card, hidden by default,
//    fixed to the bottom, never top-anchored.
import { readFileSync } from "node:fs";
import assert from "node:assert";

const read = (p) => readFileSync(new URL("../" + p, import.meta.url), "utf8");
const sw = read("web/public/sw.js");
const base = read("web/src/layouts/Base.astro");
const css = read("web/src/styles/global.css");
const headers = read("web/public/_headers");

// 1a) Cache version bumped past pr-v6 so activate purges old NAV HTML.
const v = /const V = "pr-v(\d+)", NAV = "pr-nav-v(\d+)"/.exec(sw);
assert.ok(v, "sw.js V/NAV version line not found");
assert.ok(Number(v[1]) >= 7 && Number(v[2]) >= 7,
  `sw cache version ${v[0]} does not purge pre-contain-v6 NAV copies`);
assert.ok(sw.includes("k !== V && k !== NAV"), "activate must delete non-current caches");
assert.ok(sw.includes("self.skipWaiting()") && sw.includes("self.clients.claim()"),
  "new worker must activate immediately");
console.log("ok sw version bump purges old NAV/runtime caches");

// 1b) Navigation revalidates before use (no stale-serve).
assert.ok(sw.includes('fetch(r, { cache: "no-cache" })'),
  "navigation fetch must revalidate (no-cache)");
console.log("ok navigation fetch revalidates");

// 1c) Registration forces update discovery + one-time safe reload.
for (const marker of [
  'register("/sw.js", { updateViaCache: "none" })',
  "reg.update()",
  '"controllerchange"',
  "hadController",
  "rp-sw-reloaded",
  '"visibilitychange"',
]) assert.ok(base.includes(marker), `Base.astro SW update lost ${marker}`);
assert.ok(!base.includes('register("/sw.js").catch'),
  "bare register() without update check is back");
console.log("ok registration updateViaCache none + update() + one-time reload");

// 1d) HTML Cache-Control: no stale-while-revalidate on s-maxage rules,
//     edge freshness (s-maxage) and stale-if-error retained.
const htmlRules = headers.split("\n").filter((l) => l.includes("Cache-Control") && l.includes("s-maxage=900"));
assert.equal(htmlRules.length, 4, "expected 4 HTML cache rules (/*.html, /*/, /, /offline)");
for (const line of htmlRules) {
  assert.ok(!line.includes("stale-while-revalidate"),
    `HTML rule serves stale loader again: ${line.trim()}`);
  assert.ok(line.includes("max-age=0") && line.includes("stale-if-error=86400"),
    `HTML rule lost revalidate/stale-if-error: ${line.trim()}`);
}
console.log("ok HTML has no stale-while-revalidate, s-maxage retained");

// 2) .geo suggestion card (owner 2026-12-24, #851): hidden by default,
//    fixed to the BOTTOM only. The 2026-12-22 defect was a TOP anchor
//    covering header/search/chart; bottom + display:none covers nothing
//    until a country mismatch shows it.
const geoRule = /\.geo\{([^}]*)\}/.exec(css)[1];
assert.ok(geoRule.includes("display:none") && geoRule.includes("position:fixed")
  && geoRule.includes("bottom:"),
  ".geo must be a hidden-by-default fixed bottom card");
assert.ok(!/(^|;)top:/.test(geoRule),
  ".geo regained a top anchor covering header/search/chart");
console.log("ok .geo fixed bottom card, hidden by default, no top anchor");

// 3) Hero prices carry explicit colour (dark-on-dark on device
//    2026-12-22 when inherited); /<lang>/<cc>/currencies/ 301s to
//    /<lang>/<cc>/rates/ instead of 404ing.
for (const sel of [".p{color:var(--fg);", ".p2{color:var(--fg);", ".big{color:var(--fg);"])
  assert.ok(css.includes(sel), `${sel} lost explicit color:var(--fg)`);
assert.ok(/\.fs-price\{[^}]*color:var\(--fg\)/.test(css),
  ".fs-price lost explicit color:var(--fg)");
const redir = read("web/public/_redirects");
assert.ok(redir.split(/\r?\n/).includes("/:lang/:cc/currencies/ /:lang/:cc/rates/ 301"),
  "_redirects lost the currencies -> rates 301");
console.log("ok price colours explicit, currencies 301 present");

console.log("sw-geo-header: all ok");
