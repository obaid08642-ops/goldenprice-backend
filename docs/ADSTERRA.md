# Adsterra — ACTIVE (owner override 2026-12-11)

Owner registered 2026-12-11 (publisher id in `web/src/lib/ads.ts`) and on
2026-12-11 evening explicitly ordered activation now instead of waiting
for the AdSense reapplication. `ADSTERRA_ENABLED = true`; Adsterra fills
the existing manual slots through `AdSlot.astro` / `adSlotHtml()` and the
rotation registry in `lib/ads.ts`. When AdSense unit ids are pasted into
`AD_SLOTS`, AdSense becomes primary on side/afterData/mid/listing
(weight 100 vs Adsterra 25 rotation/passback share); the rail rotates
among performance networks only and bottom is the native slot.

## ⚠️ Owner pre-checks (do these in the Adsterra dashboard now)
1. **Block adult/sexual categories** for radarprice.org (get it in
   writing from support if the toggle is not self-serve).
   Betting/dating are owner-acceptable; sexual is not.
2. **Monitor creatives daily at first** (different geographies if
   possible). Any pop, sexual or misleading creative: flip
   `ADSTERRA_ENABLED` to `false` in `web/src/lib/ads.ts` (kill switch —
   every slot collapses, no placeholder) and tell the network in writing.
3. **ads.txt**: no Adsterra line has been added. No official Adsterra
   ads.txt line could be verified from Adsterra's public documentation
   (2026-12-11 check), and an invented line is worse than none. Fetch
   the exact line from the dashboard/support and add it verbatim to
   `web/public/ads.txt` (the Google line already there stays).
4. Confirm no Popunder / Social Bar / Smartlink / Push units exist on
   the account for this site — only the banner + native units below.

## Formats live (verified tags, 2026-12-11; world added 2027-01-01)
Iframe **banners only** — 160x300, 160x600, 300x250, 320x50, 468x60,
728x90 — plus one **native banner** (bottom slot). Both domains are
separate approved Adsterra websites with their own units:
radarprice.org (6271819) and world.radarprice.org (6333757, native
layout 2:2 set in the panel). `web/src/lib/ads.ts` selects the unit
map by build set (= domain), so neither domain ships the other's
keys. The world Smartlink unit exists in the panel but is **not**
wired (banned format). No Popunder, Social
Bar, Smartlink or Push tags were supplied, stored or rendered; the
`check-ads.mjs` guard fails the build if a banned format ever appears
as configured behaviour. Google prohibits AdSense on sites that launch
pop-unders, so this ban also protects the AdSense account.

## Slot × size map
| Slot | Desktop | Mobile | Notes |
|---|---|---|---|
| side | 300x250 | 300x250 (320x50 if too narrow) | hero aside |
| rail | 160x600 sticky | 160x300 in-flow | beside compressed tables |
| afterData | 468x60 | 300x250 | inside railmain column |
| mid | 728x90 wide / 468x60 in railmain | 320x50 | loader picks by measured width |
| listing | 468x60 | 300x250 | markets/rates |
| bottom | native | native | below tables/FAQ, full content width |

Density is unchanged from the AdSense budget: gold/silver asset pages
≤4 units, other asset pages ≤5, home 3, listing 4, narrow-table pages
3, crypto/currencies boards 2. Every unit is visibly labelled
(«إعلان» / "Advertisement"), reserves its exact height before filling
(no layout shift), and never renders inside the Capacitor store apps.

## Rotation framework
`AD_NETWORKS` in `lib/ads.ts` registers all nine approved networks
(AdSense, Adsterra, Infolinks, HilltopAds, Clickadu, Adcash,
Revcontent, Coinzilla, Media.net). Only AdSense + Adsterra have codes;
the rest are disabled/unconfigured plug-in points — **no invented ids**.
When owner codes arrive for a network: add its unit map, implement its
markup branch, set `configured: true`, flip `enabled`, set its weight.
Selection is deterministic per (page path, slot, ISO week) at build
time, weighted, at most 3 networks per page, zero client JS for the
decision. Each network's `enabled` flag is its kill switch.

## CSP / tag host
`web/public/_headers` (report-only) allows `https://bauval.org` in
script-src, frame-src and connect-src. Adsterra rotates serving
domains: if tags stop filling, re-verify the current host in the
dashboard and update `ADSTERRA_TAG_HOST` + `_headers` together.
