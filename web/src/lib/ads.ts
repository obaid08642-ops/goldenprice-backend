// Google AdSense wiring (owner account, registered 2026-11-30).
// The client id is public by design: it ships in every page's markup and in
// /ads.txt. Ad-unit slot ids are created by the owner in the AdSense dashboard
// (Ads -> By ad unit -> Display ads); paste each unit's numeric id here and
// that position lights up across the whole site. A position whose id is still
// empty renders nothing at all — no placeholder boxes, ever.
//
// Manual units only: no Auto ads, pop-ups or vignettes are ever injected.
//
// Density budget (AdSense readiness audit, 2026-12-11): the desktop side +
// rail units replace the old in-table / after-bars / after-table placements,
// which could stack several units inside one long table stack. A gold or
// silver asset page now carries at most four units (side, rail, afterData,
// bottom — mid is suppressed there); other asset pages at most five; home
// three (side, mid, bottom); listing pages four (listing, rail, mid,
// bottom); calculators/compare three (rail, mid, bottom); narrow-table
// pages (costs, coins, cities, news, developers, forecast, my-gold) three
// (mid above the data, rail beside it, bottom below it); crypto/currencies
// boards two (mid above the board, bottom below it — no rail, their card
// grids fill the row). No page exceeds five, no new slot names.
export const ADSENSE_CLIENT = "ca-pub-3802691403744261";

export const AD_SLOTS = {
  // Asset/home hero aside, under the sidebar estimate/karat cards.
  // Owner creates a unit named "Side" and pastes its id here.
  side: "",
  // Desktop sticky rail beside the compressed data stack (>=1024px;
  // in-flow below that). Owner creates a unit named "Rail".
  rail: "",
  // Asset pages: between the stats/about data block and the alert form.
  afterData: "",
  // All content pages: mid-page, after the asset tiles / before the bars
  // tables. Suppressed on gold/silver asset pages (density budget above).
  mid: "",
  // Listing-style pages: markets list and currency-rates pages.
  listing: "",
  // Every page type: bottom of the content, after the FAQ.
  bottom: "",
} as const;

export type AdSlotName = keyof typeof AD_SLOTS;

/** Languages Google Publisher Policies allow as a page's primary language
    for AdSense (support.google.com/publisherpolicies/answer/10436912,
    checked 2026-12-11), intersected with this site's 97 language codes:
    49 supported (39 of the 49 main-set languages, 10 world-set languages).
    Placing Google ad code on a page primarily in an unsupported language
    is not permitted, so the loader and every unit are gated on this set.
    Unsupported site languages include fa, sw, az, uz, ne, si, ps, am, my,
    km (main) and ka, hy, as, gn, ha, ht, ig, jv, su, ceb, mad, min, ilo,
    hil, tt, bal, kk, ky, lo, mg, mn, or, qu, rw, sd, so, sq, tg, ti, tk,
    yo, om, ku, ckb, zu, ny, sn, xh (world). */
export const ADSENSE_LANGS = new Set([
  "ar", "bn", "bg", "ca", "zh", "zh-tw", "hr", "cs", "da", "nl", "en", "et",
  "fil", "fi", "fr", "de", "el", "gu", "he", "hi", "hu", "id", "it", "ja",
  "kn", "ko", "lv", "lt", "ms", "ml", "mr", "no", "pl", "pt", "pa", "ro",
  "ru", "sr", "sk", "sl", "es", "sv", "ta", "te", "th", "tr", "uk", "ur",
  "vi",
]);

/** True only when AdSense code may run on a page in this language. */
export const adsSupported = (lang: string | null | undefined): boolean =>
  !!lang && ADSENSE_LANGS.has(lang.toLowerCase());

/** Visible + accessible ad label. Arabic pages get the Arabic word; every
    other language keeps the plain English label (the aria-label has always
    been English). No dictionary keys: this must never wait on 97 locales. */
export const adLabel = (lang?: string | null): string =>
  lang?.toLowerCase() === "ar" ? "إعلان" : "Advertisement";

/** The exact markup AdSlot.astro renders, for string-built tables and rows
    (lib/render.ts, scripts/live.ts) that cannot mount the Astro component.
    Network choice goes through the rotation registry below; returns ""
    when no enabled+configured network may fill the slot — no placeholder,
    ever. Callers must pass the page language; omitting it fails closed
    for AdSense (Adsterra has no language restriction). */
export const adSlotHtml = (
  name: AdSlotName,
  lang?: string | null,
  pageKey = "",
): string => {
  const net = pickNetwork(name, lang, pageKey);
  if (net === "adsense")
    return `<div class="adslot" data-ad-network="adsense" data-ad-slot-name="${name}" role="complementary" aria-label="Advertisement"><span class="adlabel">${adLabel(lang)}</span><ins class="adsbygoogle" style="display:block" data-ad-client="${ADSENSE_CLIENT}" data-ad-slot="${AD_SLOTS[name]}" data-ad-format="auto" data-full-width-responsive="true"></ins><script>(adsbygoogle = window.adsbygoogle || []).push({});</script></div>`;
  if (net === "adsterra") return adsterraSlotHtml(name, lang);
  if (net === "adcash") return adcashSlotHtml(name, lang);
  return "";
};

// ---------------------------------------------------------------------------
// Adsterra (owner account, registered 2026-12-11) — ACTIVE.
//
// Owner override 2026-12-11 (evening): activate now instead of waiting for
// the AdSense reapplication. Adsterra fills the existing manual slots
// through AdSlot.astro / adSlotHtml() and the rotation registry below;
// when AdSense unit ids are pasted into AD_SLOTS above, AdSense becomes
// primary on its slots and Adsterra rotates as passback/comparison.
//
// Formats supplied and verified 2026-12-11: iframe BANNERS only
// (160x300, 160x600, 300x250, 320x50, 468x60, 728x90) + one NATIVE banner.
// No Popunder, Social Bar, Smartlink or Push tags were supplied or stored,
// and none may be added (owner ban; pop-unders also conflict with AdSense).
// OWNER PRE-CHECKS (documented in docs/ADSTERRA.md, repeated in the PR):
// confirm in the Adsterra dashboard that adult/sexual categories are
// blocked for this site, and monitor creatives daily at first. Any pop,
// sexual or misleading creative = flip ADSTERRA_ENABLED to false at once
// (kill switch; every slot collapses, layout returns to pre-ads state).
//
// CSP (web/public/_headers, report-only): the tag host is allowed in
// script-src, frame-src and connect-src. Adsterra rotates serving
// domains — if tags stop filling, re-verify the current host in the
// dashboard and update ADSTERRA_TAG_HOST + _headers together.
// Full notes: docs/ADSTERRA.md
export const ADSTERRA_ENABLED = true;
export const ADSTERRA_PUBLISHER_ID = "6271819";
export const ADSTERRA_TAG_HOST = "https://bauval.org";
/** Adcash library URL (defined here: interpolated into AD_LOADER_JS). */
export const ADCASH_LIB_URL = "https://acscdn.com/script/aclib.js";

export const ADSTERRA_BANNERS = {
  "160x300": { width: 160, height: 300, key: "0272326d1bb0dd62b9e50c8845a31e8e" },
  "160x600": { width: 160, height: 600, key: "9d2e225c4770ad600cdc472df94e1988" },
  "300x250": { width: 300, height: 250, key: "3ea0108a9393b9fe35a61bd5b66116c0" },
  "320x50": { width: 320, height: 50, key: "4f154e968dffaf4201bdd7795900c97b" },
  "468x60": { width: 468, height: 60, key: "31d90345d761a2e03d589ee9e3c82c64" },
  "728x90": { width: 728, height: 90, key: "d93423cdf8655c0b55f26f4d4774b9e5" },
} as const;

export const ADSTERRA_NATIVE = {
  key: "0f2e802ece2d7171089ed5d07d888f70",
  containerId: "container-0f2e802ece2d7171089ed5d07d888f70",
} as const;

export type AdsterraBannerSize = keyof typeof ADSTERRA_BANNERS;

/** Slot plan: candidate sizes per existing slot, best first. The loader
    measures the rendered slot width and picks the largest candidate that
    fits, so one slot name serves the wide home/board context (728x90)
    and the compressed railmain column (468x60) without template changes.
    `reserveD`/`reserveM` are the creative heights reserved in CSS
    (--adh/--adhm) so filling never shifts layout (CLS-safe); the empty
    state is a labelled frame of exactly that height, never a placeholder
    of a different size. Rail picks by viewport instead of width: the
    160x600 skyscraper only in the desktop sticky rail, 160x300 in-flow
    below 1024px. Bottom is the native unit (below tables/FAQ, full
    content width, adapts to any column). */
export const AD_SLOT_PLAN: Record<
  AdSlotName,
  { sizes: AdsterraBannerSize[] | "native"; reserveD: number; reserveM: number }
> = {
  side: { sizes: ["300x250", "160x300", "320x50"], reserveD: 250, reserveM: 250 },
  rail: { sizes: ["160x600", "160x300"], reserveD: 600, reserveM: 300 },
  afterData: { sizes: ["468x60", "300x250", "160x300", "320x50"], reserveD: 60, reserveM: 250 },
  mid: { sizes: ["728x90", "468x60", "320x50", "300x250"], reserveD: 90, reserveM: 50 },
  listing: { sizes: ["468x60", "300x250", "160x300", "320x50"], reserveD: 60, reserveM: 250 },
  bottom: { sizes: "native", reserveD: 260, reserveM: 260 },
};

/** Markup for one Adsterra slot (banner candidates or native). The loader
    script (AD_LOADER_JS) fills it client-side; "" while disabled. */
export const adsterraSlotHtml = (name: AdSlotName, lang?: string | null): string => {
  if (!ADSTERRA_ENABLED) return "";
  const plan = AD_SLOT_PLAN[name];
  // --adw hugs the frame to the desktop banner (+2px border) so no
  // empty frame flanks the creative; native keeps full column width.
  const adw = plan.sizes === "native" ? "" : `--adw:${ADSTERRA_BANNERS[plan.sizes[0]].width + 2}px;`;
  const style = `${adw}--adh:${plan.reserveD}px;--adhm:${plan.reserveM}px`;
  const label = `<span class="adlabel">${adLabel(lang)}</span>`;
  if (plan.sizes === "native")
    return `<div class="adslot" data-ad-network="adsterra" data-ad-slot-name="${name}" data-ad-native="${ADSTERRA_TAG_HOST}/21/${ADSTERRA_NATIVE.key}" style="${style}" role="complementary" aria-label="Advertisement">${label}<div id="${ADSTERRA_NATIVE.containerId}"></div></div><script>${AD_LOADER_JS}</script>`;
  const sizes = plan.sizes
    .map((sz) => `${sz}:${ADSTERRA_BANNERS[sz].key}`)
    .join(",");
  const pick = name === "rail" ? ` data-ad-pick="viewport"` : "";
  return `<div class="adslot" data-ad-network="adsterra" data-ad-slot-name="${name}" data-ad-sizes="${sizes}"${pick} style="${style}" role="complementary" aria-label="Advertisement">${label}</div><script>${AD_LOADER_JS}</script>`;
};

/** One tiny loader for every Adsterra/Adcash slot on the page (guarded, so the
    repeated <script> AdSlot emits per slot runs once). Before injecting it
    sets the frame to the exact picked creative height (fit), so a reserve
    that assumed a different size can never clip the banner; a slot that
    produces no filled creative within 12 seconds collapses via
    data-ad-empty (CSS hides it and the rail column with it) instead of
    leaving a labelled empty frame. It waits until a
    slot nears the viewport, then fills slots strictly one at a time:
    Adsterra banners read the global `atOptions`, so parallel injection
    would cross-wire sizes/keys. Never runs inside the Capacitor app
    shell (web ad tags do not belong in the store apps; CSS also hides
    .adslot there). No pop/push/social formats exist in this loader. */
export const AD_LOADER_JS = `(function(){if(window.__rpAds)return;window.__rpAds=1;var aclibReady=null,used={};function filled(el){var f=el.querySelectorAll("iframe,img");for(var i=0;i<f.length;i++){var n=f[i];if(n.tagName==="IMG"&&n.src)return true;var src=n.getAttribute("src")||"";if(src&&src!=="about:blank"&&n.offsetHeight>0)return true}var c=el.querySelector("[id^=container-]");return !!(c&&(c.querySelector("img,a")||c.textContent.trim().length>20))}function watch(el){function check(){if(filled(el)){el.removeAttribute("data-ad-empty");el.setAttribute("data-ad-filled","1");return true}return false}if(check())return;if("MutationObserver" in window){var mo=new MutationObserver(function(){if(check())mo.disconnect()});mo.observe(el,{childList:true,subtree:true,attributes:true});setTimeout(function(){mo.disconnect()},30000)}setTimeout(function(){if(!check())el.setAttribute("data-ad-empty","1")},12000)}function fit(el,h){el.style.minHeight=(h+37)+"px"}function pickSize(el,attr,idKey){var opts=el.getAttribute(attr).split(",").map(function(p){var a=p.split(":"),d=a[0].split("x");return{w:+d[0],h:+d[1],id:a[1]}});var avail=el.clientWidth-2;var fitting=opts.filter(function(o){return o.w<=avail});if(!fitting.length)fitting=[opts[opts.length-1]];for(var j=0;j<fitting.length;j++)if(!used[idKey+fitting[j].id]){used[idKey+fitting[j].id]=1;return fitting[j]}return fitting[0]}function fillCash(el,done){var pick=pickSize(el,"data-adcash-sizes","c:");fit(el,pick.h);function run(){var s=document.createElement("script");s.type="text/javascript";s.text="aclib.runBanner({zoneId:'"+pick.id+"'});";el.appendChild(s);watch(el);done()}if(window.aclib){run();return}if(!aclibReady){aclibReady=new Promise(function(res){var l=document.createElement("script");l.id="aclib";l.type="text/javascript";l.src="${ADCASH_LIB_URL}";l.onload=l.onerror=function(){res()};document.head.appendChild(l);setTimeout(res,3500)})}aclibReady.then(run)}function fill(el,done){if(el.getAttribute("data-ad-network")==="adcash"){fillCash(el,done);return}var nat=el.getAttribute("data-ad-native");if(nat){var n=document.createElement("script");n.async=true;n.setAttribute("data-cfasync","false");n.src=nat;el.appendChild(n);watch(el);done();return}var pick;if(el.getAttribute("data-ad-pick")==="viewport"){var opts=el.getAttribute("data-ad-sizes").split(",").map(function(p){var a=p.split(":"),d=a[0].split("x");return{w:+d[0],h:+d[1],id:a[1]}});pick=window.innerWidth>=1024?opts[0]:opts[opts.length-1];used["a:"+pick.id]=1}else pick=pickSize(el,"data-ad-sizes","a:");fit(el,pick.h);window.atOptions={key:pick.id,format:"iframe",height:pick.h,width:pick.w,params:{}};var s=document.createElement("script");s.setAttribute("data-cfasync","false");s.src="${ADSTERRA_TAG_HOST}/22/"+pick.id;var called=false;function fin(){if(!called){called=true;done()}}s.onload=function(){setTimeout(fin,400)};s.onerror=fin;setTimeout(fin,5000);el.appendChild(s);watch(el)}function run(){if(window.Capacitor)return;var els=[].slice.call(document.querySelectorAll('.adslot[data-ad-network="adsterra"]:not([data-ad-done]),.adslot[data-ad-network="adcash"]:not([data-ad-done])'));var queues={adsterra:[],adcash:[]},busy={};function pump(net){if(busy[net]||!queues[net].length)return;busy[net]=true;var el=queues[net].shift();el.setAttribute("data-ad-done","1");fill(el,function(){busy[net]=false;pump(net)})}function enqueue(el){var net=el.getAttribute("data-ad-network");queues[net].push(el);pump(net)}if("IntersectionObserver" in window){var io=new IntersectionObserver(function(es){es.forEach(function(e){if(e.isIntersecting){io.unobserve(e.target);enqueue(e.target)}})},{rootMargin:"1200px"});els.forEach(function(el){io.observe(el)})}else els.forEach(enqueue)}if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",run);else run()})();`;

// ---------------------------------------------------------------------------
// Adcash (owner account, Website ID 1678328) — ACTIVE, Display zones only.
//
// Owner created manual Display zones 2026-12-11 (screenshots): 300x250,
// 728x90 and 250x250 (the square instead of a 320x50 mobile strip).
// The bundled Autotag zone the dashboard first offered was refused and
// must stay deleted/disabled: it rotates pop/interstitial/in-page-push/
// video-slider formats, all banned here. Only aclib.runBanner() for the
// three zone ids below may ever run; check-ads.mjs fails the build on
// any auto-tag call. OWNER PRE-CHECKS: confirm adult/sexual categories
// are excluded on every zone (written support reply), delete/disable
// the Autotag zone in the panel, monitor creatives daily at first; any
// pop/sexual/misleading creative = flip ADCASH_ENABLED to false at once.
// CSP (report-only): acscdn.com allowed in script-src/frame-src/
// connect-src. Full notes: docs/AD-NETWORKS.md
export const ADCASH_ENABLED = true;
export const ADCASH_WEBSITE_ID = "1678328";

export const ADCASH_ZONES = {
  "300x250": { width: 300, height: 250, zoneId: "12549694" },
  "728x90": { width: 728, height: 90, zoneId: "12549702" },
  "250x250": { width: 250, height: 250, zoneId: "12549710" },
} as const;

export type AdcashZoneSize = keyof typeof ADCASH_ZONES;

/** Adcash slot plan: candidate sizes per slot, best first; the loader
    measures the slot width and picks the largest that fits (728x90 in
    wide contexts, the 300x250/250x250 squares in the compressed column
    and on mobile). No skyscraper/native zone exists yet, so rail and
    bottom stay Adsterra/native territory. Reserved heights match
    AD_SLOT_PLAN so rotation never shifts layout. */
export const ADCASH_SLOT_PLAN: Partial<
  Record<AdSlotName, { sizes: AdcashZoneSize[]; reserveD: number; reserveM: number }>
> = {
  side: { sizes: ["300x250", "250x250"], reserveD: 250, reserveM: 250 },
  // reserveD covers the first (desktop-picked) creative: the old 60px
  // reserves clipped the 250px square / 90px leaderboard inside the
  // overflow:hidden frame (owner-visible broken ads, 2026-12-12).
  afterData: { sizes: ["300x250", "250x250"], reserveD: 250, reserveM: 250 },
  mid: { sizes: ["728x90", "300x250", "250x250"], reserveD: 90, reserveM: 250 },
  listing: { sizes: ["728x90", "300x250", "250x250"], reserveD: 90, reserveM: 250 },
};

/** Markup for one Adcash slot; the shared loader (AD_LOADER_JS) loads
    aclib once and injects the runBanner call inside this div, exactly
    the structure Adcash documents. "" while disabled/unplanned. */
export const adcashSlotHtml = (name: AdSlotName, lang?: string | null): string => {
  if (!ADCASH_ENABLED) return "";
  const plan = ADCASH_SLOT_PLAN[name];
  if (!plan) return "";
  const style = `--adw:${ADCASH_ZONES[plan.sizes[0]].width + 2}px;--adh:${plan.reserveD}px;--adhm:${plan.reserveM}px`;
  const sizes = plan.sizes
    .map((sz) => `${sz}:${ADCASH_ZONES[sz].zoneId}`)
    .join(",");
  return `<div class="adslot" data-ad-network="adcash" data-ad-slot-name="${name}" data-adcash-sizes="${sizes}" style="${style}" role="complementary" aria-label="Advertisement"><span class="adlabel">${adLabel(lang)}</span></div><script>${AD_LOADER_JS}</script>`;
};

// ---------------------------------------------------------------------------
// Rotation registry — every approved network plugs in by config only.
//
// Owner plan (AD-SLOT-ALLOCATION-PLAN-AR-2026-12-11): registering in many
// networks is not running them all; at most MAX_NETWORKS_PER_PAGE serve a
// page, each slot has one primary with rotation/passback alternatives,
// and every network has an `enabled` kill switch. Networks without codes
// yet are registered here DISABLED and unconfigured — no invented ids;
// when the owner supplies codes, add the unit map beside Adsterra's,
// implement its markup branch in adSlotHtml/AdSlot, flip enabled, done.
//
// Selection is deterministic per pageview-equivalent: pages are static,
// so the choice is hashed from (page path, slot, ISO week) at build time
// and rotates weekly on rebuild — the plan's A/B comparison cadence —
// with zero client JS for the decision itself. Weights are relative
// shares among candidates for a slot. AdSense is primary wherever its
// unit id exists (weight 100 vs Adsterra 25); the rail rotates among
// performance networks only (AdSense excluded there), and bottom is the
// native slot (Revcontent primary when its codes arrive, Adsterra now).
export type AdNetworkName =
  | "adsense" | "adsterra" | "infolinks" | "hilltopads" | "clickadu"
  | "adcash" | "revcontent" | "coinzilla" | "medianet";

export interface AdNetworkConfig {
  name: AdNetworkName;
  /** Kill switch. False = never renders, whatever else is configured. */
  enabled: boolean;
  /** True only when real owner-supplied codes exist in this file. */
  configured: boolean;
  slots: AdSlotName[];
  /** Approved formats/sizes only — pop, pop-under, fullscreen,
      push, social-bar and smartlink are banned for every network. */
  sizes: string[];
  weight: number;
}

export const MAX_NETWORKS_PER_PAGE = 3;

export const AD_NETWORKS: AdNetworkConfig[] = [
  { name: "adsense", enabled: true, configured: true,
    slots: ["side", "afterData", "mid", "listing"], sizes: ["responsive"], weight: 100 },
  { name: "adsterra", enabled: ADSTERRA_ENABLED, configured: true,
    slots: ["side", "rail", "afterData", "mid", "listing", "bottom"],
    sizes: ["160x300", "160x600", "300x250", "320x50", "468x60", "728x90", "native"], weight: 25 },
  // Awaiting owner codes — config-only plug-in points, never invented ids.
  // (Adcash plugged in 2026-12-11 from owner zone screenshots, below.)
  { name: "infolinks", enabled: false, configured: false,
    slots: [], sizes: ["intext"], weight: 0 },
  { name: "hilltopads", enabled: false, configured: false,
    slots: ["rail", "bottom"], sizes: ["300x250", "160x600", "728x90", "320x50"], weight: 0 },
  { name: "clickadu", enabled: false, configured: false,
    slots: ["rail", "mid"], sizes: ["300x250", "468x60", "320x50"], weight: 0 },
  { name: "adcash", enabled: ADCASH_ENABLED, configured: true,
    slots: ["side", "afterData", "mid", "listing"], sizes: ["300x250", "728x90", "250x250"], weight: 25 },
  { name: "revcontent", enabled: false, configured: false,
    slots: ["bottom"], sizes: ["native"], weight: 0 },
  { name: "coinzilla", enabled: false, configured: false,
    slots: ["mid", "bottom"], sizes: ["728x90", "300x250", "320x50", "native"], weight: 0 },
  { name: "medianet", enabled: false, configured: false,
    slots: ["mid", "afterData"], sizes: ["728x90", "300x250", "320x50"], weight: 0 },
];

/** Rail/bottom are performance/native rotation slots: full weight there,
    passback share elsewhere (see registry comment). */
const slotWeight = (net: AdNetworkConfig, slot: AdSlotName): number =>
  net.name === "adsterra" && (slot === "rail" || slot === "bottom")
    ? 100
    : net.weight;

const hashStr = (s: string): number => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
};

/** ISO-week bucket so rotation turns over weekly at rebuild time. */
const weekBucket = (): string => {
  const d = new Date();
  const day = (d.getUTCDay() + 6) % 7;
  d.setUTCDate(d.getUTCDate() - day + 3);
  const yearStart = Date.UTC(d.getUTCFullYear(), 0, 4);
  const week = 1 + Math.round(((d.getTime() - yearStart) / 86400000 - 3) / 7);
  return `${d.getUTCFullYear()}W${week}`;
};

/** Networks allowed on this page at all (cap: MAX_NETWORKS_PER_PAGE),
    chosen deterministically from enabled+configured networks. */
export const pageNetworks = (pageKey: string): AdNetworkName[] =>
  AD_NETWORKS.filter((n) => n.enabled && n.configured)
    .sort((a, b) =>
      hashStr(`${pageKey}|${a.name}|${weekBucket()}`) -
      hashStr(`${pageKey}|${b.name}|${weekBucket()}`))
    .slice(0, MAX_NETWORKS_PER_PAGE)
    .map((n) => n.name);

/** Which network fills one slot on one page, or null (slot collapses).
    AdSense additionally requires a pasted unit id for the slot and an
    AdSense-supported page language; Adsterra/Adcash have no language gate, so
    the 48 unsupported languages still monetize through rotation. */
export const pickNetwork = (
  slot: AdSlotName,
  lang?: string | null,
  pageKey = "",
): AdNetworkName | null => {
  const allowed = new Set(pageNetworks(pageKey));
  const candidates = AD_NETWORKS.filter(
    (n) =>
      n.enabled && n.configured && allowed.has(n.name) &&
      n.slots.includes(slot) && slotWeight(n, slot) > 0 &&
      (n.name !== "adsense" || (!!AD_SLOTS[slot] && adsSupported(lang))),
  );
  if (!candidates.length) return null;
  const total = candidates.reduce((sum, n) => sum + slotWeight(n, slot), 0);
  let roll = hashStr(`${pageKey}|${slot}|${weekBucket()}`) % total;
  for (const n of candidates) {
    roll -= slotWeight(n, slot);
    if (roll < 0) return n.name;
  }
  return candidates[candidates.length - 1].name;
};

// ---------------------------------------------------------------------------
// HilltopAds TRIAL formats (owner approval 2026-12-12) — config only,
// awaiting owner zone codes. Nothing renders today: every code field is
// empty and every kill switch is off. Owner approved a trial of three
// formats he judged small/non-fullscreen, with removal if annoying:
//   1. inPagePush — small notification-style card.
//   2. videoSlider — small corner rectangle, bottom corner only.
//   3. vast — video ad INSIDE our own daily-video player frame only,
//      never outside it, never fullscreen.
// Each format has its OWN kill switch + frequency caps enforced by the
// loader below (per-page + per-day + cooldown, localStorage counters),
// so a trial can be stopped per format without touching the others.
// Pop-under and banner zones that bundle pops stay banned (check-ads).
// When codes arrive: paste each zone's https script URL, set that
// format's enabled=true, add its host to CSP in web/public/_headers,
// deploy, monitor daily; any pop/sexual/annoying creative = flip that
// format (or HILLTOP_TRIAL_ENABLED) to false at once.
export const HILLTOP_TRIAL_ENABLED = false;

export interface HilltopTrialFormat {
  /** Per-format kill switch. */
  enabled: boolean;
  /** Owner-supplied zone script URL (https only). Empty = unconfigured. */
  codeUrl: string;
  maxPerPage: number;
  maxPerDay: number;
  /** Minimum minutes between two shows for one visitor. */
  cooldownMin: number;
  /** Delay after page load before first show (seconds). */
  delaySec: number;
}

export const HILLTOP_TRIAL: Record<
  "inPagePush" | "videoSlider" | "vast",
  HilltopTrialFormat
> = {
  inPagePush: { enabled: false, codeUrl: "", maxPerPage: 1, maxPerDay: 3, cooldownMin: 240, delaySec: 20 },
  videoSlider: { enabled: false, codeUrl: "", maxPerPage: 1, maxPerDay: 3, cooldownMin: 240, delaySec: 15 },
  // VAST: at most once per visitor per day, only when the visitor
  // presses play on our daily video (loader checks the player frame).
  vast: { enabled: false, codeUrl: "", maxPerPage: 1, maxPerDay: 1, cooldownMin: 1440, delaySec: 0 },
};

export type HilltopTrialName = keyof typeof HILLTOP_TRIAL;

/** Trial loader: enforces caps before injecting a zone script.
    VAST additionally requires our video player element on the page and
    injects inside its frame only. Never in the Capacitor app shell. */
export const hilltopTrialHtml = (name: HilltopTrialName): string => {
  const f = HILLTOP_TRIAL[name];
  if (!HILLTOP_TRIAL_ENABLED || !f.enabled || !f.codeUrl.startsWith("https://"))
    return "";
  const cfg = JSON.stringify({ n: name, u: f.codeUrl, p: f.maxPerPage, d: f.maxPerDay, c: f.cooldownMin, s: f.delaySec });
  return `<script>(function(){if(window.Capacitor)return;var c=${cfg};var k="rp-ht-"+c.n;try{var st=JSON.parse(localStorage.getItem(k)||"{}");var today=new Date().toISOString().slice(0,10);if(st.day!==today)st={day:today,count:0,last:0};if(st.count>=c.d)return;if(Date.now()-st.last<c.c*60000)return;window.__rpHt=window.__rpHt||{};if((window.__rpHt[c.n]||0)>=c.p)return;function go(){if(c.n==="vast"){var v=document.querySelector("video");if(!v)return;var host=v.parentElement;if(!host)return;var s=document.createElement("script");s.async=true;s.src=c.u;host.appendChild(s)}else{var s2=document.createElement("script");s2.async=true;s2.src=c.u;document.body.appendChild(s2)}window.__rpHt[c.n]=(window.__rpHt[c.n]||0)+1;st.count++;st.last=Date.now();localStorage.setItem(k,JSON.stringify(st))}if(c.n==="vast"){var v2=document.querySelector("video");if(v2)v2.addEventListener("play",go,{once:true})}else setTimeout(go,c.s*1000)}catch(e){}})();</script>`;
};
