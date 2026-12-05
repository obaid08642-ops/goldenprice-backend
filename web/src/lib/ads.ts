// Google AdSense wiring (owner account, registered 2026-11-30).
// The client id is public by design: it ships in every page's markup and in
// /ads.txt. Ad-unit slot ids are created by the owner in the AdSense dashboard
// (Ads -> By ad unit -> Display ads); paste each unit's numeric id here and
// that position lights up across the whole site. A position whose id is still
// empty renders nothing at all — no placeholder boxes, ever.
export const ADSENSE_CLIENT = "ca-pub-3802691403744261";

export const AD_SLOTS = {
  // Asset pages: between the stats/about data block and the alert form.
  afterData: "",
  // All content pages: mid-page, after the asset tiles / before the bars tables.
  mid: "",
  // Gold & silver pages: after the bars / used-bars tables.
  afterBars: "",
  // Listing-style pages: markets list and currency-rates pages.
  listing: "",
  // Every page type: bottom of the content, after the FAQ.
  bottom: "",
  // Long tables (weights, shop, price history): one full-width ad row inside
  // the table, after the 8th-9th data row. Owner creates a unit named
  // "In Table" and pastes its id here.
  inTable: "",
  // The same long tables: a slot directly under the table. Owner creates a
  // unit named "After Table" and pastes its id here.
  afterTable: "",
} as const;

export type AdSlotName = keyof typeof AD_SLOTS;

/** The exact markup AdSlot.astro renders, for string-built tables and rows
    (lib/render.ts, scripts/live.ts) that cannot mount the Astro component.
    Returns "" while the unit id is unconfigured — no placeholder, ever. */
export const adSlotHtml = (name: AdSlotName): string => {
  const slot = AD_SLOTS[name];
  return slot
    ? `<div class="adslot" role="complementary" aria-label="Advertisement"><ins class="adsbygoogle" style="display:block" data-ad-client="${ADSENSE_CLIENT}" data-ad-slot="${slot}" data-ad-format="auto" data-full-width-responsive="true"></ins><script>(adsbygoogle = window.adsbygoogle || []).push({});</script></div>`
    : "";
};
