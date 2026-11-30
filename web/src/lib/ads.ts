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
} as const;

export type AdSlotName = keyof typeof AD_SLOTS;
