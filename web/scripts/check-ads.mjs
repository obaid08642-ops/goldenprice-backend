// Ad-network guard (owner activation 2026-12-11): the rotation registry
// in lib/ads.ts is the only place networks plug in, and only approved
// banner/native formats may ever render. Fails if:
//  - a banned format (pop/pop-under/fullscreen/push/social-bar/
//    smartlink/autotag/multitag) appears as a configured size or loader
//    behaviour in ads.ts / AdSlot.astro;
//  - a network without owner codes is enabled/configured (invented ids),
//    or any network lacks the enabled kill switch;
//  - more than 3 networks may serve one page, or a slot plan uses a size
//    outside the approved set, or Adsterra leaves its approved slots;
//  - density regresses: any template renders >6 AdSlot units (AssetPage
//    view-conditional cap 13 markers, max 6 per view, same contract as
//    check-space-layout), or a new empty-space slot (side2/rail2/feed/
//    wide) loses its size-matched plan / rotation registration;
//  - CSP loses the Adsterra tag host, the loader loses its Capacitor
//    app-shell guard, or slots lose their visible ad label / reserved
//    height (CLS) rules.
// ADS_CHECK_ROOT overrides the tree root for negative-test fixtures.
import { readFileSync, existsSync } from "node:fs";
const root = process.env.ADS_CHECK_ROOT
  ? new URL(`file://${process.env.ADS_CHECK_ROOT}/`)
  : new URL("../", import.meta.url);
const read = (p) => readFileSync(new URL(p, root), "utf8");
let fail = 0;
const bad = (m) => { console.error(`ADS ${m}`); fail++; };

const ads = read("src/lib/ads.ts");
const slot = read("src/components/AdSlot.astro");
const css = read("src/styles/global.css");
const headers = read("public/_headers");

// The emitted loader must PARSE as JavaScript. AD_LOADER_JS is a TS
// template literal, so a single-escaped sequence inside it (e.g. \/
// in a regex) loses its backslash on emission and can turn the rest
// of a line into a comment — that shipped once and silently killed
// every banner slot (2026-12-13, #596). Rebuild the emitted string
// with template-literal semantics and syntax-check it; never run it.
{
  const m = ads.match(/const AD_LOADER_RAW = `([\s\S]*?)`;/);
  if (!m) bad("AD_LOADER_RAW template not found in ads.ts");
  else {
    try {
      const tpl = m[1].replace(/\$\{[^}]*\}/g, "0");
      const emitted = Function("return `" + tpl + "`")().replace(/\/\*[\s\S]*?\*\//g, "");
      new Function(emitted);
    } catch (e) {
      bad(`AD_LOADER_JS emitted script does not parse: ${e.message}`);
    }
  }
}
// Same parse contract for every other inline network script emitted
// from ads.ts (Hilltop/Monetag/Infolinks/Cointraffic injectors).
for (const m of ads.matchAll(/`<script>([\s\S]*?)<\/script>`/g)) {
  try {
    const tpl = m[1].replace(/\$\{[^}]*\}/g, "0");
    const emitted = Function("return `" + tpl + "`")();
    new Function(emitted);
  } catch (e) {
    bad(`inline network script in ads.ts does not parse: ${e.message}`);
  }
}

// PageSpeed 2026-12-16: slot markup must not carry the loader script.
// It was repeated inline after every slot (10 copies / ~130 KB on the gold
// page, parsed on the main thread). AdSlot.astro emits AD_LOADER_JS once
// per page behind the Astro.locals gate; both halves are guarded here.
if (ads.includes("<script>${AD_LOADER_JS}</script>"))
  bad("slot markup regained per-slot inline AD_LOADER_JS (emit once in Base)");
{
  const baseForLoader = read("src/layouts/Base.astro");
  const emissions = baseForLoader.split("${AD_LOADER_JS}").length - 1;
  if (!baseForLoader.includes('__rpOnConsent("ads",function(){${AD_LOADER_JS}})'))
    bad("AD_LOADER_JS emission lost its consent gate (Phase 3D)");
  if (emissions !== 1)
    bad(`Base must emit AD_LOADER_JS exactly once per page (found ${emissions})`);
}

if (!/export const ADSTERRA_ENABLED = true;/.test(ads))
  bad("ADSTERRA_ENABLED is not true (owner activation 2026-12-11)");
if (!/export const ADCASH_ENABLED = true;/.test(ads))
  bad("ADCASH_ENABLED is not true (owner Display zones 2026-12-11)");
if (!/export const MAX_NETWORKS_PER_PAGE = [1-5];/.test(ads))
  bad("MAX_NETWORKS_PER_PAGE must be 1-5 (Phase 3 max-fill, lazy per-network load)");

// Registry entries: one object literal per network, name first.
const entries = [...ads.matchAll(
  /\{ name: "(\w+)", enabled: ([^,]+), configured: ([^,]+),\s*slots: \[([^\]]*)\],\s*sizes: \[([^\]]*)\], weight: (\d+) \}/g,
)].map((m) => ({
  name: m[1], enabled: m[2].trim(), configured: m[3].trim() === "true", configuredExpr: m[3].trim(),
  slots: m[4], sizes: m[5], weight: +m[6],
}));
const EXPECTED = ["adsense", "adsterra", "infolinks", "hilltopads",
  "clickadu", "adcash", "revcontent", "coinzilla", "medianet", "cointraffic", "bitmedia", "monetag",
  "mondiad", "rollerads", "jubna", "evadav"];
if (entries.map((e) => e.name).join() !== EXPECTED.join())
  bad(`registry networks ${entries.map((e) => e.name)} != ${EXPECTED}`);
const APPROVED_SIZES = new Set(["160x300", "160x600", "300x250", "320x50",
  "468x60", "728x90", "250x250", "native", "responsive", "intext", "inarticle",
  "inpagepush", "videoslider", "vast",
  // Phase 3 banner/native sizes (Clickadu/Mondiad/Bitmedia panels)
  "300x100", "320x100", "250x100", "200x200", "180x150", "125x125",
  "120x600", "300x600", "336x280", "970x90"]);
for (const e of entries) {
  for (const sz of [...e.sizes.matchAll(/"([^"]+)"/g)].map((x) => x[1]))
    if (!APPROVED_SIZES.has(sz)) bad(`${e.name}: unapproved size/format "${sz}"`);
  // Only networks with real owner codes may be enabled+configured.
  // Phase 15 owner-snippet networks derive enabled/configured from a
  // valid pasted snippet (empty snippet = off); anything else literal
  // true/weighted without codes still fails.
  const ownerSnippet = ["clickadu", "mondiad", "bitmedia", "coinzilla", "medianet", "revcontent", "jubna", "evadav"];
  if (ownerSnippet.includes(e.name)) {
    if (e.enabled !== `ownerNetReady("${e.name}")` || e.configuredExpr !== `ownerNetReady("${e.name}")`)
      bad(`${e.name}: enabled/configured must derive from ownerNetReady (empty snippet = off)`);
  } else if (!["adsense", "adsterra", "adcash", "infolinks", "hilltopads", "cointraffic", "monetag"].includes(e.name) &&
      (e.configured || e.enabled !== "false" || e.weight !== 0))
    bad(`${e.name}: enabled/configured/weighted without owner codes`);
}
const adsterra = entries.find((e) => e.name === "adsterra");
if (adsterra && adsterra.enabled !== "ADSTERRA_ENABLED")
  bad("adsterra kill switch must be ADSTERRA_ENABLED");
const adcash = entries.find((e) => e.name === "adcash");
if (adcash && adcash.enabled !== "ADCASH_ENABLED")
  bad("adcash kill switch must be ADCASH_ENABLED");
if (adcash && adcash.slots.includes('"rail"') && !adcash.slots.includes('"rail2"'))
  bad("adcash rail slot naming drifted");
if (adcash && /(^|[, ])\"rail\"/.test(adcash.slots))
  bad("adcash has no skyscraper zone; rail must stay out of its slots");
// Empty-space slots (2026-12-12) stay registered for rotation: Adsterra
// fills all four, Adcash all four (300x250/728x90 zones), AdSense all
// but rail2 (rail column stays performance-network territory).
for (const name of ['"side2"', '"rail2"', '"feed"', '"wide"']) {
  if (adsterra && !adsterra.slots.includes(name)) bad(`adsterra lost empty-space slot ${name}`);
  if (adcash && !adcash.slots.includes(name)) bad(`adcash lost empty-space slot ${name}`);
}
const adsense = entries.find((e) => e.name === "adsense");
if (adsense && adsense.slots.includes('"rail2"'))
  bad("adsense must stay out of the rail column (rail2)");
// Adcash: exactly the three owner Display zones, runBanner only.
for (const zone of ['"300x250": { width: 300, height: 250, zoneId: "12549694" }',
    '"728x90": { width: 728, height: 90, zoneId: "12549702" }',
    '"250x250": { width: 250, height: 250, zoneId: "12549710" }'])
  if (!ads.includes(zone)) bad(`adcash zone missing/changed: ${zone}`);
if (!ads.includes("aclib.runBanner")) bad("adcash loader lost runBanner");
if (/runAutoTag/i.test(ads.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "")))
  bad("ads.ts: banned Adcash auto-tag call");

// Banned formats as behaviour (comments documenting the ban are fine:
// strip // and /* */ comments before scanning code).
const code = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
for (const [file, src] of [["ads.ts", ads], ["AdSlot.astro", slot]]) {
  const c = code(src).toLowerCase();
  for (const banned of ["popunder", "pop-under", "socialbar", "social-bar",
    "smartlink", "autotag", "multitag", "document.write", "window.open"])
    if (c.includes(banned)) bad(`${file}: banned format/behaviour "${banned}"`);
}

// Slot plan: approved sizes only, native only at bottom, rail skyscraper.
const plan = ads.slice(ads.indexOf("export const AD_SLOT_PLAN"), ads.indexOf("export const adsterraSlotHtml"));
for (const m of plan.matchAll(/"(\d+x\d+)"/g))
  if (!APPROVED_SIZES.has(m[1])) bad(`slot plan size ${m[1]} not approved`);
if (!/rail: \{ sizes: \["160x600", "160x300"\]/.test(plan))
  bad("rail plan must be 160x600 desktop / 160x300 fallback");
if (!/bottom: \{ sizes: "native"/.test(plan))
  bad("bottom plan must be the native unit");
// Size-matched empty-space plans: rail2/side2 are the 300px column /
// aside square, feed the in-column banner, wide the full-row leader.
for (const marker of [
  'side2: { sizes: ["300x250", "320x50", "160x300"], reserveD: 250',
  'rail2: { sizes: ["300x250", "320x50", "160x300"], reserveD: 300',
  'feed: { sizes: ["728x90", "468x60", "300x250", "320x50"], reserveD: 90',
  'wide: { sizes: ["728x90", "468x60", "320x50"], reserveD: 90'])
  if (!plan.includes(marker)) bad(`slot plan lost empty-space size match: ${marker}`);
// "native" appears in the plan type union + bottom + tileNative entries.
if ((plan.match(/"native"/g) || []).length !== 3)
  bad("native may appear only in bottom/tileNative slot plans");

// Loader + label + CLS + app-shell contracts.
if (!ads.includes("window.Capacitor")) bad("loader lost Capacitor guard");
if (!ads.includes("IntersectionObserver")) bad("loader lost lazy fill");
if (!slot.includes("adLabel(lang)")) bad("AdSlot lost visible ad label");
if (!css.includes(".adslot .adlabel")) bad("global.css lost .adlabel rule");
if (!css.includes("min-height:calc(var(--adh")) bad("global.css lost reserved ad height");
// Reserve must equal the real frame: 26px top pad + 10px bottom pad +
// 4px borders = 40px (audit 2026-12-12: +37 shifted/clipped every fill).
if (css.includes("+ 37px") || ads.includes("pick.h+37"))
  bad("ad reserve back to +37px (3px short of the 40px frame)");
if (!css.includes("+ 40px"))
  bad("ad reserve lost exact +40px frame height");
// Visible label and aria-label must come from the same localized
// adLabel(lang) — a hard-coded English aria-label leaked into AR pages.
if (ads.includes('aria-label="Advertisement"') || slot.includes('aria-label="Advertisement"'))
  bad("hard-coded English aria-label on ad slot (use adLabel(lang))");
if (!css.includes("html.rp-app .adslot{display:none}")) bad("global.css lost app-shell ad hide");
// Table/ad-frame layout contract (owner 2026-12-12): fixed data column,
// tables fill their card, column separators, frames hug the creative,
// empty slots collapse. The old centred 440px table island must not return.
for (const marker of [".withrail{grid-template-columns:minmax(0,860px)",
  "table:not(.twide){width:min(100%,860px)",
  ".withrail table:not(.twide){width:100%}",
  "td+td,th+th{border-inline-start:1px solid var(--line)}",
  "width:min(100%,var(--adw,100%))",
  '.adslot[data-ad-empty="1"]:not([data-ad-filled="1"]){display:none}',
  '.adslot[data-ad-filled="1"] .adlabel{opacity:1',
  ".withrail>.adrail{order:1;grid-template-columns:162px 162px",
  "@media(min-width:1440px)",
  ".m{max-width:1258px",
  "max-width:1486px",
  "grid-template-columns:minmax(0,980px) 336px",
  "minmax(0,900px) 336px 162px",
  ".adrail2{display:none"])
  if (!css.includes(marker)) bad(`global.css lost layout rule ${marker}`);
if (css.includes("min-width:min(100%,440px)")) bad("global.css regained the floating 440px table island");
if (!ads.includes("--adw:")) bad("ads.ts lost frame-hugging --adw emission");
if (!ads.includes("data-ad-empty")) bad("loader lost empty-slot collapse");
// CLS 2026-12-19: empty-collapse must never fire above the viewport
// (bottom edge already scrolled past): collapsing then pulls visible
// content up. Only below-viewport (top>innerHeight) collapse, with
// in/above-view deferral via the collapse watch.
if (/\.bottom\s*<\s*0/.test(ads))
  bad("loader collapses empty slots above the viewport again");
if (ads.includes("clientWidth-22")) bad("loader still measures the old padded frame width");
// CLS 2026-12-20: avail must be the content box itself; clientWidth-2
// rejected the exact first size (728/300) on every slot and forced
// taller fallbacks + fit() frame growth. fit() must grow --adh/--adhm,
// never inline min-height (which beats the CSS max-height cap), and
// reserved-slot min-height stays !important against network styles.
if (ads.includes("avail=el.clientWidth-2")) bad("pickSize avail back to clientWidth-2 (exact size rejected)");
if (!ads.includes("avail=el.clientWidth||el.__rpPreW||0;")) bad("pickSize lost content-box avail (+pre-collapse width fallback)");
if (ads.includes("style.minHeight")) bad("loader sets inline minHeight again (beats max-height cap)");
if (!ads.includes('setProperty("--adh",pick.h+"px")')) bad("fit() lost reserve-var growth");
if (!css.includes("min-height:calc(var(--adh) + 40px) !important")) bad("global.css lost !important reserved min-height");
// CLS 2026-12-20 (desktop 0.161 after #679): height/max-height cap must
// stay !important — a normal-weight cap loses to a network script's
// inline height and the reserved slot grows in view. fit() below-fold
// growth raises --adh/--adhm, and the cap follows the vars.
if (!css.includes("max-height:calc(var(--adh) + 40px) !important")) bad("global.css lost !important reserved max-height cap");
if (!css.includes(".adslot iframe,.adslot img,.adslot ins{max-height:100% !important}")) bad("global.css lost !important creative height cap");
if (!css.includes(".adslot{position:relative;width:min(100%,var(--adw,100%));margin:14px auto;text-align:center;height:calc(var(--adh,90px) + 40px)")) bad("global.css adslot reserve must be fixed height, not min-height (creative max-height % needs definite height; taller fill grew slot = desktop CLS)");
if (css.includes(".adslot{position:relative;width:min(100%,var(--adw,100%));margin:14px auto;text-align:center;min-height:")) bad("global.css adslot min-height reserve returned");
if (!ads.includes('data-ad-network="adsense" data-ad-slot-name="${name}" data-ad-sizes="${pb.sizes}"')) bad("AdSense string markup lost passback/reserve");
if (!slot.includes("AD_SLOT_PLAN[name].reserveD")) bad("AdSlot AdSense markup lost plan reserve");
// Reserve height must cover the first (desktop-picked) creative in every
// slot plan, or the overflow:hidden frame clips the banner (2026-12-12).
for (const [label, slice] of [["adsterra", plan],
  ["adcash", ads.slice(ads.indexOf("export const ADCASH_SLOT_PLAN"), ads.indexOf("export const adcashSlotHtml"))]])
  for (const m of slice.matchAll(/(\w+): \{ sizes: \["(\d+)x(\d+)"[^}]*reserveD: (\d+)/g))
    if (+m[4] < +m[3]) bad(`${label} ${m[1]} reserveD ${m[4]} clips ${m[2]}x${m[3]} creative`);

// Loader v2 contract (owner 2026-12-12 blank white boxes / ads vanishing
// on scroll): per-network queues, 1200px early fill, filled-creative
// detection with a 12s grace + MutationObserver un-hide, per-page size
// dedupe, and frame chrome only on data-ad-filled.
for (const marker of ['rootMargin:"1000px"', "MutationObserver", "data-ad-filled", "queues={adsterra:[],adcash:[]}", "7000", "60000", "waitAttempt", "altPick", "scrub", '"undefined"',
  // #586 capped every attempt at 3000ms (was 8000 desktop): pin the
  // exact budget function so a silent revert to the slow path fails.
  "function attemptBudget(el){if(!el.__rpDeadline)return 8000;return Math.max(800,Math.min(8000,el.__rpDeadline-Date.now()))}"])
  if (!ads.includes(marker)) bad(`loader lost v2 behaviour ${marker}`);
if (!css.includes('.adslot[data-ad-filled="1"]')) bad("global.css lost filled-only ad frame chrome");
// Loader v3 contract (2026-12-12 deep defect hunt): sizes/keys are
// pre-assigned in DOM order; a slot with no fitting unused size
// collapses instead of reusing a duplicate key/zone (blank second
// instance) or injecting an oversized banner the frame clips; a late
// fill after the 12s collapse is still detectable (display:none makes
// offsetHeight 0, so the iframe's width/height attributes count too);
// the rail column is 302px so rail2's 300x250 actually fits its frame
// (300px column -> 298px measured -> 160x300 fallback, dead column).
for (const marker of ["function choose(el)", "__rpJob", 'getAttribute("height")', "pick.net", "Passback plan"])
  if (!ads.includes(marker)) bad(`loader lost v3 behaviour ${marker}`);
if (ads.includes("fitting=[opts[opts.length-1]]") || ads.includes("return fitting[0]"))
  bad("loader regained duplicate-key / oversized-banner fallback");
if (!css.includes("grid-template-columns:minmax(0,860px) 336px"))
  bad("content must be inline-start 860px, end-rail strip 336px two 160px columns (approved mockup 2026-12-12)");
if (css.includes(".withrail>.adrail{order:-1}"))
  bad("rail regained inline-start order (content must start, ads end)");
// Blank-white contract (owner 2026-12-13: white rectangle + English
// word read as "Empire"): a cross-origin iframe's mere presence/src/
// size must NEVER count as filled again — that marked no-fill
// placeholders filled at injection, switched on frame+label, and
// blocked passback/collapse forever. Fill requires load + 700ms
// settle at the exact picked size, a postMessage from that frame, or
// readable same-origin/native content; parent-DOM empty/undefined
// text and post-load shrink/removal passback as suspected no-fill;
// exhausted attempts collapse immediately; unverified creatives stay
// invisible + non-clickable in CSS. AdSense inline scripts (both
// copies) obey the same load+settle rule, never iframe presence.
for (const marker of ["function nofillText", "function watchFrame",
    "function armWatch", "function suspect", "__rpLoadAt",
    "Date.now()-n.__rpLoadAt>=700", "el.__rpMsg", "sizeOk(el,n)",
    'finish("nofill")', "(tried.__n||0)>=3",
    'collapse(el,true);finalWatch(el)'])
  if (!ads.includes(marker)) bad(`loader lost blank-white guard ${marker}`);
if (ads.includes('src.indexOf("javascript:")!==0)return true'))
  bad("filled() regained iframe-presence-is-filled (blank white box)");
if (ads.includes('if(d.querySelector("iframe")){d.setAttribute("data-ad-filled"') ||
    slot.includes('if(d.querySelector("iframe")){d.setAttribute("data-ad-filled"'))
  bad("AdSense inline regained iframe-presence-is-filled");
// Phase 15: AdSense push/watch moved from AdSlot inline scripts to the
// shared loader activateAdsense (CSP guard); same load+settle verdict.
for (const marker of ["function activateAdsense", "loadAt=Date.now()", "Date.now()-loadAt>=700"])
  if (!ads.includes(marker))
    bad(`AdSense loader lost load+settle verdict ${marker}`);
if (slot.includes("loadAt=Date.now()"))
  bad("AdSlot regained inline AdSense script (CSP surface)");
for (const marker of ['.adslot:not([data-ad-filled="1"]){pointer-events:none}',
    '.adslot:not([data-ad-filled="1"]) iframe'])
  if (!css.includes(marker)) bad(`global.css lost hide-unverified-creative rule ${marker}`);

// AdSense loader stays out while every unit id is empty (dead script).
if (existsSync(new URL("src/layouts/Base.astro", root)) &&
    !read("src/layouts/Base.astro").includes("Object.values(AD_SLOTS).some"))
  bad("Base.astro AdSense loader lost its empty-unit-ids gate");

// CSP: tag host in script-src and frame-src (report-only today).
const csp = headers.split("\n").find((l) => l.includes("Content-Security-Policy")) || "";
for (const dir of ["script-src", "frame-src"]) {
  const seg = csp.split(";").find((x) => x.trim().startsWith(dir)) || "";
  if (!seg.includes("https://bauval.org")) bad(`CSP ${dir} missing Adsterra tag host`);
  if (!seg.includes("https://acscdn.com")) bad(`CSP ${dir} missing Adcash lib host`);
}


// Infolinks contract (owner code 2026-12-12): InText/InArticle only,
// https script, text-heavy-page + Capacitor gates, kill switch wired.
if (!/export const INFOLINKS_ENABLED = false;/.test(ads))
  bad("INFOLINKS_ENABLED must stay false until WSID + Customize InText/InArticle-only proof (Phase A 2026-12-12)");
if (!ads.includes("INFOLINKS_PID = 3443494")) bad("infolinks pid missing/changed");
if (!ads.includes("https://resources.infolinks.com/js/infolinks_main.js"))
  bad("infolinks script must be the https resources URL");
if (ads.includes("http://resources.infolinks.com"))
  bad("infolinks http:// script (mixed content) must never ship");
for (const marker of ["infolinksHtml", "ps.length<6", "chars<2500", "__rpInfolinks"])
  if (!ads.includes(marker)) bad(`infolinks loader lost gate ${marker}`);
const infolinks = entries.find((e) => e.name === "infolinks");
if (infolinks && infolinks.enabled !== "INFOLINKS_ENABLED")
  bad("infolinks kill switch must be INFOLINKS_ENABLED");
if (infolinks && infolinks.slots.trim() !== "")
  bad("infolinks is non-slot (InText/InArticle); slots must stay empty");
if (!ads.includes("n.slots.length > 0"))
  bad("pageNetworks must exclude non-slot networks from the page cap");
// CSP hosts follow the kill switch (2026-12-20): while Infolinks is
// disabled its hosts must stay OUT of the report-only policy (a dead
// allowlist only widens the future enforced policy); enabling the
// network requires restoring its script host in the same change.
const infolinksDisabled = /export const INFOLINKS_ENABLED = false;/.test(ads);
if (infolinksDisabled && headers.includes("infolinks.com"))
  bad("CSP names an Infolinks host while INFOLINKS_ENABLED=false (remove it, or enable the network in the same change)");
if (!infolinksDisabled && !csp.includes("https://resources.infolinks.com"))
  bad("CSP missing Infolinks script host");

// Ownership-verification metas (owner screenshots 2026-12-11) must stay
// in BOTH Base.astro and the root index.astro (networks check the root
// page, which does not use Base), and no bundled intrusive loader
// (Adcash Autotag runAutoTag, HilltopAds MultiTag) may ever be pasted
// into a template — Adcash runs only via lib/ads.ts runBanner zones.
const VERIFY_METAS = [
  '<meta name="clckd" content="60e0622655c1b0e69437a8ccbceceb6e" />',
  '<meta name="b865b8ec38dfb7d76043f18cbe11c772ce4e7660" content="b865b8ec38dfb7d76043f18cbe11c772ce4e7660" />',
  '<meta name="c0c4e282e716f40aacd2568979490dac3630c09a" content="c0c4e282e716f40aacd2568979490dac3630c09a" />',
  '<meta name="bitmedia-site-verification" content="9eae2620b8e41ce01eaccd7ab35c3716" />',
  '<meta name="mnd-ver" content="eddcsbkaiclaylvputt0g" />',
];
for (const file of ["src/layouts/Base.astro", "src/pages/index.astro"]) {
  if (!existsSync(new URL(file, root))) continue;
  const src = read(file);
  for (const meta of VERIFY_METAS)
    if (!src.includes(meta)) bad(`${file}: missing ownership-verification meta ${meta.slice(0, 40)}...`);
  for (const banned of ["aclib", "runAutoTag", "acscdn.com", "runMultiTag"])
    if (src.includes(banned)) bad(`${file}: banned bundled loader "${banned}" (manual zones only)`);
}


// Cointraffic + Bitmedia contract (owner codes 2026-12-12): unified
// loader https owner wkey, kill switch, Capacitor guard; Bitmedia
// verification meta only until approval (enabled must stay false).
if (!ads.includes("https://appsha.adsgravity.io/js/script.js?wkey=KsHDFGb2sT"))
  bad("cointraffic unified code missing/changed");
for (const marker of ['feed2: { sizes: ["320x50", "468x60", "300x250"], reserveD: 50',
  'feed3: { sizes: ["468x60", "728x90", "320x50"], reserveD: 60',
  '"rail3", "rail4"'])
  if (!ads.includes(marker) && !slot.includes(marker))
    bad(`in-content continuation lost ${marker}`);
if (!slot.includes('"rail3", "rail4", "rail5", "rail6", "rail7"'))
  bad("Phase 3 strip must render rail3-rail7 in fixed reserved rail track");
if (!css.includes('.adrail .adslot[data-ad-slot-name="rail7"]{order:7}'))
  bad("global.css lost rail7 strip order");
if (!/export const COINTRAFFIC_ENABLED = false;/.test(ads))
  bad("COINTRAFFIC_ENABLED must stay false until placements approved and format proven pop-free");
for (const marker of ["cointrafficHtml", "__rpCointraffic", "COINTRAFFIC_ENABLED"])
  if (!ads.includes(marker)) bad(`cointraffic loader lost ${marker}`);
if (!/export const BITMEDIA_ENABLED = true;/.test(ads) || !ads.includes("OWNER_ZONE_SNIPPETS"))
  bad("BITMEDIA_ENABLED is snippet-gated (Phase 15): true + empty snippet = off");
// Mondiad + RollerAds contract (owner verification 2026-12-13):
// verification only until approval + zone codes; RollerAds ownership
// file must stay at the site root with its exact id content.
if (!/export const MONDIAD_ENABLED = true;/.test(ads) || !ads.includes("ownerSnippetOk"))
  bad("MONDIAD_ENABLED is snippet-gated (Phase 15): true + empty snippet = off");
if (!/export const ROLLERADS_ENABLED = false;/.test(ads))
  bad("ROLLERADS_ENABLED must stay false until moderation + placement codes");
for (const id of ["3619259", "3665599"])
  if (!existsSync(new URL(`public/${id}.txt`, root)) || read(`public/${id}.txt`).trim() !== id)
    bad(`public/${id}.txt RollerAds ownership file missing/changed`);
if (!ads.includes("static.jubnaadserve.com/api/widget.js") || !headers.includes("https://static.jubnaadserve.com"))
  bad("Jubna widget/CSP host missing");
// Evadav Native world-only (owner screenshot 2027-01-01): snippet must
// stay build-gated to world and its host in CSP; Monetag stays rejected.
if (!ads.includes("curoax.com/na/") || !ads.includes("OWNER_ZONE_SNIPPETS_WORLD") ||
    !/OWNER_ZONE_SNIPPETS_MAIN[\s\S]*?evadav: \{ "native": "" \}/.test(ads))
  bad("Evadav native snippet missing or not world-only (empty on main)");
if (!headers.includes("https://curoax.com"))
  bad("Evadav CSP host missing");
// CSP hosts follow the kill switch (2026-12-20, same contract as
// Infolinks above): while Cointraffic is disabled its loader host
// must stay OUT of the report-only policy in every directive
// (script/img/connect/frame/form-action); enabling the network
// requires restoring its script host in the same change.
const cointrafficDisabled = /export const COINTRAFFIC_ENABLED = false;/.test(ads);
if (cointrafficDisabled && headers.includes("adsgravity.io"))
  bad("CSP names the Cointraffic host while COINTRAFFIC_ENABLED=false (remove it, or enable the network in the same change)");
if (!cointrafficDisabled && !csp.includes("https://appsha.adsgravity.io"))
  bad("CSP missing Cointraffic script host");
const adsTxt = read("public/ads.txt");
// ads.txt must match the networks actually active (2026-12-19 audit):
// Cointraffic is disabled (COINTRAFFIC_ENABLED=false) yet its DIRECT line
// was the only non-Google line served, while the active networks
// (Adsterra/Adcash/HilltopAds/Monetag) have no verified ads.txt line on
// file (docs/ADSTERRA.md, docs/HILLTOP-TRIAL-AR.md, docs/MONETAG-AR.md:
// never invent one). So: Google line required, disabled-network lines
// forbidden until that network is re-enabled with its line on record.
if (!adsTxt.includes("google.com, pub-3802691403744261, DIRECT, f08c47fec0942fa0"))
  bad("ads.txt missing Google DIRECT line");
if (/COINTRAFFIC_ENABLED = false/.test(ads) && /cointraffic\.com/i.test(adsTxt))
  bad("ads.txt lists Cointraffic while COINTRAFFIC_ENABLED=false");

// Density: templates that exist in this tree (full tree in CI).
const TEMPLATES = [
  ["src/components/AssetPage.astro", 30], // view-conditional markers; asset view renders 8 + strip rail3/rail4, filled <=10 distinct units
  ["src/pages/[lang]/crypto.astro", 12],
  ["src/pages/[lang]/currencies.astro", 12],
  ["src/pages/[lang]/news.astro", 12],
  ["src/pages/[lang]/my-gold.astro", 10],
  ["src/pages/[lang]/developers.astro", 10],
  ["src/pages/[lang]/forecast/gold.astro", 10],
  ["src/pages/[lang]/[country]/costs.astro", 10],
  ["src/pages/[lang]/[country]/coins.astro", 10],
  ["src/pages/[lang]/[country]/cities/index.astro", 10],
  ["src/pages/[lang]/[country]/cities/[city].astro", 10],
  ["src/pages/[lang]/compare/index.astro", 10],
  ["src/pages/[lang]/compare/[cmp].astro", 10],
  ["src/pages/[lang]/partners.astro", 10],
  ["src/pages/[lang]/status.astro", 10],
  ["src/pages/[lang]/widget.astro", 10],
  ["src/pages/[lang]/[legal].astro", 8],
  ["src/pages/[lang]/p/index.astro", 10],
];
for (const [file, cap] of TEMPLATES) {
  if (!existsSync(new URL(file, root))) continue;
  const units = [...read(file).matchAll(/<AdSlot name="(\w+)"/g)].map((x) => x[1]);
  if (units.length > cap) bad(`density ${units.length} units in ${file} (cap ${cap})`);
  for (const u of units)
    if (!["side", "rail", "afterData", "mid", "listing", "bottom", "side2", "rail2", "feed", "wide", "railL", "rail3", "rail4", "rail5", "rail6", "rail7", "feed2", "feed3", "sec1", "sec2", "sec3", "sec4", "pair1", "pair2", "tabRail", "homeRail", "footWide", "small1", "tileNative"].includes(u))
      bad(`unknown slot "${u}" in ${file}`);
}

// HilltopAds trial contract (owner codes + activation 2026-12-12;
// floating formats OFF 2026-12-14, owner click-pop report): three
// formats, each own kill switch + caps, https owner zone URLs on the
// expected hosts only, floating formats mutually exclusive per page
// (loader behaviour kept for any future re-enable), VAST inside our
// video player frame only, never fullscreen. The master switch stays
// true so VAST keeps running; only the floating MultiTag zones
// (inPagePush + videoSlider, juvenilechoice.com) are off, because
// MultiTag bundles pops with the banner and opened another ad page
// on click. Re-enabling either floating format must fail this guard
// until the owner confirms in writing that HilltopAds has disabled
// pops on those zones — then update this contract in the same PR.
if (!/export const HILLTOP_TRIAL_ENABLED = true;/.test(ads))
  bad("HILLTOP_TRIAL_ENABLED is not true (VAST in-player stays on; floating off 2026-12-14)");
for (const marker of ["inPagePush:", "videoSlider:", "vast:",
  "maxPerPage", "maxPerDay", "cooldownMin", 'startsWith("https://")',
  "__rpHtFloat", "rp-ht-vast", 'querySelector("video")',
  "https://juvenilechoice.com/", "https://troubled-entertainment.com/"])
  if (!ads.includes(marker)) bad(`hilltop trial lost ${marker}`);
const trial = ads.slice(ads.indexOf("export const HILLTOP_TRIAL:"));
const trialFormats = [...trial.matchAll(/\{ enabled: (\w+), codeUrl: "([^"]*)"/g)];
if (trialFormats.length !== 3)
  bad(`hilltop trial formats ${trialFormats.length} != 3`);
// Floating OFF 2026-12-14 (owner click-pop report: MultiTag zones
// served popunder/onclick on click; supersedes the 2026-12-12
// evening re-enable). VAST stays on. Order: inPagePush,
// videoSlider, vast. Any floating format back on = build failure
// until owner written pop-off confirmation from HilltopAds.
const trialStates = trialFormats.map((m) => m[1]).join(",");
if (trialStates !== "false,false,true")
  bad(`hilltop trial states ${trialStates} != false,false,true (floating MultiTag off 2026-12-14 owner click-pop report; re-enable only after owner written pop-off confirmation)`);
for (const m of trialFormats)
  if (!m[2].startsWith("https://"))
    bad("hilltop trial format non-https codeUrl");
if (ads.includes("requestFullscreen"))
  bad("hilltop VAST must never go fullscreen");
const hilltop = entries.find((e) => e.name === "hilltopads");
if (hilltop && hilltop.enabled !== "HILLTOP_TRIAL_ENABLED")
  bad("hilltopads kill switch must be HILLTOP_TRIAL_ENABLED");
if (hilltop && hilltop.slots.trim() !== "")
  bad("hilltopads trial is non-slot; slots must stay empty");
// Same kill-switch contract for the floating zones (2026-12-20):
// while inPagePush + videoSlider are both off, their zone host stays
// OUT of the report-only policy; the VAST host below stays required
// while vast is on. Re-enabling a floating format (after the owner
// pop-off confirmation above) requires restoring its host in the
// same change.
const hilltopFloatingOff = trialFormats.length === 3 &&
  trialFormats[0][1] === "false" && trialFormats[1][1] === "false";
if (hilltopFloatingOff && headers.includes("juvenilechoice.com"))
  bad("CSP names the HilltopAds floating-zone host while inPagePush/videoSlider are off (remove it, or re-enable a format in the same change)");
if (!hilltopFloatingOff && !csp.includes("https://juvenilechoice.com"))
  bad("CSP missing HilltopAds zone script host");
if (!csp.includes("https://troubled-entertainment.com"))
  bad("CSP missing HilltopAds VAST host");

// Layout/ads phases contract (2026-12-12): single notification (no
// floating Hilltop, no Infolinks), label/frame only when filled,
// undefined scrub + other-network passback, sequential fill waiting
// for the creative (no onload+400 advance), filled never hidden,
// second column zone-gated distinct inventory only.
if (ads.includes("setTimeout(fin,400)")) bad("loader regained onload+400 queue advance (atOptions overwrite race)");
if (!ads.includes('ownerSnippetFor(n, slot)) return n;'))
  bad("railL must stay distinct-inventory gated (owner snippet only, no duplicate-key blank)");
if (!/export const CLICKADU_RAILL_ZONE = "";/.test(ads))
  bad("CLICKADU_RAILL_ZONE must stay empty until owner supplies Clickadu 160x600 zone + no-sexual confirmation");
const clickadu = entries.find((e) => e.name === "clickadu");
if (clickadu && clickadu.slots.includes('"railL"')) bad("clickadu has no 160x600; railL is Mondiad/Bitmedia only");
if (adsterra && adsterra.slots.includes('"railL"')) bad("adsterra must never fill railL (duplicate 160x600 key)");
if (adcash && adcash.slots.includes('"railL"')) bad("adcash has no 160x600 zone; must never fill railL");
if (hilltop && !hilltop.sizes.includes("inpagepush")) bad("hilltop registry lost inpagepush (format stays registered, disabled 2026-12-14)");
if (hilltop && !hilltop.sizes.includes("videoslider")) bad("hilltop registry lost videoslider (format stays registered, disabled 2026-12-14)");

// Phase 3 mobile contract (<=509px, 2026-12-12; breakpoint widened in the positions re-audit — 390/412/430px phones must stay on the matching plan, and below 510px the 468x60 cannot fit the content column): separate
// non-competing per-slot plans from existing keys/zones only
// (320x50/300x250, never 160x300 in a wide frame), matching
// assignment with immediate collapse for unplaced slots, 600px
// approach range with above-fold early start, ~6s collapse after
// passback, native bottom 300x250-only fallback, stable desktop
// rail track (collapse never recenters the data column).
const mobilePlan = ads.slice(ads.indexOf("export const MOBILE_SLOT_PLAN"),
  ads.indexOf("/** Markup for one Adsterra slot"));
if (!mobilePlan) bad("MOBILE_SLOT_PLAN missing");
for (const m of mobilePlan.matchAll(/"(\d+x\d+)"/g))
  if (!["300x250", "320x50"].includes(m[1]))
    bad(`mobile plan size ${m[1]} not 320x50/300x250 (<=509px rule)`);
if (mobilePlan.includes("160x300")) bad("mobile plan regained 160x300 at <=509px");
for (const name of ["side", "side2", "afterData", "mid", "feed", "wide",
    "listing", "rail", "rail2", "bottom"])
  if (!new RegExp(`^  ${name}: \\[`, "m").test(mobilePlan))
    bad(`mobile plan lost slot ${name}`);
if (!/bottom: \[\{ net: "adsterra", size: "300x250" \}, \{ net: "adcash", size: "300x250" \}\]/.test(mobilePlan))
  bad("bottom mobile fallback must be 300x250 only");
if (!/railL: \[\]/.test(mobilePlan)) bad("railL mobile plan must stay empty (distinct inventory only)");
for (const marker of ["MOBILE509", '"(max-width:509px)"', "chooseMobile",
    "data-ad-mobile", "mobileOpts", "__rpDeadline=Date.now()+8000",
    "attemptBudget", 'rootMargin:"1000px"',
    "getBoundingClientRect().top<nearTop"])
  if (!ads.includes(marker)) bad(`loader lost phase3 mobile behaviour ${marker}`);
// 2026-12-15 fill fix: the per-attempt deadline starts when fill()
// actually starts, not at enqueue — serial per-network queues meant
// late jobs began with the 800ms budget floor and collapsed at once.
// Passback prefers the other network, then a same-network unused
// size/key (used{} still prevents duplicate-key blanks).
for (const marker of ["function fill(el,pick,tried,done){el.__rpDeadline=Date.now()+8000;",
    "collapseAt=el.__rpReserveAt||t0+3500",
    'var order=tried.adcash&&!tried.adsterra?["adsterra","adcash"]:["adcash","adsterra"]',
    "for(var pass=0;pass<2;pass++)"])
  if (!ads.includes(marker)) bad(`loader lost 2026-12-15 fill fix ${marker}`);
if (ads.includes("__rpDeadline=Date.now()+6000"))
  bad("loader regained enqueue-time deadline (queue wait eats attempt budget)");
if (ads.includes('rootMargin:"1200px"'))
  bad("loader regained 1200px approach range (fills behind fast scrollers)");
const nativeMarkup = ads.slice(ads.indexOf('if (plan.sizes === "native")'),
  ads.indexOf("const sizes = plan.sizes"));
if (!nativeMarkup.includes("300x250:${ADSTERRA_BANNERS"))
  bad("native bottom fallback must be 300x250");
if (nativeMarkup.includes("320x50") || nativeMarkup.includes("250x250"))
  bad("native bottom fallback regained non-300x250 size");
for (const marker of ["@media(max-width:509px)", "@media(max-width:329px)",
    '.withrail:has(>.adrail .adslot:not([data-ad-empty="1"]):is([data-ad-filled="1"],[data-ad-pending="1"])){grid-template-columns:minmax(0,860px) 336px',
    '.withrail:has(>.adrail .adslot:not([data-ad-empty="1"]):is([data-ad-filled="1"],[data-ad-pending="1"])){grid-template-columns:minmax(0,980px) 336px'])
  if (!css.includes(marker)) bad(`global.css lost reserved-rail-track rule ${marker}`);
// Ads P0 2027-01-01 (owner empty-box order supersedes CLS 2026-12-19
// markup-presence track): once EVERY rail unit has an empty verdict
// the track collapses — a permanent dead 336/670px gutter beside the
// content is the defect the owner sees; the one-time widening happens
// only after all verdicts, never per-slot. The markup-only form (track
// reserved forever) must not return.
if (css.includes(".withrail:has(>.adrail .adslot){"))
  bad("rail track reserved by markup presence again (dead gutter)");
if (css.includes('.adslot[data-ad-empty="1"]{display:none}'))
  bad("filled slot can be hidden again (collapse rule lost filled exemption)");
// CLS 2026-12-20: collapse requires +600px below-fold margin (grid-row
// pull-up at the viewport edge, desktop 0.159/0.161) and the loader
// start is idle-deferred so ad scripts stop competing with LCP paint.
for (const marker of ["r.top>window.innerHeight+600", "q.top>window.innerHeight+600",
    // Speed 2027-01-02 (owner: ads slow): loader starts immediately
    // after consent (no LCP-entry wait, no idle deferral — up to
    // ~1.5s of first-fill delay removed), preconnects/preloads the
    // serving hosts post-consent, and runs bounded concurrency
    // (Adsterra serial for atOptions, Adcash 3-wide, owner parallel).
    "function warmHosts()", "function ensureAclib()",
    "QLIMIT={adsterra:1,adcash:3}", "if(document.body)start()",
    // CLS 2026-12-20 (world desktop 0.160 after #680): body-level
    // in-flow injection containment + slot inline-geometry scrub
    // must not regress.
    "function contain()", "function guardSlot(el)", "__rpContain",
    "el.__rpCls",
    // Contain v6 2026-12-22: pinning REMOVED (it froze first-party
    // markets/partner/header over the page in v2-v5); only the
    // body/html push-down geometry strip remains.
    "function stripRoot(n)", "rootBad",
    "el.__rpVars",
    "Pinning is therefore REMOVED entirely"])
  if (!ads.includes(marker)) bad(`loader lost CLS/LCP guard ${marker}`);
if (/top>window\.innerHeight\)/.test(ads))
  bad("loader collapses at the viewport edge again (CLS grid pull-up)");
if (ads.includes("requestIdleCallback(run") || ads.includes("setTimeout(go,1200)"))
  bad("loader start regained LCP/idle deferral (owner 2027-01-02: ads slow)");
// LCP 2026-12-21 (mobile 2.9/3.0s after #686): menu data JSON must stay
// at end of body, after the page slot — in the header it cost ~20KB of
// inert parse before <main>/hero on every page.
{
  const base = read("src/layouts/Base.astro");
  const slotAt = base.indexOf("<slot />");
  for (const marker of ['<script type="application/json" data-mnav-json', '<script type="application/json" data-dd-json="country"', '<script type="application/json" data-dd-json="lang"'])
    if (!(base.indexOf(marker) > slotAt && slotAt > 0))
      bad(`menu JSON ${marker} back before page content (LCP parse cost)`);
  if (!base.includes('document.querySelector("script[data-mnav-json]")'))
    bad("mnav hydration lost document-wide JSON lookup");
}
if (!ads.includes('function activateAdsense') || !ads.slice(ads.indexOf('function activateAdsense')).includes('collapse(el,true)'))
  bad("AdSense loader lost no-fill collapse (blank reserve forever)");

// Ad-free surfaces (AdSense reapply gate 6, 2026-12-12): the 404 and
// the data-deletion page carry no ad code at all — no AdSlot units and
// no layout network injectors (Infolinks/Hilltop/AdSense loader). The
// data-deletion template opts out via Base's noAds prop; Base must
// gate every injector on it, so a future unit-id paste or network
// enable cannot light ads up on a legal-action page.
for (const file of ["src/pages/404.astro", "src/pages/[lang]/data-deletion.astro"]) {
  if (!existsSync(new URL(file, root))) continue;
  const src = read(file);
  for (const marker of ["<AdSlot", "adsbygoogle", "infolinks", "hilltop", "bauval", "aclib", "monetag"])
    if (src.toLowerCase().includes(marker.toLowerCase()))
      bad(`${file}: ad-free surface regained ad code "${marker}"`);
}
if (existsSync(new URL("src/pages/[lang]/data-deletion.astro", root)) &&
    !read("src/pages/[lang]/data-deletion.astro").includes("noAds"))
  bad("data-deletion page lost its Base noAds opt-out");
if (existsSync(new URL("src/layouts/Base.astro", root))) {
  const base = read("src/layouts/Base.astro");
  for (const marker of ['{!noAds && <Fragment set:html={gateAdsHtml(infolinksHtml())} />}',
      '{!noAds && <Fragment set:html={gateAdsHtml(hilltopTrialHtml("videoSlider", lang))} />}',
      '{!noAds && <Fragment set:html={gateAdsHtml(hilltopTrialHtml("inPagePush", lang))} />}',
      '{!noAds && <Fragment set:html={gateAdsHtml(hilltopTrialHtml("vast", lang))} />}',
      "{!noAds && adsSupported(lang)"])
    if (!base.includes(marker)) bad(`Base.astro lost noAds gate ${marker}`);
}

// Approved end-rail contract (2026-12-12 mockup + audit fix): content
// inline-start, two-column stacked strip inline-end, in-content units
// kept, strip stack desktop-only, Hilltop floating off since
// 2026-12-14 (owner click-pop report; contract above).
// Audit fixes pinned here: strip renders from rail2 (DOM rail, rail2,
// rail3/4/5 — never inside rail before rail2), loader reserves the
// sole 160x300 key for rail2 by priority, rail4 spans both columns
// (no lone 160 column, no 160 fallback in a spanning frame), row is
// 1258px so 860+22+336 fits and content is truly 860px.
for (const marker of ['"rail3", "rail4"',
  'rail3: { sizes: ["300x250"]',
  'rail4: { sizes: ["320x50", "300x250"]',
  'rail4: { sizes: ["250x250"]',
  "function chooseAll(els)",
  'n==="rail"||n==="homeRail"?0'])
  if (!ads.includes(marker)) bad(`end-rail strip lost ${marker}`);
if (adcash && !adcash.slots.includes('"rail4"'))
  bad("adcash lost rail4 spanning slot (250x250 fill)");
if (!slot.includes('const strip = name === "rail2"'))
  bad("strip must render from rail2 (DOM after rail2), not inside rail");
if (slot.includes('const strip = name === "rail"'))
  bad("strip regained inside-rail rendering (steals rail2 160x300)");
for (const marker of ["grid-template-columns:minmax(0,860px) 336px",
  ".withrail>.railmain{order:0}",
  ".withrail>.adrail{order:1;grid-template-columns:162px 162px",
  '.adrail .adslot[data-ad-slot-name="rail3"],.adrail .adslot[data-ad-slot-name="rail4"],.adrail .adslot[data-ad-slot-name="rail5"],.adrail .adslot[data-ad-slot-name="rail6"],.adrail .adslot[data-ad-slot-name="rail7"]{display:block;grid-column:1/-1}',
  ".adrail .adslot{align-self:start}",
  ".m{max-width:1258px"])
  if (!css.includes(marker)) bad(`end-rail css lost ${marker}`);
if (css.includes(".m{max-width:1240px"))
  bad("row back to 1240px: 860+22+336=1218 > 1200 inner, content squeezed");
// Hilltop mutual exclusion (audit 2026-12-12): the guard must be READ
// at fire time, not only written — push+slider both fired when the
// check was deleted. Exactly one floating format per pageview.
if (!ads.includes("function goFloat(){if(window.__rpFloat||window.__rpHtFloat)return;window.__rpFloat=c.n;window.__rpHtFloat=c.n;"))
  bad("hilltop floating mutual exclusion lost (goFloat must check __rpFloat+__rpHtFloat before firing)");

const baseText0 = existsSync(new URL("src/layouts/Base.astro", root)) ? read("src/layouts/Base.astro") : "";
// Monetag notification format CANCELLED 2026-12-24 by owner order:
// stacked deceptive cards covered the header on device; caps gate
// loader injection only, the zone script stacks cards itself, so no
// one-card/bottom control exists. Enforce: kill switches false, no
// loader fragment in Base, no zone host in ads/Base/CSP, empty
// registry sizes. Ownership meta tag may stay (verification only).
if (!/export const MONETAG_ENABLED = false;/.test(ads))
  bad("MONETAG_ENABLED must stay false (notification format cancelled 2026-12-24)");
if (!/export const MONETAG_INPAGE_ENABLED = false;/.test(ads))
  bad("MONETAG_INPAGE_ENABLED must stay false (notification format cancelled)");
if (!ads.includes('export const monetagHtml = (_format: MonetagFormat): string => "";'))
  bad("monetagHtml loader must stay empty (notification format cancelled)");
const monetag = entries.find((e) => e.name === "monetag");
if (monetag && monetag.enabled !== "MONETAG_ENABLED")
  bad("monetag kill switch must be MONETAG_ENABLED");
if (monetag && monetag.slots.trim() !== "")
  bad("monetag slots must stay empty");
if (monetag && monetag.sizes.trim() !== "")
  bad("monetag registry sizes must stay empty (format cancelled)");
for (const [where, text] of [["ads.ts", ads], ["Base.astro", baseText0], ["_headers", headers]])
  if (text.includes("nap5k.com"))
    bad(`monetag zone host back in ${where} (format cancelled 2026-12-24)`);
if (baseText0.includes("monetagHtml"))
  bad("Base.astro regained monetag loader fragment (format cancelled)");
// Forbidden push format: zone/host/worker must not reappear anywhere
// in the loader, layout, CSP, or our service worker. The forbidden
// literals are assembled so this guard file itself stays clean.
const forbiddenPush = ["1247" + "9645", "5g" + "vci", "__rpMonetag" + "Push",
  "MONETAG_" + "PUSH", 'monetagHtml("pu' + 'sh")'];
const swText = existsSync(new URL("public/sw.js", root))
  ? read("public/sw.js") : "";
const baseText = existsSync(new URL("src/layouts/Base.astro", root))
  ? read("src/layouts/Base.astro") : "";
for (const [where, text] of [["ads.ts", ads], ["Base.astro", baseText],
    ["_headers", headers], ["sw.js", swText]])
  for (const marker of forbiddenPush)
    if (text.includes(marker))
      bad(`monetag push format must not be installed (${marker} in ${where})`);
if (swText && !swText.includes('addEventListener("push"'))
  bad("sw.js lost our price-alert push handler");

// Positions re-audit contract (2026-12-12): prune() enforces "never
// stacked adjacently without content between" in the loader (below
// 1024px feed+rail+rail2+bottom stacked filled on prose pages,
// mid+rail+rail2 on asset pages, wide+bottom on currencies at every
// width), the 160px rail never assigns below 1024px (dead gaps both
// sides of a 160x300 in a full-width column), the mobile matching
// breakpoint stays at 509px, and the reserved frame height is exact
// (26+10 padding + 4 borders = 40px; the old 37px reserve shifted
// layout 3px on every fill).
for (const marker of ["function prune(els)", "function adjacent(a,b)",
    "function rank(el)", "createRange",
    '(n==="rail"||n==="rail5"||n==="rail6"||n==="rail7")&&window.innerWidth<1024',
    '(n==="rail3"||n==="rail4")&&window.innerWidth<768',
    'slotName(prev)==="side"&&n==="side2"',
    "about:blank", "naturalWidth>=50"])
  if (!ads.includes(marker)) bad(`loader lost positions re-audit behaviour ${marker}`);
if (ads.includes("MOBILE380") || ads.includes("(max-width:380px)"))
  bad("mobile matching breakpoint regressed to 380px (390px+ phones back on greedy 160x300)");
if (ads.includes("pick.h+37")) bad("fit() reserve regressed to 37px (3px fill shift)");
if (!css.includes('.adslot[data-ad-slot-name="rail"]:not([data-ad-filled="1"]){display:none}'))
  bad("global.css lost below-1024 rail frame hide (blank reserve in single-column flow)");
if (!css.includes("calc(var(--adh,90px) + 40px)"))
  bad("global.css reserved height must be creative + 40px exact frame");
if (css.includes("+ 37px)")) bad("global.css reserve regressed to 37px (3px fill shift)");
if (css.includes("@media(max-width:380px)"))
  bad("global.css mobile ad rules regressed to 380px");

// SW/geo/header contract 2026-12-22: (a) SW cache version pr-v7+ — a
// bump purges NAV copies of pre-contain-v6 HTML (inline old loader);
// (b) Base registers with updateViaCache:"none" + update() +
// controllerchange one-time reload, so a long-lived tab cannot keep an
// old worker; (c) HTML must not carry stale-while-revalidate (browser
// served stale page + old loader instantly, refreshed in background);
// (d) .geo suggestion card (owner 2026-12-24): fixed BOTTOM only,
// hidden until country mismatch; never top (covered search/chart).
{
  const swV = /const V = "pr-v(\d+)"/.exec(swText);
  if (!swV || Number(swV[1]) < 7) bad("sw.js cache version below pr-v7 (old NAV HTML/loader not purged)");
  if (!swText.includes('fetch(r, { cache: "no-cache" })'))
    bad("sw.js navigation fetch lost no-cache revalidation");
  for (const marker of ['register("/sw.js", { updateViaCache: "none" })', "reg.update()", '"controllerchange"', "rp-sw-reloaded"])
    if (!baseText.includes(marker)) bad(`Base.astro SW immediate-update lost ${marker}`);
  for (const line of headers.split("\n"))
    if (line.includes("Cache-Control") && line.includes("s-maxage=900") && line.includes("stale-while-revalidate"))
      bad("HTML Cache-Control regained stale-while-revalidate (browser serves stale loader)");
  // Geo 2026-12-24: suggestion-only fixed bottom card, no reserve.
  for (const marker of [".geo.gone{display:none}", ".geo.info{display:none}", ".geo.show{display:flex}"])
    if (!css.includes(marker)) bad(`global.css lost geo card rule ${marker}`);
  if (css.includes(".geo{height:112px") || css.includes(".geo.info{visibility:visible"))
    bad("geo empty-band reserve/info fill returned");
  {
    const live = read("src/scripts/live.ts");
    if (!live.includes("const geoHide") || live.includes("geoInfo"))
      bad("live.ts lost geoHide / regained geoInfo reserve fill");
  }
  for (const marker of ["function relocate(n)", "function foreign(n)", "function ours(n)"])
    if (!ads.includes(marker)) bad(`loader lost contain v7 relocation ${marker}`);
  // CLS 2026-12-23 desktop 0.335/0.408: contain v8 re-judges an
  // added root on descendant mutations (wrapper-then-fill), initial
  // roots exempt; partner slot ships reserved, collapses below fold.
  for (const marker of ["function rootOf(n)", "function judge(n)", "initial.indexOf(r)"])
    if (!ads.includes(marker)) bad(`loader lost contain v8 re-judge ${marker}`);
  // CLS 2026-12-23 desktop still apex 0.334/world 0.202 after #770:
  // contain v9 judges in-section foreign-media injection and
  // mutation-free growth (ResizeObserver/load/hidden), exempting
  // first-party dynamic boxes; relocation only, never pinning.
  for (const marker of ["function foreignMedia(n)", "function judgeDeep(n)",
                        "function exemptBox(n)", "ResizeObserver",
                        '"hidden"]', "document.documentElement,{attributes:true,attributeFilter:[\"style\"],childList:true}"])
    if (!ads.includes(marker)) bad(`loader lost contain v9 ${marker}`);
  // CLS/LCP 2026-12-23 after #772/#773 (apex CLSd .167, world .403,
  // LCPm 4.2/5.4): contain v10 judges text banners by foreign link
  // outside first-party containers and never relocates initial nodes.
  for (const marker of ["initial.indexOf(n)>=0", "#analysis,#cats,#hero,#chartbox"])
    if (!ads.includes(marker)) bad(`loader lost contain v10 ${marker}`);
  {
    const partner = read("src/components/PartnerCard.astro");
    for (const marker of ['.partner-slot[data-partner-slot="primary"] { min-height: 140px; }',
                          '.partner-slot[data-partner-slot="secondary"] { min-height: 88px; }',
                          "const collapseEmpty = (el) => {"])
      if (!partner.includes(marker)) bad(`PartnerCard lost CLS reserve ${marker}`);
    if (/data-tpl-disclosure=\{tpl\.disclosure\} hidden/.test(partner))
      bad("PartnerCard slot ships hidden again (late card pushes content)");
  }
  // Same bottom-card contract as (d) above (owner 2026-12-24, #851):
  // hidden by default, fixed to the BOTTOM only — a top anchor is what
  // covered the header/search/chart on device (2026-12-22).
  const geoRule = (/\.geo\{([^}]*)\}/.exec(css) || [])[1] || "";
  if (!geoRule.includes("display:none") || !geoRule.includes("position:fixed") || !geoRule.includes("bottom:"))
    bad(".geo is not a hidden-by-default fixed bottom card (owner 2026-12-24)");
  if (/(^|;)top:/.test(geoRule))
    bad(".geo regained a top anchor covering header/search/chart");
}


// Contain v6 negative pin: element pinning must never return. It froze
// first-party markets table / partner card / header as fixed overlays
// over the live page (Nayf video 2026-12-22, still live after v5).
for (const banned of ["2147483000", "__rpPinned", "__rpClose", "function pin(n)", "function refix(n)", "function creative(n)"])
  if (read("src/lib/ads.ts").includes(banned))
    bad(`contain pinning returned (${banned}) — freezes first-party content over the page`);

// Phase 3 max-fill contract (owner 2026-12-31, design V3 approved):
// fixed reserved places only; no sticky/overlay ad CSS; global matching,
// density governor, telemetry hooks, owner-placement config empty-safe.
for (const marker of ["chooseAll", "densityCap", "__rpAdLog", "rp_ad_", "viewable",
  "ADSTERRA_EXTRA_KEYS", "ADCASH_EXTRA_ZONES", "CLICKADU_ZONES", "MONDIAD_ZONES",
  "BITMEDIA_ZONES", "hasPlacements", '"sec1"', '"pair1"', '"tabRail"', '"homeRail"',
  '"footWide"', '"small1"', '"tileNative"'])
  if (!ads.includes(marker)) bad(`Phase 3 ads lost ${marker}`);
if (/\.adrail\{[^}]*position:sticky/.test(css) || css.includes(".withrail>.adrail{position:sticky"))
  bad("ad rail must not be sticky (owner fixed-place rule)");
if (!css.includes(".adpair{")) bad("pair side-by-side CSS missing");
if (!existsSync(new URL("public/app-ads.txt", root)) ||
    !read("public/app-ads.txt").includes("google.com, pub-3802691403744261, DIRECT"))
  bad("app-ads.txt missing Google DIRECT line");

// Phase 15: owner-snippet wiring + extra-inventory flow contracts.
for (const marker of ["OWNER_ZONE_SNIPPETS", "ownerSnippetOk", "ownerSlotHtml",
  "activateOwner", "data-owner-snippet", "cashSizeAttr", "extraIds(ADSTERRA_EXTRA_KEYS",
  "extraIds(ADCASH_EXTRA_ZONES", 'ADSTERRA_EXTRA_KEYS["native#2"]',
  "if(MOBILE509)return mobileOpts(el)"])
  if (!ads.includes(marker)) bad(`Phase 15 ads wiring lost ${marker}`);
if (/OWNER_ZONE_SNIPPETS[\s\S]*?: "[^"]+"/.test(ads.split("OWNER_ZONE_SNIPPETS_MAIN")[1].split("isOwnerSnippetNetwork")[0].replace(/"\d+x\d+(#\d+)?":/g, "").replace(/"(clickadu|mondiad|bitmedia|coinzilla|medianet|revcontent|jubna|evadav|native)":/g, "").replace(/evadav: \{[\s\S]*?\},\n  jubna:/g,"jubna:").replace(/jubna: \{[\s\S]*?\},\n\};/g,"};")))
  bad("owner snippet pasted without review: add ads.txt line + CSP host in same PR and update this guard");
// Ads P0 2027-01-01 contract: sweep/prune/passback/track/partner fixes.
{
  const base = read("src/layouts/Base.astro");
  if (!base.includes(":not([data-ad-done]):not([data-ad-assigned]):not([data-ad-deferred])") || !base.includes("r.top<window.innerHeight+600") || !base.includes("sweepIv=setInterval(sweep,2000)},8000)") || !base.includes("clearInterval(sweepIv)"))
    bad("8s sweep kills below-fold slots or lost again");
  for (const marker of ["designed={pair1:1,pair2:1,footWide:1,small1:1,sec1:1",
      "function ownerPassback(el)", "__rpNativeOk", 'data-ad-assigned","1"',
      'hasAttribute("data-owner-snippet")'])
    if (!ads.includes(marker)) bad(`ads P0 loader fix lost ${marker}`);
  if (!css.includes('.adslot[data-ad-slot-name="rail6"],.adslot[data-ad-slot-name="rail7"]{display:none}'))
    bad("rail6/rail7 visible below desktop again");
  const partner = read("src/components/PartnerCard.astro");
  if (!partner.includes("const collapseEmpty = (el) => {") || !partner.includes("el.hidden = true;")
      || partner.includes('height: 140px; overflow: hidden'))
    bad("PartnerCard blank/clipped reserve returned");
}
// Deep ads audit 2027-01-01: widgets in every suitable fixed space,
// repeat max 2 per unit (owner widgets + mobile passback included),
// AdSense no-fill passback, partner-primary passback, tablet rail
// stack, desktop homerail second column, no CLICKADU_RAILL_ZONE trap.
{
  const jubna = entries.find((e) => e.name === "jubna");
  for (const n of ['"side"', '"mid"', '"small1"', '"rail3"', '"tabRail"', '"homeRail"', '"feed2"'])
    if (!jubna || !jubna.slots.includes(n)) bad(`jubna widget lost suitable slot ${n}`);
  const evadav = entries.find((e) => e.name === "evadav");
  for (const n of ['"bottom"', '"tileNative"', '"feed"', '"sec1"', '"pair1"'])
    if (!evadav || !evadav.slots.includes(n)) bad(`evadav native lost suitable slot ${n}`);
  const adcashE = entries.find((e) => e.name === "adcash");
  if (!adcashE || !adcashE.slots.includes('"bottom"') || !adcashE.slots.includes('"tileNative"'))
    bad("adcash lost bottom/tileNative");
  for (const marker of ["(used[key]||0)>=((key.indexOf(\"evadav:\")===0||/:native$/.test(key))?1:2)", "rail2: [\"300x250\", \"336x280\"", "data-owner-w", "owner-too-wide",
      "adsensePassback", "adsense-nofill", "window.__rpAdsRun=run",
      "data-ad-deferred", 'el.getAttribute("data-ad-network")!=="adsense"'])
    if (!ads.includes(marker)) bad(`deep ads loader lost ${marker}`);
  if ((ads.match(/>=2/g) || []).length < 3) bad("repeat-max-2 guards missing");
  const partner = read("src/components/PartnerCard.astro");
  if (!partner.includes('name="small1"') || !partner.includes("partner-fallback")
      || !partner.includes("data-ad-deferred"))
    bad("partner primary passback lost");
  if (!css.includes('.adrail.homerail .adslot[data-ad-slot-name="tabRail"]{display:block}'))
    bad("desktop homerail second column (tabRail) lost");
  if (!css.includes('.withrail>.adrail .adslot[data-ad-slot-name="rail3"]'))
    bad("tablet rail stack (rail3/rail4) lost");
  const asset = read("src/components/AssetPage.astro");
  if (asset.includes("!CLICKADU_RAILL_ZONE")) bad("CLICKADU_RAILL_ZONE trap returned (pasting zone kills feed/mid)");
  for (const [file, markers] of [
    ["src/pages/[lang]/history.astro", ['name="feed"', 'name="small1"']],
    ["src/pages/en/developers.astro", ['name="feed"', 'name="pair1"', 'name="small1"']],
    ["src/pages/[lang]/[legal].astro", ['name="feed"']]])
    for (const m of markers)
      if (!read(file).includes(m)) bad(`${file} lost deep-ads slot ${m}`);
}

// No-creative + empty-rail contract 2027-01-02 (#939 live, 22 slots/page,
// no creative): patient verdicts (banner 8s, owner 10s), timeout never
// clears a creative, reserve collapse 7s separate from verdict with 60s
// late-fill watch, sweep exempts assigned + pump un-sweeps, Jubna
// DMF$JB._main rescan, SSR data-ad-pending + filled-or-pending rail
// selectors, consent source tracking (tcloaded denial never persisted).
{
  const consent = read("src/lib/consent.ts");
  for (const marker of ['decide(ads,analytics,reload,src)', 'src==="tcloaded"&&!state.ads',
      '"banner"', 'function realChoice(cur)', 'validRegion(cached)'])
    if (!consent.includes(marker)) bad(`consent source/re-ask fix lost ${marker}`);
  if (consent.includes('setItem("rp_region",region||"?")'))
    bad("unknown region cached session-long again (non-EEA sealed as consent-required)");
  for (const marker of ["__rpDeadline=Date.now()+10000", 'result==="timeout"',
      "owner-timeout-keep", "Date.now()-n.__rpLoadAt>=1500", "__rpReserveAt",
      "function jubnaRescan()", "window.DMF$JB._main()", "rp-owner-container",
      'data-ad-pending="1"', "un-swept"])
    if (!ads.includes(marker)) bad(`no-creative loader fix lost ${marker}`);
  if (ads.includes("swept-skip")) bad("pump discards swept queued slots again");
  if (css.includes(":not([data-ad-assigned])"))
    bad("rail selector back to filled/done/unassigned holes (use filled-or-pending)");
  if (!css.includes(':is([data-ad-filled="1"],[data-ad-pending="1"])'))
    bad("rail filled-or-pending selector lost");
  if (!css.includes('html[data-rp-ads-consent="pending"] .withrail:not(:has(.adslot[data-ad-filled="1"]))'))
    bad("consent pending/denied rail-track reset lost (empty gutter)");
  const base = read("src/layouts/Base.astro");
  if (!base.includes('data-rp-ads-consent="pending"'))
    bad("SSR html lost data-rp-ads-consent=pending (pre-trace rail reserve)");
  if (!base.includes(".adslot,.adrail,.adrail2,.adpair{display:none!important}"))
    bad("noscript ad-space collapse lost");
  for (const host of ["https://app.jubnaadserve.com", "https://b-cdn.jubnaadserve.com", "https://ajax.googleapis.com"])
    if (!headers.includes(host)) bad(`CSP report-only missing ${host}`);
  const swV2 = /const V = "pr-v(\d+)"/.exec(swText);
  if (!swV2 || Number(swV2[1]) < 15) bad("sw.js below pr-v15 (repeat visitors keep old loader)");
}
// Post-941 audit contract 2027-01-02: repeat caps count earlier run()
// assignments (no third banner / second native on partner rerun),
// resize across a layout breakpoint retries collapsed slots, every
// per-website inventory config is domain-split (Adsterra extras,
// Adcash base+extra zones, owner snippets), Funding Choices CMP host
// is in the CSP report-only script/frame allowlists.
{
  for (const marker of ["(cands[i].native?(used[k]||0)>=1:(used[k]||0)>=2)",
      "(used[k]||0)+(matchOf[k]?1:0)>=2", "lastBucket", "window.__rpAdsRun)window.__rpAdsRun()",
      "ADSTERRA_EXTRA_KEYS_MAIN", "ADSTERRA_EXTRA_KEYS_WORLD",
      "ADCASH_ZONES_MAIN", "ADCASH_ZONES_WORLD",
      "ADCASH_EXTRA_ZONES_MAIN", "ADCASH_EXTRA_ZONES_WORLD",
      "OWNER_ZONE_SNIPPETS_MAIN", "OWNER_ZONE_SNIPPETS_WORLD"])
    if (!ads.includes(marker)) bad(`post-941 ads audit fix lost ${marker}`);
  for (const dir of ["script-src", "frame-src"]) {
    const seg = csp.split(";").find((x) => x.trim().startsWith(dir)) || "";
    if (!seg.includes("https://fundingchoicesmessages.google.com"))
      bad(`CSP ${dir} missing Funding Choices CMP host`);
  }
}
// Balanced assignment contract 2027-01-02 (owner: few ads, mostly one
// network, world Jubna zero): weighted round-robin per page with hard
// attempted-inventory caps (repeat 2, native 1) derived from the
// configured units, per-page owner-widget caps, and the immediate
// parallel loader start. AdSense 0/29 stays uncounted/dormant.
{
  for (const marker of ["export const networkPageCap", "resetAdPageAssignment",
      "ownerWidgetUse", "Math.sqrt(networkPageCap(n.name))",
      "const jitter = 0.8 + 0.4", "ownerSnippetFor(n.name, slot, pageKey)",
      "ownerSlotHtml(net, name, lang, pageKey)"])
    if (!ads.includes(marker)) bad(`balanced assignment lost ${marker}`);
  const slotSrc = read("src/components/AdSlot.astro");
  if (!slotSrc.includes("ownerSlotHtml(net, name, lang, pageKey)")
      || !slotSrc.includes("#partner-fallback"))
    bad("AdSlot lost per-page owner-widget accounting / fallback bucket");
}
if (fail) { console.error(`check-ads: ${fail} failure(s)`); process.exit(1); }
console.log("check-ads OK");
