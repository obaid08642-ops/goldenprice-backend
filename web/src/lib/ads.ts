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
