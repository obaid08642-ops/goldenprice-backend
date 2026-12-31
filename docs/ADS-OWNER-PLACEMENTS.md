# Owner ad placements still needed (Phase 3)
Empty id in code = slot renders nothing / rotation fills meanwhile. No white boxes.
## AdSense — create 12 responsive display units, paste ids into AD_SLOTS (web/src/lib/ads.ts)
side, rail/sec, pair, wide, footWide, bottom, small1, tabRail, homeRail, tileNative/news, legal, listing/feed.
Manual units only; Auto ads/vignette/anchor OFF.
## Adsterra — extra distinct placements (ADSTERRA_EXTRA_KEYS)
300x250 x3 more, 320x50 x2 more, 160x300 x1 more, 160x600 x1 more, 468x60 x1 more, native x1 more.
Confirm adult/sexual categories blocked in writing.
## Adcash — extra zones (ADCASH_EXTRA_ZONES)
320x50, 468x60, second 300x250, second 728x90; 160x600/160x300 only if panel offers. Delete/disable Autotag.
## Clickadu — banner zones only (CLICKADU_ZONES)
300x250 x2, 300x100 x2, 728x90 x1. No 160x600 exists. No pop/in-page-push.
## Mondiad — banner/native only (MONDIAD_ZONES)
300x250, 300x100, 468x60, 250x250, 728x90, 120x600 (railL), native x1. Confirm banner/native available; no push/dynamic/interstitial/pop.
## Bitmedia — zones (BITMEDIA_ZONES)
125x125, 180x150, 200x200, 250x100, 300x100, 320x100, 120x600, 160x600, 300x600, 336x280, 970x90, 300x250. No sticky/playable.
## Rejected forever
RollerAds (no banner/native), Monetag, pop/popunder/vignette/interstitial/in-page-push/social-bar/smartlink/floating/sticky-covering.
## ads.txt / app-ads.txt
Paste ONLY exact lines each panel issues. Google line present; others pending owner panels.
## Phase 15: how owner codes plug in (config only)
Clickadu/Mondiad/Bitmedia/Coinzilla/Media.net/Revcontent: paste each zone's FULL banner/native code text into OWNER_ZONE_SNIPPETS[network][size] in web/src/lib/ads.ts + its id in the zone map above + exact ads.txt line + script/frame host in web/public/_headers CSP, same PR. Empty snippet = network off. No pop/push/social/smartlink code — refused in code.
AdMob iOS: banner unit id -> iosBannerUnitId in web/src/lib/admob-config.ts; iOS app id via ADMOB_IOS_APP_ID env (apply-native-config). Android ids as in docs/ADMOB-ANDROID-OWNER.md.
Audit + denominators: docs/ADS-PHASE15-FILL.md.
