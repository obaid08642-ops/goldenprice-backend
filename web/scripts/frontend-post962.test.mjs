// Frontend/design/ads/speed audit post-#962 (2027-01-02, code+
// computation, no browser): ad-loader comment stripping (inline on
// every page), ad-label language coverage, print globox/partner,
// mnav two-trigger toggle + focus return, prose-card centring,
// mnav panel dvh cap.
import assert from "node:assert";
import fs from "node:fs";
import zlib from "node:zlib";
const read = (p) => fs.readFileSync(new URL(p, import.meta.url), "utf8");
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };

const ads = read("../src/lib/ads.ts");
// Loader: raw template keeps comments for maintainers, emission strips.
const m = ads.match(/const AD_LOADER_RAW = `([\s\S]*?)`;/);
ok(!!m, "AD_LOADER_RAW template present");
ok(ads.includes('export const AD_LOADER_JS = AD_LOADER_RAW.replace(/\\/\\*[\\s\\S]*?\\*\\//g, "");'),
  "emitted loader strips block comments");
const raw = Function("return `" + m[1].replace(/\$\{[^}]*\}/g, "0") + "`")();
const stripped = raw.replace(/\/\*[\s\S]*?\*\//g, "");
new Function(stripped); n++; // stripped emission parses
ok(!stripped.includes("/*"), "no comment markers survive stripping");
ok(raw.length - stripped.length > 10000, "comments were >10 KB of the inline loader");
ok(zlib.gzipSync(stripped).length < zlib.gzipSync(raw).length - 4000,
  "gzip saving >4 KB per page");
for (const k of ["__rpAdsRun", "activateOwner", "activateAdsense", "warmHosts",
  "chooseAll", "armReserve", "densityCap", "data-ad-empty"])
  ok(stripped.includes(k), `loader behaviour kept: ${k}`);
// No string literal in the raw loader may contain a comment marker,
// or the strip regex would eat live code.
for (const sm of raw.matchAll(/"[^"\n]*"|'[^'\n]*'/g))
  ok(!sm[0].includes("/*") && !sm[0].includes("*/"), `string literal free of comment markers: ${sm[0].slice(0, 40)}`);

// Ad labels: coverage of the 97 site languages (en = fallback itself).
const labelBlock = ads.slice(ads.indexOf("AD_LABELS"), ads.indexOf("export const adLabel"));
const labelled = new Set([...labelBlock.matchAll(/(?:^|[\s{,"])([a-z]{2,3}(?:-tw)?)"?: \["/g)].map((x) => x[1]));
ok(labelled.size >= 82, `ad labels cover >=82 languages (got ${labelled.size})`);
for (const l of ["ca", "et", "lt", "lv", "sl", "sq", "hy", "ka", "km", "my", "ne", "si", "am", "ht", "ha", "ig", "yo", "so"])
  ok(labelled.has(l), `ad label present: ${l}`);

const base = read("../src/layouts/Base.astro");
// Print: affiliate/share/chart controls never print; globox ink dark.
for (const sel of [".partner-slot", ".partner-fallback", ".share-row", ".hacts", ".rg", ".mnavp", "#rp-exit-toast"])
  ok(base.includes(`body ${sel}`), `print hides ${sel}`);
ok(base.includes("body .globox .globv"), "print globox value dark ink");
ok(base.includes("body .globox,body .pwrap.globox{background:#fff!important"), "print globox white surface");
// Mnav: one toggle owns both triggers; More closes on second tap;
// Escape focus returns to the visible trigger.
ok(base.includes("const toggleMnav = () =>"), "single mnav toggle");
ok(base.includes("const syncMnav = (open: boolean)"), "mnav aria sync for both triggers");
ok(base.includes('if (toggleMnav()) window.scrollTo'), "bnav More toggles (close on second tap)");
ok(!base.includes("if (wasHidden) mnavBtn?.click()"), "old open-only More wiring gone");
ok(base.includes("mnavBtn.offsetParent ? mnavBtn : more"), "Escape focus to visible trigger");

const css = read("../src/styles/global.css");
ok(css.includes(".card.prose{margin-inline:auto;width:100%}"), "prose card centred in its column");
ok(css.includes(".mnavp{max-height:min(74dvh,calc(100dvh - 124px))}"), "mnav panel dvh cap");

console.log(`frontend-post962: ${n} assertions OK`);
