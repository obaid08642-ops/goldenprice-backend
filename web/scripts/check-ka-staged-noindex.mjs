// ka staged-noindex census (owner decision 2026-12-25, staged option).
// Georgian (ka) is published for every country on world, so its
// non-Georgia country cluster was ~5,511 of the ~13,240 world sitemap
// URLs. While KA_STAGED_NOINDEX (src/lib/paths.ts) is on, those pages
// stay live for users but must leave every indexing surface, with no
// contradictory signal left behind. This guard pins, on the built dist
// of EITHER host:
//   - no sitemap <loc> is /ka/{cc != ge}/... except ka city pages
//     (cities stay indexable per the decision document's default);
//   - no hreflang="ka-{CC != GE}" anywhere: HTML alternates and sitemap
//     xhtml:link alike (ka-GE and bare-ka global alternates stay);
//   - on the world build (ka pages present): /ka/eg/gold/ is built,
//     carries noindex,follow and a self-canonical on the world host;
//     /ka/ge/gold/, /ka/p/ and /ka/crypto/ carry no noindex; a ka city
//     page from the sitemap carries no noindex;
//   - ka sitemap count is the small remainder (Georgia + cities +
//     global + editorial, ~222), and sitemap-langs.json agrees with
//     the sitemap it mirrors (ka total and grand total). ka is
//     published only on world, so the apex/main build's
//     sitemap-langs.json omits ka entirely: that absence reads as
//     exactly 0 there (and still fails if ka <loc>s exist). On the
//     world build a missing ka entry stays a failure. Grand total
//     counts PAGE <loc>s in the urlset chunk children only: the
//     sitemap.xml index's own <loc>s are the chunk files themselves
//     (/sitemap-1.xml … /sitemap-4.xml), not pages — counting them
//     made totalUrls read exactly SITEMAP_CHUNKS short on both hosts
//     (world 2026-12-25: 7,673 reported vs 7,677 raw <loc>s). The
//     index is pinned separately below, exactly, so nothing is
//     excluded from the census — it is classified, not dropped;
//   - English city pages are still listed on world (en untouched).
// With the flag OFF the expectations invert for the world build (the
// cluster is back in the sitemap), so flipping the one flag and
// rebuilding is itself the reversal test. Source pins keep the four
// consumption points (Base robots + alternates, sitemap loc/alts,
// sitemap-langs mirror, language switcher) wired to the one predicate.
// Usage (from web/): node scripts/check-ka-staged-noindex.mjs [distDir]
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const DIST = process.argv[2] || "dist";
const WEB = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const errs = [];
const fail = (msg) => { if (errs.length < 40) errs.push(msg); };

if (!fs.existsSync(DIST)) { console.log(`check-ka-staged-noindex: no dist at ${DIST} — build first`); process.exit(1); }

// --- flag + source wiring pins ---
const readSrc = (rel) => fs.readFileSync(path.join(WEB, rel), "utf8");
const pathsSrc = readSrc("src/lib/paths.ts");
const flagM = pathsSrc.match(/export const KA_STAGED_NOINDEX = (true|false);/);
if (!flagM) { console.log("check-ka-staged-noindex: KA_STAGED_NOINDEX flag not found in src/lib/paths.ts"); process.exit(1); }
const FLAG = flagM[1] === "true";
const pins = [
  ["src/lib/paths.ts", "isStagedNoindex(l, country.code, slug)", "language switcher ka branch"],
  ["src/layouts/Base.astro", "isStagedNoindexPath(path)", "Base robots meta"],
  ["src/layouts/Base.astro", "isStagedNoindexAlternate(a.hreflang, a.href)", "Base hreflang filter"],
  ["src/pages/sitemap-[lang].xml.ts", "isStagedNoindex(lang, c.code)", "sitemap loc exclusion"],
  ["src/pages/sitemap-[lang].xml.ts", "!isKaStagedCountry(l, c.code)", "sitemap country xhtml filter"],
  ["src/pages/sitemap-[lang].xml.ts", "!isKaStagedCountry(l, cc)", "sitemap city xhtml filter"],
  ["src/pages/sitemap-langs.json.ts", "isStagedNoindex(lang, c.code)", "sitemap-langs count mirror"],
];
for (const [rel, needle, what] of pins)
  if (!readSrc(rel).includes(needle)) fail(`${rel}: ${what} pin missing (${needle})`);

// --- sitemap census ---
// Page <loc>s live in the urlset chunk children; sitemap.xml is the
// sitemapindex whose <loc>s name those chunk files. Classify by root
// element (and pin the filename to match), never by silently skipping
// a file: an index-shaped file under any other name, a urlset named
// sitemap.xml, or an unrecognised sitemap*.xml all fail.
const locs = [];
const indexLocs = [];
let xhtmlKaBad = 0;
for (const e of fs.readdirSync(DIST, { withFileTypes: true })) {
  if (!e.isFile() || !/^sitemap.*\.xml$/.test(e.name)) continue;
  const xml = fs.readFileSync(path.join(DIST, e.name), "utf8");
  const isIndex = /<sitemapindex[\s>]/.test(xml);
  const isUrlset = /<urlset[\s>]/.test(xml);
  if (isIndex === isUrlset) { fail(`${e.name}: expected exactly one of <sitemapindex>/<urlset> root`); continue; }
  if (isIndex && e.name !== "sitemap.xml") fail(`${e.name}: sitemapindex root outside sitemap.xml`);
  if (isUrlset && e.name === "sitemap.xml") fail("sitemap.xml: urlset root where the sitemapindex belongs");
  for (const m of xml.matchAll(/<loc>([^<]+)<\/loc>/g)) {
    try { (isIndex ? indexLocs : locs).push(new URL(m[1]).pathname); } catch { fail(`unparseable sitemap loc: ${m[1]}`); }
  }
  for (const m of xml.matchAll(/hreflang="ka-([A-Z]{2})"/g)) if (m[1] !== "GE") xhtmlKaBad++;
}
if (!locs.length) fail("no sitemap page <loc>s found — census not exercised");
// The index must name exactly the chunk children SITEMAP_CHUNKS
// declares (src/lib/sitemap-chunks.ts), in order, and each named chunk
// file must exist in dist — so classifying index <loc>s out of the
// page count cannot hide a missing/extra/renamed chunk.
const chunksM = readSrc("src/lib/sitemap-chunks.ts").match(/export const SITEMAP_CHUNKS = (\d+);/);
if (!chunksM) fail("SITEMAP_CHUNKS not found in src/lib/sitemap-chunks.ts");
else {
  const expectedIndex = Array.from({ length: Number(chunksM[1]) }, (_, i) => `/sitemap-${i + 1}.xml`);
  if (JSON.stringify(indexLocs) !== JSON.stringify(expectedIndex))
    fail(`sitemap.xml index <loc>s ${JSON.stringify(indexLocs)} != expected chunk files ${JSON.stringify(expectedIndex)}`);
  for (const p of expectedIndex)
    if (!fs.existsSync(path.join(DIST, p))) fail(`sitemap chunk ${p} named by index but missing from dist`);
}
const isKaBadLoc = (u) => { const m = u.match(/^\/ka\/([a-z]{2})\/(.*)$/); return !!m && m[1] !== "ge" && m[2] !== "cities/" && !m[2].startsWith("cities/"); };
const kaLocs = locs.filter((u) => u.startsWith("/ka/"));
const kaBadLocs = locs.filter(isKaBadLoc);
const kaCityLocs = kaLocs.filter((u) => /^\/ka\/[a-z]{2}\/cities\//.test(u));
const enCityLocs = locs.filter((u) => /^\/en\/[a-z]{2}\/cities\//.test(u));
const world = kaLocs.includes("/ka/ge/gold/");

if (FLAG) {
  if (kaBadLocs.length) fail(`${kaBadLocs.length} ka non-Georgia country URLs still in sitemap (e.g. ${kaBadLocs[0]})`);
  if (xhtmlKaBad) fail(`${xhtmlKaBad} sitemap xhtml:link hreflang="ka-<non-GE>" alternates remain`);
} else if (world && kaBadLocs.length < 1000) {
  fail(`flag off but only ${kaBadLocs.length} ka non-Georgia URLs back in world sitemap — reversal incomplete`);
}

// --- HTML hreflang census + sample pages ---
function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else if (e.name.endsWith(".html")) out.push(p);
  }
  return out;
}
let htmlKaBad = 0, htmlKaBadFirst = "";
for (const file of walk(DIST)) {
  const html = fs.readFileSync(file, "utf8");
  for (const m of html.matchAll(/hreflang="ka-([A-Z]{2})"/g))
    if (m[1] !== "GE") { htmlKaBad++; if (!htmlKaBadFirst) htmlKaBadFirst = path.relative(DIST, file); }
}
if (FLAG && htmlKaBad) fail(`${htmlKaBad} HTML hreflang="ka-<non-GE>" alternates remain (first: ${htmlKaBadFirst})`);

const pageHtml = (url) => {
  const f = path.join(DIST, url, "index.html");
  return fs.existsSync(f) ? fs.readFileSync(f, "utf8") : null;
};
const hasNoindex = (html) => /<meta name="robots" content="noindex,follow/.test(html);
if (world) {
  const eg = pageHtml("/ka/eg/gold/");
  if (!eg) fail("/ka/eg/gold/ not built on world — staged pages must stay live");
  else if (FLAG) {
    if (!hasNoindex(eg)) fail("/ka/eg/gold/ lacks noindex,follow robots meta");
    if (!eg.includes('<link rel="canonical" href="https://world.radarprice.org/ka/eg/gold/"'))
      fail("/ka/eg/gold/ canonical is not self-referencing on world (noindex + foreign canonical conflict)");
  } else if (hasNoindex(eg)) fail("flag off but /ka/eg/gold/ still carries noindex — reversal incomplete");
  for (const u of ["/ka/ge/gold/", "/ka/p/", "/ka/crypto/"]) {
    const html = pageHtml(u);
    if (!html) fail(`${u} not built on world`);
    else if (hasNoindex(html)) fail(`${u} carries noindex — Georgia/global ka must stay indexable`);
  }
  if (FLAG) {
    if (kaCityLocs.length < 40 || kaCityLocs.length > 52)
      fail(`ka city sitemap URLs = ${kaCityLocs.length}, expected ~46 (cities stay indexable)`);
    const city = kaCityLocs.length ? pageHtml(kaCityLocs[0]) : null;
    if (kaCityLocs.length && !city) fail(`ka city page ${kaCityLocs[0]} in sitemap but not built`);
    else if (city && hasNoindex(city)) fail(`ka city page ${kaCityLocs[0]} carries noindex — cities stay indexable`);
    if (kaLocs.length < 150 || kaLocs.length > 300)
      fail(`ka sitemap URLs = ${kaLocs.length}, expected the ~222 remainder (Georgia + cities + global + editorial)`);
    if (enCityLocs.length < 40) fail(`en city sitemap URLs = ${enCityLocs.length}, expected ~46 (en untouched)`);
  }
}

// --- sitemap-langs mirror agreement ---
const langsFile = path.join(DIST, "sitemap-langs.json");
if (!fs.existsSync(langsFile)) fail("sitemap-langs.json missing from dist");
else {
  const langs = JSON.parse(fs.readFileSync(langsFile, "utf8"));
  if (langs.totalUrls !== locs.length)
    fail(`sitemap-langs totalUrls ${langs.totalUrls} != sitemap page <loc> count ${locs.length} (urlset chunks only; ${indexLocs.length} index chunk-file <loc>s classified separately)`);
  // ka absent from sitemap-langs means 0 only on the apex/main build
  // (ka unpublished there); on world it must be present and exact.
  const kaTotal = langs.languages?.ka?.total ?? (world ? undefined : 0);
  if (kaTotal !== kaLocs.length)
    fail(`sitemap-langs ka total ${kaTotal} != ka sitemap <loc> count ${kaLocs.length}`);
}

console.log(`check-ka-staged-noindex: flag ${FLAG ? "ON" : "OFF"}, ${world ? "world" : "main"} build, ${locs.length} sitemap page URLs (+${indexLocs.length} index chunk files), ka ${kaLocs.length} (bad country ${kaBadLocs.length}, cities ${kaCityLocs.length}), en cities ${enCityLocs.length}, bad hreflang html ${htmlKaBad} / sitemap ${xhtmlKaBad}`);
if (errs.length) { console.log("FAIL\n" + errs.join("\n")); process.exit(1); }
console.log("OK");
