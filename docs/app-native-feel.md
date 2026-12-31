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
`app/scripts/apply-native-config.mjs`; widget config
`app/native/widgets.json` (native targets = build machine).
Already present before: splash, skeleton, bottom sheets, spring,
haptics, pull-refresh, AdMob fixed banner, push channels/deep links.

Owner/build steps: `cd app && npm install && npx cap sync &&
npm run apply-native`, rebuild + store submit; fill
`assetlinks.json` SHA-256 fingerprints (currently empty — App Links
cannot auto-verify until the signing cert fingerprint is pasted);
bump `web/public/app-version.json` per release; install biometric /
in-app-review plugins if those prompts are wanted (code is gated).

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
