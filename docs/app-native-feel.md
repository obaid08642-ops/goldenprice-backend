# App native-feel + full-native conversion assessment (Phase 10)

## What shipped in this slice (code, device proof still owner/store)
Status/navigation bar theming follows theme; tab bar active state +
press feedback + safe-area/AdMob-aware bottom padding; hardware back
closes overlays → history → double-press-exit toast; deep links
https App/Universal Links + `radarprice://` scheme (shortcuts, quick
actions, widgets) with offline replay; push tap routing for every
payload type (url, or type/sym/lang/cc); lifecycle resume soft-refresh
(≥60s) / reload (≥30min); offline banner; native share sheet
(Share plugin → Web Share → clipboard); optional biometric lock
(opt-in flag `rp_biometric_lock=1`, plugin-gated, fail-open without
plugin); update prompt from `/app-version.json` (optional snooze 7d,
required below minVersion); in-app review (≥5 visits, ≥3 days,
once/90d, plugin-gated); Android App Shortcuts + iOS quick actions +
URL scheme + Face ID usage string + bar colours via
`app/scripts/apply-native-config.mjs`; home-screen widgets: Android `RadarPriceWidgetProvider` fully wired
by apply-native (provider/layout/widget-info/manifest receiver,
30-min refresh, price+age, stale >90m labelled); iOS WidgetKit
Swift source + Info.plist written to `ios/App/RadarPriceWidget/` by
apply-native — creating the Widget Extension target in Xcode is a
one-time owner step (File > New > Target > Widget Extension, name
`RadarPriceWidget`, replace generated files with the written ones,
embed in App). Device/store proof pending both platforms (0/2).
Already present before: splash, skeleton, bottom sheets, spring,
haptics, pull-refresh, AdMob fixed banner, push channels/deep links.

Plugins (Capacitor 7 lines, in `app/package.json` + lockfile):
`@capgo/capacitor-navigation-bar` ^7.3.18 (Android nav-bar colour,
`setNavigationBarColor`), `@aparajita/capacitor-biometric-auth`
^9.1.2 (optional app lock; settings toggle on my-gold, native-only,
authenticate-before-enable), `@capacitor-community/in-app-review`
^7.1.0 (single prompt owner: app-feel.ts). Older store builds
without them degrade guarded, never break.

Owner/build steps: `cd app && npm ci && npx cap sync &&
npm run apply-native`, rebuild + store submit; fill
`assetlinks.json` SHA-256 fingerprints (currently empty — App Links
cannot auto-verify until the Play App signing fingerprint is pasted,
docs/app-mobile-ar.md section 1; apply-native warns while empty);
bump `web/public/app-version.json` per release and paste the real
App Store URL into its `iosStoreUrl` after iOS publishes — empty
means no iOS update prompt (the old placeholder id link is gone);
create the iOS Widget Extension target once in Xcode (above).

Notification delivery hardening (2027-01-01): token rotation
migrates alerts/prefs to the new token (`previousToken` on
register); crossings latch (`crossed_at`) so quiet-hours/backoff
deferral + recross cannot lose an alert (7-day latch expiry);
attempt cap is exponential backoff + 24h cooldown with fresh budget,
never alert death; FCM errors classified (only UNREGISTERED /
SENDER_ID_MISMATCH / bad message.token prune; config/quota never
count toward the cap).

## Conversion options (honest ranges, one developer + AI assistance)
Scope reality: 157 assets × 215 countries × 97 languages, ~19.8k
pages. No native app can bundle that; every option below is a native
shell + API-driven screens for core journeys, long tail stays web.

| Option | Effort | Calendar | Token/AI cost* | Pros | Cons |
|---|---|---|---|---|---|
| A. Stay Capacitor enhanced (this slice) | done + 1–2 wk polish/device proof | days–2 wk | low (done) | one codebase, instant content updates, all languages/countries, SEO untouched | WebView ceiling: scroll physics, no true native lists/widgets without native targets |
| B. Capacitor + native core screens (home/gold/alerts native, rest WebView) | 4–8 wk | 1–2 mo | medium | native feel where users live, keeps long tail | two UI stacks, bridge complexity |
| C. React Native / Flutter rewrite | 3–6 mo | 3–6 mo | high (est. 5–15M tokens of agent work + review) | real native UI, widgets, offline | reimplement i18n/RTL/charts/ads/push; store review each fix; content parity risk |
| D. Swift + Kotlin native | 6–12 mo | 6–12 mo | very high (2 codebases) | best platform fit | double cost forever, slowest iteration |

\* Token figures are rough agent-work estimates, not quotes; human
device testing, store consoles and signing are owner time in all options.

Recommendation (neutral): A now, measure retention/crash/ratings;
B only if app metrics prove demand; C/D only with dedicated mobile
budget — the catalogue breadth is the product, and it lives on the web.
