// Space-audit guard (2026-12-11, empty-space fill 2026-12-12): every
// page type keeps its desktop space contract — narrow tables compressed
// beside the in-flow rail stack (mid above, feed between sections,
// rail+rail2 beside, bottom below), prose paired with sibling content
// or compressed beside the rail instead of an empty half-card, wide
// boards full width with mid/wide/feed/bottom, home aside filled with
// side+side2 and a full-row wide. Fails if a template drops a slot or
// exceeds the density budget in lib/ads.ts (max 6 units on any view).
// SPACE_CHECK_ROOT overrides the src root for negative-test fixtures.
import { readFileSync } from "node:fs";
const root = process.env.SPACE_CHECK_ROOT
  ? new URL(`file://${process.env.SPACE_CHECK_ROOT}/`)
  : new URL("../src/", import.meta.url);
// Markers must be live markup/CSS, not comments: a commented-out AdSlot
// or rail rule previously satisfied the contract (and counted toward the
// density budget). Full-line //, /* */ and <!-- --> comments are stripped,
// the same discipline check-seo.mjs applies to its needles.
const stripComments = (s) => s.replace(/<!--[^]*?-->/g, "").replace(/\/\*[^]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
const read = (p) => stripComments(readFileSync(new URL(p, root), "utf8"));
let fail = 0;
const need = (file, markers, maxUnits = 6) => {
  const s = read(file);
  for (const m of markers) if (!s.includes(m)) { console.error(`MISSING ${m} in ${file}`); fail++; }
  // Density counts every AdSlot however written (attribute order/quoting);
  // the old exact-shape scan let extra single-quoted slots escape the budget.
  const units = [...s.matchAll(/<AdSlot\b[^>]*\bname\s*=\s*["'](\w+)["']/g)].map((x) => x[1]);
  if (units.length > maxUnits) { console.error(`DENSITY ${units.length} units in ${file}`); fail++; }
  return units;
};
for (const f of ["pages/[lang]/[country]/costs.astro","pages/[lang]/[country]/coins.astro",
  "pages/[lang]/[country]/cities/index.astro","pages/[lang]/[country]/cities/[city].astro",
  "pages/[lang]/developers.astro","pages/[lang]/forecast/gold.astro",
  "pages/[lang]/my-gold.astro"])
  need(f, ['class="withrail"','class="railmain"','class="adrail"','<AdSlot name="mid"','<AdSlot name="feed"','<AdSlot name="rail"','<AdSlot name="rail2"','<AdSlot name="bottom"'], 5);
// Owner fill order 2026-12-13: feed2 distributes down long pages.
need("pages/[lang]/news.astro",
  ['class="withrail"','class="railmain"','class="adrail"','<AdSlot name="mid"','<AdSlot name="feed"','<AdSlot name="feed2"','<AdSlot name="rail"','<AdSlot name="rail2"','<AdSlot name="bottom"'], 6);
need("pages/[lang]/crypto.astro",
  ['class="pairintro"','<AdSlot name="mid"','<AdSlot name="wide"','<AdSlot name="feed"','<AdSlot name="feed2"','<AdSlot name="bottom"'], 5);
need("pages/[lang]/currencies.astro",
  ['class="pairintro"','<AdSlot name="mid"','<AdSlot name="wide"','<AdSlot name="feed2"','<AdSlot name="bottom"'], 4);
// Prose pages that carried no slots: compressed beside the rail stack.
for (const f of ["pages/[lang]/compare/index.astro","pages/[lang]/compare/[cmp].astro",
  "pages/[lang]/partners.astro","pages/[lang]/status.astro","pages/[lang]/widget.astro"])
  need(f, ['class="withrail"','class="railmain"','class="adrail"','<AdSlot name="feed"','<AdSlot name="rail"','<AdSlot name="rail2"','<AdSlot name="bottom"'], 4);
need("pages/[lang]/[legal].astro",
  ['class="withrail"','class="railmain"','class="adrail"','<AdSlot name="rail"','<AdSlot name="rail2"','<AdSlot name="bottom"'], 3);
need("pages/[lang]/p/index.astro", ['<AdSlot name="wide"','<AdSlot name="bottom"'], 2);
// AssetPage markers are view-conditional (13 markers; max 6 on any one
// view: asset side/afterData/feed-or-mid/rail/rail2/bottom, home
// side/side2/wide/mid/bottom, calc+compare feed/mid/rail/rail2/bottom).
need("components/AssetPage.astro", ['class="homeintro"','withrail: view !== "home"',
  'view !== "home" && <aside class="adrail"','<AdSlot name="side2"','<AdSlot name="wide"',
  '<AdSlot name="feed"','<AdSlot name="feed2"','<AdSlot name="feed3"','<AdSlot name="rail2"','class="adrail2"','<AdSlot name="railL"',
  '!CLICKADU_RAILL_ZONE'], 16);
need("styles/global.css", [".homeintro:has(>#brief)",".pairintro{grid-template-columns",
  ".adrail{min-width:0;display:grid;gap:14px;align-content:start}",
  ".withrail{grid-template-columns:minmax(0,860px)",
  "grid-template-columns:minmax(0,860px) 336px",
  ".withrail>.adrail{order:1;grid-template-columns:162px 162px",
  "@media(min-width:1440px)",
  "grid-template-columns:minmax(0,900px) 336px",
  "minmax(0,900px) 336px 162px",
  ".adrail2{display:none",
  // Audit 2026-12-12: row 1258px (860+22+336 fits, content truly
  // 860px); rail track only while a rail unit is uncollapsed (no
  // dead 336px gutter when all collapse); rail4 spans both columns.
  ".m{max-width:1258px",
  "max-width:1486px",
  '.withrail:has(>.adrail .adslot){grid-template-columns:minmax(0,860px) 336px',
  '.adrail .adslot[data-ad-slot-name="rail4"]',
  "grid-column:1/-1",
  "@media(max-width:509px)",
  '.adslot[data-ad-slot-name="rail"]:not([data-ad-filled="1"]){display:none}',"@media(max-width:329px)",
  ".withrail table:not(.twide){width:100%}",
  // Large-desktop fill (owner 2026-12-12 late): row must keep widening
  // past 1486px and the strip must re-flow to three columns, or a
  // 1920px screen gets ~217px dead gutters each side again.
  "@media(min-width:1600px)","max-width:1634px",
  "grid-template-columns:minmax(0,900px) 670px",
  "grid-template-columns:162px 162px 322px",
  "@media(min-width:1900px)","max-width:1834px",
  "grid-template-columns:minmax(0,1100px) 670px",
  // Owner screenshot 2026-12-13: paired tables must not halve equally
  // (markets name column crushed) and cells must not break anywhere.
  ".withrail .two{grid-template-columns:minmax(0,1fr) minmax(0,1.35fr);align-items:start}",
  ".card td,.card th{overflow-wrap:break-word}",".as{min-width:150px}"]);
if (!read("styles/global.css").includes(".withrail:has(>.adrail .adslot){")) { console.error("RAIL TRACK must be reserved by markup presence (CLS 0.157/0.19 when fill state dropped it)"); fail++; }
// Positions re-audit (2026-12-12): the loader prunes adjacent stacked
// slots and never assigns the desktop rail below 1024px, so the
// single-column flow cannot end in a filled ad stack.
need("lib/ads.ts", ["function prune(els)", "function adjacent(a,b)",
  '(n==="rail"||n==="rail3"||n==="rail4"||n==="rail5"||n==="rail6"||n==="rail7")&&window.innerWidth<1024', '"(max-width:509px)"'], 99);
// Owner 2026-12-13: strip is sticky inside its reserved track along
// the whole scroll (supersedes 2026-12-12 static); never fixed, never
// overlaying content, content width unchanged.
if (!read("styles/global.css").includes(".withrail>.adrail{position:sticky;top:88px;align-self:start")) { console.error("STICKY STRIP lost (owner fill order 2026-12-13)"); fail++; }
if (/\.adrail\{[^}]*position:fixed/.test(read("styles/global.css"))) { console.error("FIXED RAIL adrail must be sticky in-track, never fixed overlay"); fail++; }
if (/\.card td[^}]*overflow-wrap:anywhere/.test(read("styles/global.css"))) { console.error("CELL BREAK anywhere crushes Arabic names"); fail++; }
if (read("styles/global.css").includes("@media(min-width:1280px){.withrail .two{grid-template-columns:1fr 1fr}}")) { console.error("EQUAL HALVES crush paired markets table"); fail++; }
// PageSpeed 2026-12-20: 48px floors in BOTH axes + exact-height ad
// reserve cap (Accessibility mobile 96 touch targets; world CLS 0.161).
need("styles/global.css", [
  ".seg button,.rg button,.chip,.chip2,.nav a,.mnl a,.sel,.dd-b,.nvt,.sr button{min-width:48px}",
  ".go,.cta,.as,.row a,.al a,.crumbs a,.hname{min-height:48px;display:inline-flex;align-items:center}",
  '.adslot[style*="--adh"]{height:calc(var(--adh) + 40px)}',
]);
need("lib/ads.ts", ["function fit(el,pick){if(!belowView(el))return;"]);
// App banner 2026-12-21: icon row must never shrink under the green
// button (Android/desktop covered, Apple glyph clipped on device).
need("styles/global.css", [
  ".pwa .pw-ics{flex:none;display:flex;align-items:center;gap:2px}",
  ".pwa .pw-ic svg{width:22px;height:22px;display:block;flex:none;overflow:visible}",
  ".pwa{flex-wrap:nowrap}.pwa .btn{flex:1 1 auto;min-width:0;",
]);
if (/\.pw-ics\{flex:1/.test(read("styles/global.css"))) { console.error("APPBAR ICONS shrinkable row lets the button cover platform glyphs"); fail++; }
// Apple mark 2026-12-22 (Nayf): canonical Apple glyph (384x512) in both
// the app strip and the corner banner; the old 24x24 path read wrong.
{
  const base = readFileSync(new URL("../src/layouts/Base.astro", import.meta.url), "utf8");
  const n = (base.match(/viewBox="0 0 384 512"/g) || []).length;
  if (n !== 2 || !base.includes("M318.7 268.7"))
    { console.error(`APPLE MARK regressed: ${n} canonical glyphs, want 2`); fail++; }
}
// Owner device check 2026-12-22, three defects pinned:
// (1) .geo fixed overlay covered search/chart -> in-flow static only,
//     never fixed/absolute/top/z-index. CLS 2026-12-22: the in-flow
//     display:none -> flex show pushed ticker/search/hero down
//     (ka CLS 0.112/0.081), so .geo reserves its exact height from
//     first paint. CLS 2026-12-23 (#760): collapsing that reserve
//     after paint (.off display:none) itself shifted matched-country
//     pages 0.1319 mobile, so .off now only hides (visibility) and
//     every no-suggestion path fills the same box via geoInfo();
//     only the user's own dismiss (.gone) removes it.
// (2) hero prices inherited colour (dark-on-dark in silver/bitcoin)
//     -> explicit color:var(--fg) on every main price class.
// (3) /<lang>/<cc>/currencies/ 404ed (real pages: /<lang>/currencies/
//     and /<lang>/<cc>/rates/) -> hand-authored 301 in _redirects,
//     kept verbatim by world-redirects like the markets rule.
{
  const css = read("styles/global.css");
  const geoRule = (/\.geo\{([^}]*)\}/.exec(css) || [])[1] || "";
  if (!geoRule.includes("position:static") || /position:(fixed|absolute)|top:|z-index:/.test(geoRule))
    { console.error("GEO OVERLAY .geo must be position:static in-flow, never covering content"); fail++; }
  if (!geoRule.includes("display:flex") || !geoRule.includes("visibility:hidden") || !geoRule.includes("height:68px") || !geoRule.includes("overflow:hidden") || geoRule.includes("display:none"))
    { console.error("GEO RESERVE .geo must reserve exact height from first paint (display:flex + visibility:hidden + height:68px + overflow:hidden, never display:none)"); fail++; }
  if (!css.includes("@media(max-width:900px){.geo{height:112px;padding:8px 12px;gap:8px;font-size:13px}}") || !css.includes(".geo.show{visibility:visible}") || !css.includes(".geo.info{visibility:visible;background:transparent;box-shadow:none") || !css.includes(".geo.off{visibility:hidden}") || !css.includes(".geo.gone{display:none}") || css.includes(".geo.off{display:none}"))
    { console.error("GEO RESERVE mobile exact height / .show / .info / non-collapsing .off / user-only .gone rules missing"); fail++; }
  {
    const assetPage = readFileSync(new URL("../src/components/AssetPage.astro", import.meta.url), "utf8");
    for (const marker of ['id="geo" data-cc={country.code}', 'geoEl.classList.add("off")', 'm[1] === geoEl.getAttribute("data-cc")'])
      if (!assetPage.includes(marker)) { console.error(`GEO EARLY-DECISION marker missing in AssetPage.astro: ${marker}`); fail++; }
    const live = readFileSync(new URL("../src/scripts/live.ts", import.meta.url), "utf8");
    if ((live.match(/geoInfo\(\)/g) || []).length < 3 || !live.includes('classList.add("show", "info")') || !live.includes('classList.add("gone")'))
      { console.error("GEO RESERVE live.ts must fill the reserve via geoInfo() on stored/no-match/error paths and remove it only on user dismiss (.gone)"); fail++; }
  }
  for (const sel of [".p{color:var(--fg);", ".p2{color:var(--fg);", ".big{color:var(--fg);"])
    if (!css.includes(sel)) { console.error(`PRICE COLOUR ${sel} lost explicit color:var(--fg)`); fail++; }
  if (!/\.fs-price\{[^}]*color:var\(--fg\)/.test(css))
    { console.error("PRICE COLOUR .fs-price lost explicit color:var(--fg)"); fail++; }
  const redir = readFileSync(new URL("../public/_redirects", import.meta.url), "utf8");
  if (!redir.split(/\r?\n/).includes("/:lang/:cc/currencies/ /:lang/:cc/rates/ 301"))
    { console.error("CURRENCIES 301 /:lang/:cc/currencies/ -> /:lang/:cc/rates/ missing in _redirects"); fail++; }
}
if (fail) { console.error(`check-space-layout: ${fail} failure(s)`); process.exit(1); }
console.log("check-space-layout OK");

