# Ads fill audit — Phase 15 (main 6ba15a1, 2026-12-31)

Denominators, not percentages alone. Merged ≠ live ≠ filled: fill also
needs each network to actually return a creative for that visitor.

## Verified state before this PR

- Slot types: 29/29 defined (`AD_SLOTS` + plan + mobile plan).
  Templates with `AdSlot`: 21 files, 156 markers (rail3–rail7/footWide
  render via AdSlot recursion, so 0 direct markers is expected).
- Networks registered: 14. Serving fixed slots: 2/14 — Adsterra
  (6 banners + 1 native) + Adcash (3 zones) = 10 distinct units.
  HilltopAds VAST in-player only (floating formats off). AdSense
  client present, unit ids 0/29. Infolinks/Cointraffic/Monetag off
  (banned/unproven formats). Clickadu/Mondiad/Bitmedia verification
  metas live, zones 0. Revcontent/Coinzilla/Media.net registered only.
- Owner-placement config slots: Adsterra extra 0/9, Adcash extra 0/6,
  Clickadu 0/5, Mondiad 0/7, Bitmedia 0/12 — all empty.
- Devices: desktop rail/strip ≥1024px (railL ≥1440px), tablet
  tabRail 768–1023px, mobile ≤509px plan (320x50/300x250 only).
  Android AdMob banner wired, ids empty; iOS AdMob not wired in the
  web layer (Android-only gate) despite the native iOS app-id path.
- ads.txt / app-ads.txt: 1 verified line each (Google DIRECT).
  Other serving networks have no verified seller line on record.
- Pages with no slots: root redirect shell (intentional), 404 +
  data-deletion (intentional, ad-free), history (gap), en/developers
  had 1 slot only (gap). Asset page rendered `sec2` twice adjacent
  (one always pruned — wasted markup).

## Gaps fixed in this PR (no owner ids needed)

1. Extra placements now actually flow: Adcash extra zones in primary
   sizes (incl. new 320x50/468x60/160 sizes fitting the slot),
   Adsterra extra keys in passback + native fallback, both in the
   ≤509px mobile plan (mobile ceiling was stuck at 3 units), and
   `native#2` gives tileNative a distinct native unit from bottom.
2. Clickadu/Mondiad/Bitmedia/Coinzilla/Media.net/Revcontent are
   config-wired: paste the zone's full banner/native code text into
   `OWNER_ZONE_SNIPPETS` (+ id in its zone map, exact ads.txt line,
   CSP host in `web/public/_headers`, same PR) and it enters the
   rotation — fixed reserved slot, consent-gated loader activation
   from an inert `<template>`, near-viewport, deduped per page,
   banned-format snippets refused in code. Empty snippet = off.
   railL fills only from a Mondiad/Bitmedia 120x600/160x600 snippet.
3. AdSense registry now includes `rail` + `bottom` (22/29 slot types;
   rail2–rail7 strip stays performance-network territory), and an
   AdSense pair1 renders inside the side-by-side pair, not above it.
4. Mobile assignment uses the mobile plan in global matching
   (`allOpts` ≤509px), so 160x300/250x250 can no longer be assigned
   into a full-width phone column.
5. Duplicate adjacent `sec2` removed; history page gets mid+bottom;
   en/developers gets bottom. Fixed reserved places only, as always.
6. iOS AdMob wired like Android: `iosBannerUnitId` (empty = ad-free),
   per-platform unit selection, same UMP consent gate, anchored
   adaptive banner only.
7. `check-ads.mjs` tail contracts were unreachable after an early
   `process.exit` — exit moved to the end; new Phase 15 contracts added.

## Still owner-only (ids/codes cannot be invented)

See `docs/ADS-OWNER-PLACEMENTS.md`. Short list: AdSense unit ids,
Adsterra/Adcash extra placements, Clickadu/Mondiad/Bitmedia zone
codes, Coinzilla/Media.net/Revcontent approval + codes, AdMob
Android+iOS app/unit ids, exact ads.txt/app-ads.txt seller lines,
written adult/sexual exclusion per network, Infolinks WSID +
Customize proof (only if re-enabling InText/InArticle).
