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

/** The exact markup AdSlot.astro renders, for string-built tables and rows
    (lib/render.ts, scripts/live.ts) that cannot mount the Astro component.
    Returns "" while the unit id is unconfigured or the page language is
    not AdSense-supported — no placeholder, ever. Callers must pass the
    page language; omitting it fails closed. */
export const adSlotHtml = (name: AdSlotName, lang?: string | null): string => {
  const slot = AD_SLOTS[name];
  return slot && adsSupported(lang)
    ? `<div class="adslot" role="complementary" aria-label="Advertisement"><ins class="adsbygoogle" style="display:block" data-ad-client="${ADSENSE_CLIENT}" data-ad-slot="${slot}" data-ad-format="auto" data-full-width-responsive="true"></ins><script>(adsbygoogle = window.adsbygoogle || []).push({});</script></div>`
    : "";
};

// ---------------------------------------------------------------------------
// Adsterra (owner account, registered 2026-12-11) — STORED, DISABLED.
//
// Owner decision / AdSense plan: do NOT install or render any Adsterra tag
// before the AdSense reapplication (3-4 weeks of growth + editorial layer).
// ADSTERRA_ENABLED stays false until then; nothing in the templates imports
// or renders these units, so no Adsterra script loads anywhere on the site.
//
// Formats supplied and verified 2026-12-11: iframe BANNERS only
// (160x300, 160x600, 300x250, 320x50, 468x60, 728x90) + one NATIVE banner.
// No Popunder, Social Bar, Smartlink or Push tags were supplied or stored,
// and none may be added (owner ban; pop-unders also conflict with AdSense).
// Before enabling: confirm in the Adsterra dashboard that adult/sexual
// categories are blocked for this site, and re-check creative quality live.
//
// CSP needed WHEN enabling (web/public/_headers, report-only today):
//   script-src  += https://bauval.org   (tag host in the supplied snippets;
//                                         Adsterra rotates serving domains —
//                                         re-verify the current host first)
//   frame-src   += https://bauval.org   (iframe banners)
//   img-src / connect-src already allow https: generally.
// Full notes: docs/ADSTERRA.md
export const ADSTERRA_ENABLED = false;
export const ADSTERRA_PUBLISHER_ID = "6271819";
export const ADSTERRA_TAG_HOST = "https://bauval.org";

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

/** Markup for one Adsterra banner. Returns "" while ADSTERRA_ENABLED is
    false — fail closed, exactly like the AdSense slots above. Wiring this
    into templates is a separate, owner-approved step after AdSense
    reapplication. */
export const adsterraBannerHtml = (size: AdsterraBannerSize): string => {
  if (!ADSTERRA_ENABLED) return "";
  const u = ADSTERRA_BANNERS[size];
  return `<div class="adslot" role="complementary" aria-label="Advertisement"><script>atOptions={'key':'${u.key}','format':'iframe','height':${u.height},'width':${u.width},'params':{}};</script><script data-cfasync="false" src="${ADSTERRA_TAG_HOST}/22/${u.key}"></script></div>`;
};

/** Markup for the Adsterra native banner. "" while disabled (see above). */
export const adsterraNativeHtml = (): string =>
  ADSTERRA_ENABLED
    ? `<div class="adslot" role="complementary" aria-label="Advertisement"><script async fetchpriority="high" data-cfasync="false" src="${ADSTERRA_TAG_HOST}/21/${ADSTERRA_NATIVE.key}"></script><div id="${ADSTERRA_NATIVE.containerId}"></div></div>`
    : "";
