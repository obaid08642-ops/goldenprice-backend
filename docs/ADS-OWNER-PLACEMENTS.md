# Owner ad placements still needed (post-#941 audit, 2027-01-02)

Empty id in code = slot renders nothing / rotation fills meanwhile. No white boxes.
Every per-website inventory config is domain-split in `web/src/lib/ads.ts`:
paste each domain's codes in its own map (`*_MAIN` = radarprice.org,
`*_WORLD` = world.radarprice.org). Never paste one domain's unit into the
other domain's map.

## Serving today (code-proven denominators)

- Apex radarprice.org: 14 units = Adsterra 6 banners + 1 native (own ids),
  Adcash 3 zones (300x250 / 728x90 / 250x250), Jubna 4/4 widgets
  (native / 728x90 / 300x100 / 300x250), Evadav 0/1.
- World world.radarprice.org: 14 units = Adsterra 6 banners + 1 native
  (own ids), Adcash the SAME 3 apex zones interim (world zones owed below),
  Jubna 3/4 widgets (native / 728x90 / 300x250), Evadav 1/1 native.
- HilltopAds VAST inside the site's own video player only (both domains);
  in-page-push / video-slider floating formats OFF.
- Slot types 29/29 planned (desktop + mobile plans). Repeat cap: each
  banner key/zone/widget at most twice per page, native units once;
  unfilled slots collapse. Max 5 networks per page (3 serving on apex,
  4 on world today).
- AdSense unit ids 0/29. Rejected forever: popup / popunder / push /
  in-page-push / social-bar / smartlink / vignette / interstitial /
  floating / sticky-covering (Monetag, RollerAds, Cointraffic unified,
  Infolinks until WSID + InText/InArticle-only proof).

## AdSense — 0/29 unit ids owed

Create responsive Display units and paste each numeric id into `AD_SLOTS`
(`web/src/lib/ads.ts`), one per slot name:
side, rail, afterData, mid, listing, bottom, side2, rail2, feed, wide,
rail3, rail4, rail5, rail6, rail7, railL, feed2, feed3, sec1, sec2, sec3,
sec4, pair1, pair2, tabRail, homeRail, footWide, small1, tileNative.
Manual units only; Auto ads / vignette / anchor OFF. Confirm both
radarprice.org and world.radarprice.org are approved sites in AdSense,
and confirm the Funding Choices GDPR message is published for both
(EEA/UK/CH consent surface).

## Jubna — world 300x100 widget owed (apex 4/4, world 3/4)

Create the world.radarprice.org 300x100 widget and paste its code into
`OWNER_ZONE_SNIPPETS_WORLD.jubna["300x100"]`.

## Evadav — apex native owed (world 1/1, apex 0/1)

Create the radarprice.org Native widget and paste its code into
`OWNER_ZONE_SNIPPETS_MAIN.evadav.native`. Native fixed-slot only;
no Push / Popunder.

## Adcash — world website + zones owed (same apex zones interim)

Register world.radarprice.org as its own Adcash website and create
Display zones 300x250, 728x90, 250x250; replace the three ids in
`ADCASH_ZONES_WORLD`. Extra zones per domain (`ADCASH_EXTRA_ZONES_MAIN` /
`ADCASH_EXTRA_ZONES_WORLD`): 320x50, 468x60, second 300x250, second
728x90; 160x600 / 160x300 only if the panel offers them. Delete/disable
Autotag on both sites. Confirm adult/sexual categories excluded in
writing on every zone.

## Adsterra — extra distinct placements per domain

In `ADSTERRA_EXTRA_KEYS_MAIN` and separately `ADSTERRA_EXTRA_KEYS_WORLD`:
300x250 x3 more, 320x50 x2 more, 160x300 x1 more, 160x600 x1 more,
468x60 x1 more, native x1 more (each domain's own placements).
Confirm adult/sexual categories blocked in writing for both websites.
No Smartlink / Popunder / Social Bar / Push units.

## Owner-snippet networks — banner/native codes per domain

Paste each zone's FULL banner/native code text into that domain's
`OWNER_ZONE_SNIPPETS_MAIN` / `OWNER_ZONE_SNIPPETS_WORLD` map, plus its
exact ads.txt line and script/frame host in `web/public/_headers` CSP,
same PR. Empty snippet = network off on that domain.
- Clickadu banner only: 300x250 x2, 300x100 x2, 728x90 x1 per domain.
  No pop / in-page-push. (No Clickadu 160x600 exists; railL fills only
  from a Mondiad/Bitmedia 120x600 or 160x600 snippet.)
- Mondiad banner/native only: 300x250, 300x100, 468x60, 250x250, 728x90,
  120x600 (railL), native x1 per domain. No push/dynamic/interstitial/pop.
  Press Verify in the panel for both domains first.
- Bitmedia: 125x125, 180x150, 200x200, 250x100, 300x100, 320x100,
  120x600, 160x600, 300x600, 336x280, 970x90, 300x250 per domain.
  No sticky/playable. Press Verify for both domains first.
- Coinzilla / Media.net / Revcontent: only if approved; banner/native
  sizes already mapped in the snippet config.
- HilltopAds: world VAST zone code if the panel issues a separate one
  (the apex VAST zone serves both domains today); floating formats stay
  OFF unless pops are disabled in writing.

## ads.txt / app-ads.txt — exact seller lines owed

Google line present. Paste ONLY the exact line each panel issues for:
Adsterra, Adcash, Jubna, Evadav, HilltopAds (and any snippet network
above when its first code is pasted). Never invent a line.

## AdMob (app, separate from web slots)

AdMob iOS: banner unit id -> iosBannerUnitId in
`web/src/lib/admob-config.ts`; iOS app id via ADMOB_IOS_APP_ID env
(apply-native-config). Android ids as in docs/ADMOB-ANDROID-OWNER.md.
