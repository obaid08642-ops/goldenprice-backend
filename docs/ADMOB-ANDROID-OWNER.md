# AdMob Android — owner console steps (Phase 5 slice A)

Code is ready and **off by default**: empty ids = SDK never initialised,
no consent form, no reserved space. Ads serve only after every step
below. Owner rule enforced in code: anchored adaptive banner in a fixed
reserved bottom strip only — no interstitial, no app-open, no rewarded,
nothing covering content. Web networks stay off in-app.

## 1. AdMob console (admob.google.com)
1. Apps → Add app → Android → link the published Play app
   `com.radarprice.app` (Radar Price). Copy the **App ID**
   (`ca-app-pub-XXXXXXXXXXXXXXXX~NNNNNNNNNN`).
2. Ad units → Add ad unit → **Banner** → name e.g. `android-anchored-banner`.
   Copy the **Ad unit ID** (`ca-app-pub-XXXXXXXXXXXXXXXX/NNNNNNNNNN`).
   Do NOT create interstitial/app-open/rewarded units (owner ban).
3. Privacy & messaging → create/publish the **GDPR (UMP) message** for
   this app (EEA/UK/CH); the code requests consent info first and only
   requests ads when status is OBTAINED or NOT_REQUIRED.
4. Blocking controls → exclude adult/sexual and other unwanted
   categories in writing (screenshot for the record).
5. Apps → app-ads.txt: verify the exact DIRECT line; if its pub- id
   differs from `web/public/app-ads.txt`, replace that line (never
   duplicate, never invent).

## 2. Paste the two ids (both, together)
- App ID → `app/admob.config.json` → `androidAppId`
  (apply-native-config inserts APPLICATION_ID meta-data + AD_ID
  permission into AndroidManifest).
- Banner unit ID → `web/src/lib/admob-config.ts` → `androidBannerUnitId`.
- `isTesting` stays `false` in production; use Google test ads only in
  a dev build (`isTesting: true` temporarily, never shipped).

## 3. Build & release
1. `cd app && npm install && npx cap sync && npm run apply-native`
   (plugin `@capacitor-community/admob ^7.2.0` is in app/package.json).
2. Internal testing track first: verify banner reserves its strip
   (content not covered, footer reachable), no-fill collapses to 0,
   EEA test (VPN/debug geography) shows UMP form before any ad,
   reject = no ads.
3. Play Console: App content → **Ads declaration = contains ads**;
   Data safety → declare Advertising ID collection/sharing for ads;
   target audience unchanged.
4. Roll out; watch AdMob fill/viewability 2 weeks before any change.

## Native format — honest limit
`androidNativeUnitId` in admob-config.ts is reserved but **not
rendered**: the community plugin has no native-advanced format and
native views cannot flow inside the remote WebView layout. In-feed
native needs a dedicated native surface or Google's WebView API for
Ads — separate owner decision/slice. Tablet gets the same anchored
adaptive banner (auto width/height), no side rail in this slice.

## Rollback
Empty either id and redeploy/rebuild: banner stops, reserve collapses.
