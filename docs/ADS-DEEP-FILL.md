# Ads deep-fill audit — 2027-01-01 (main c4ef9a3)

Denominators, not percentages alone. Merged ≠ live ≠ filled: fill also
needs each network to return a creative for that visitor, and owner
widgets repeating twice is loader-allowed but network-verified only
live (a second same-widget instance that no-fills passbacks in 6 s).

## Inventory audited

- Slot types: 29/29 defined. Direct `<AdSlot>` markers: 169 across
  22 files (158 before); pair2/footWide/rail3–rail7 render via
  AdSlot recursion, so 0 direct markers there is expected.
- Page templates: 28 files. With slots directly: 21/28. Delegating
  to AssetPage: 4/28 ([country]/[page], [country]/gold,
  [country]/index, p/[slug]). Intentionally ad-free: 3/28 (root
  redirect shell, 404, data-deletion `noAds`).
- Serving on main: 3 networks — Adsterra 7 units (6 banners +
  native), Adcash 3 zones, Jubna 4 widgets (native, 728x90,
  300x100, 300x250) = 14 distinct units, each repeatable max 2/page
  (native max 1: exact-match container id). World: Adsterra 7 +
  Adcash 3 + Jubna 3 + Evadav native 1 = 14. HilltopAds VAST
  in-player only (floating formats off). AdSense unit ids 0/29
  (owner). Page cap: max 5 networks, weighted rotation per slot.
- Layouts: desktop rail two 160px columns + spanning strip
  (rail3–rail7), ≥1600px third 322px column; tablet 302px rail;
  mobile ≤509px 320x50/300x250 plan only; pair1/pair2 side-by-side
  ≥768px, stacked below; density cap by page height; adjacent-stack
  prune with designed-stack exemptions; unfilled collapse after
  passback exhaustion (force-collapse in view, late fill un-hides).

## Gaps found and fixed in this change

1. **Widgets not in suitable spaces.** Jubna was registered for
   11/29 slots although its 4 widgets fit 27/29 (all but the 160px
   rail/railL); e.g. the 300x100 widget never reached small1, its
   exact-size space. Now 27/29. Evadav/Revcontent native was
   bottom/tileNative only; now also feed/sec1–sec4/pair1/pair2
   (native added to those owner size tables). Adcash squares now
   fill bottom/tileNative (plan + registry; was rotation-blind).
   Clickadu/Coinzilla/Media.net/Mondiad registries widened to every
   slot their sizes fit (config-only; snippets still empty = off).
2. **Repeat max 2 was partial.** Adsterra/Adcash banners repeated
   twice via second matching, but owner widgets (Jubna/Evadav) were
   single-use — pair1+pair2 could not both carry the Jubna 300x250
   side by side — and mobile passback was single-use. Both now
   count to 2. Adsterra native stays 1 (duplicate container id),
   second native slot passbacks to banner, as before.
3. **Owner size mismatch.** Owner reserve was `max(plan, widget)`:
   a 300x250 Jubna in homeRail reserved 600px, a 300x100 in pair
   reserved 250px — labelled blank bands. Reserve is now the exact
   nominal height, and a widget wider than its column (728 in a
   tablet/mobile column, 300 in the 162px rail column) passbacks to
   a size that fits instead of clipping (`data-owner-w` guard).
4. **Rail blanks.** Desktop homerail (home/crypto/currencies/
   p-index) was a 162+162 grid with tabRail hidden ≥1024px: a dead
   second column beside homeRail 160x600. tabRail now shows there
   (160x300, reserve 300) with rail2 stacked under it and homeRail
   spanning both rows — side-by-side + stacked, sized to the space.
   Tablet rail (768–1023px) showed rail2 alone in the 302px column;
   rail3 (300x250) + rail4 now stack under it (rail4 gained a
   300x250 candidate + 250px tablet reserve; 320x50 cannot fit
   302px). rail6 Adsterra candidate is now 300x250 first (was
   320x50 in a 250px reserve). railL renders nothing without a
   distinct-inventory snippet and reserves no track — correct; but
   `!CLICKADU_RAILL_ZONE &&` gated feed/mid in AssetPage, so pasting
   that zone would have deleted feed/mid and gained nothing (the
   bare zone id is not a loader). Trap removed.
5. **Partner blank.** Primary partner space (140px desktop / 210px
   mobile under the chart) collapsed to nothing when no partner is
   configured. It now passbacks to a deferred small1 slot
   (Jubna 300x100 / 320x50 / 300x250) activated through the same
   consent-gated loader after the partner verdict; secondary
   (88px) stays collapse-only. Deferred slots are excluded from
   loader assignment and the 12 s sweep until unhidden; loader
   re-run never reassigns already-assigned slots.
6. **AdSense passback + density (dormant, ids 0/29).** An AdSense
   slot that no-filled collapsed with no passback, and AdSense
   slots bypassed prune/densityCap entirely. They now carry
   Adcash/Adsterra/mobile passback inventory, passback at the 12 s
   in-view verdict, and go through prune + density like every
   network. footWide now renders above bottom for AdSense too
   (was below). No behaviour change until the first unit id lands.
7. **Thin templates.** history 2→4 markers (feed + small1),
   en/developers 2→5 (feed + pair1 + small1 between sections),
   legal gains an in-content feed inside the rail column. Every
   other template already carried 6–10 markers + strip/footWide
   recursion; news tileNative+sec1+bottom end-stack is designed
   (density-capped), left as is.

## Consent (verified, unchanged where correct)

EEA/UK/CH + unknown region: no ad/analytics network script before
a choice; owner snippets ship inert in `<template>`; AdSense
loader, banner loader and Hilltop VAST all run only via
`__rpOnConsent("ads", …)`; consent pending/denied hides reserved
slots and the rail track in CSS; GPC and stored opt-out win.
Partner config fetch is first-party; its click beacon is user-action
only and the GA event rides Consent Mode.

## Still owner-only (ids/codes cannot be invented)

AdSense unit ids 0/29; Adsterra/Adcash extra placements;
Clickadu/Mondiad/Bitmedia/Coinzilla/Media.net/Revcontent zone
codes; exact ads.txt/app-ads.txt seller lines for Adsterra,
Adcash, Jubna, Evadav, HilltopAds (only the Google DIRECT line is
on file); written adult/sexual exclusion per network; AdMob ids.
See `docs/ADS-OWNER-PLACEMENTS.md`. Live fill of the widened Jubna
rotation and same-widget repeat-2 needs a post-deploy device check
on both domains — code passbacks bound the downside to the old
behaviour, but merged ≠ filled.
