# iOS launch — Radar Price (Phase 5)

iOS is not launched yet. Android is live on Google Play under
`com.radarprice.app`; iOS uses the same bundle id (never change it).
The app is a Capacitor shell over https://radarprice.org — see
`docs/app-build.md` for the architecture. This file is the iOS
submission checklist; steps marked OWNER need the owner's accounts
and a Mac with Xcode. Nothing here needs a paid service beyond the
Apple Developer Program.

## Push design (the fixed token path)

The old design could never deliver on iOS: `@capacitor/push-notifications`
returns the **raw APNs device token** on iOS, and the server sends via
FCM HTTP v1, which only accepts **FCM registration tokens**. Now:

1. The shell bundles `@capacitor-firebase/messaging` (`app/package.json`).
   On iOS the web layer (`web/src/scripts/push.ts`) registers through
   that plugin's `getToken()` — a real FCM token — reached via the
   Capacitor bridge. A shell without the plugin registers nothing
   (fail closed) instead of storing an undeliverable APNs token.
2. `AppDelegate.swift` (patched by `npm run apply-native`) calls
   `FirebaseApp.configure()` and forwards the APNs token to Firebase
   Messaging, which exchanges it using the owner's APNs key uploaded
   to the Firebase project.
3. The server records `token_kind` (`fcm`/`apns`, `push-token-kind.js`)
   and senders only hand `fcm` tokens to FCM. Legacy raw-APNs rows are
   kept but never sent to; they age out as devices re-register.
4. Android is unchanged: its Capacitor token already is an FCM token.

## OWNER steps, in order

1. **Apple Developer Program** account (USD 99/yr) in the owner's name;
   note the Team ID (the site's apple-app-site-association already
   carries one — verify it is this account's).
2. **App ID** `com.radarprice.app` in Certificates, Identifiers &
   Profiles with capabilities: Push Notifications, Associated Domains.
3. **APNs auth key** (.p8) in the Apple developer portal — one key,
   download once, store safely. Never commit it.
4. **Firebase project** (same project as Android if one exists):
   add an iOS app `com.radarprice.app`, download
   `GoogleService-Info.plist`, upload the APNs .p8 key + Key ID +
   Team ID under Project settings → Cloud Messaging → Apple app.
5. Server env: `FCM_SERVICE_ACCOUNT_JSON` (Firebase service account)
   on Render — without it every native send fails closed.
6. On a Mac: `cd app && npm install && npx cap add ios &&
   npm run apply-native && npx @capacitor/assets generate &&
   npx cap sync && npx cap open ios`.
   `apply-native` writes entitlements (associated domains +
   aps-environment), Info.plist keys (remote-notification background
   mode, export compliance), AppDelegate Firebase wiring, version
   (`MARKETING_VERSION` from `app/package.json`, build number from
   `IOS_BUILD_NUMBER` env — increase it for every upload), and copies
   `PrivacyInfo.xcprivacy`.
7. In Xcode once: add `GoogleService-Info.plist` and
   `PrivacyInfo.xcprivacy` to the App target; enable Push
   Notifications + Background Modes (Remote notifications)
   capabilities; select the owner's team for signing; **verify
   aps-environment is `production` in the archive build**.
8. Test on a real iPhone (push does not work in the simulator):
   enable notifications in settings → token registers with
   `tokenKind:"fcm"` → admin broadcast + a price alert both arrive →
   tap opens the asset page. Also test Universal Links and the
   offline fallback (airplane mode).
9. **App Store Connect**: create the app (bundle id above), fill
   listing (draft text in `docs/app-build.md`), screenshots
   (6.7" + 6.5" iPhone, 12.9" iPad if tablet is claimed), privacy
   policy URL `https://radarprice.org/en/privacy/`, App Privacy
   questionnaire answered from the shipped build (device ID for push,
   not linked, no tracking — matching `PrivacyInfo.xcprivacy`),
   age rating, free pricing, export compliance (HTTPS only).
10. Archive → upload → TestFlight internal test → submit for review.
    Review risk to pre-empt: guideline 4.2 (minimum functionality) —
    the shell must show native value (push alerts, haptics, offline
    page, deep links); state this in the review notes. No payments
    in-app: paid API plans link out to the website (already the case).

## AdMob iOS (gated, off by default)

No ad SDK is bundled and no ATT prompt appears. To enable later:
create the iOS app + ad units in AdMob, set `ADMOB_IOS_APP_ID`
(`ca-app-pub-…~…`) when running `npm run apply-native` (writes
`GADApplicationIdentifier`, SKAdNetworkItems, ATT usage string),
add the AdMob plugin to the shell, and **revise
`PrivacyInfo.xcprivacy` + App Privacy answers first** (advertising
data, tracking). Fixed reserved slots only — same owner rule as web.

## Versioning

Bump `version` in `app/package.json` per release (marketing version);
pass `IOS_BUILD_NUMBER=<n>` to `apply-native`, increasing per upload.
