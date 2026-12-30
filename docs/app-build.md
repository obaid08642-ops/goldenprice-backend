# Mobile apps — build guide (Radar Price)

The apps are a Capacitor shell over the live website (prices must always be
fresh), scaffolded under `app/`. Everything up to signing and store submission
is prepared in the repo; the steps marked OWNER can only be done by the owner.

## What is in the repo

- `app/package.json`, `app/capacitor.config.ts` — Capacitor 7 project config
  (`@capacitor/*` are `^7.0.0` in `app/package.json`; the web layer's own
  `@capacitor/core`/`@capacitor/push-notifications` in `web/package.json`
  are still `^6.0.0`). appId `com.radarprice.app`, name "Radar Price" — the
  appId can never change: the Android app is already published on Google
  Play under this package (see `related_applications` in
  `web/src/pages/manifest.webmanifest.ts`).
- `app/www/index.html` — offline placeholder bundled as webDir; at runtime the
  shell loads the production origin set in `capacitor.config.ts` (`server.url`).
- PWA: the manifest is NOT a static file — `web/src/pages/manifest.webmanifest.ts`
  serves `/manifest.webmanifest` per host (apex vs world shortcuts differ).
  `web/public/sw.js` precaches the offline shell as `/offline` (source file
  `web/public/offline.html`; the edge 308-redirects `/offline.html`, and a
  redirected response cannot be precached, so never reference the `.html`
  URL in the service worker). Icons in `web/public/` (192/512/maskable).

## Build commands (developer's machine)

```
cd web && npm run build          # the website itself
cd ../app && npm install
npx cap add android              # generates app/android/
npx cap add ios                  # generates app/ios/ (macOS only)
# app icons/splash from the web icons:
#   place a 1024x1024 icon at app/assets/icon.png and a 2732x2732 splash at
#   app/assets/splash.png, then: npx @capacitor/assets generate
npx cap sync
npx cap open android             # Android Studio: Build > Generate Signed Bundle
npx cap open ios                 # Xcode: Product > Archive
```

Versioning: bump `version` in `app/package.json` for every release; Android
`versionCode` (integer, always increasing) and iOS build number are set in the
generated native projects at release time.

## Store listing (draft text)

- **Name:** Radar Price — Gold & Prices
- **Short description (en):** Live gold, silver, crypto and currency prices in
  your local currency, plus fuel, electricity and cost-of-living data.
- **Short description (ar):** أسعار الذهب والفضة والعملات لحظة بلحظة بعملتك
  المحلية، مع أسعار الوقود والكهرباء وتكلفة المعيشة.
- **Full description:** live spot prices for precious metals, energy, crypto,
  indices and currencies for 215 countries in 97 languages; per-gram and
  per-ounce prices, local retail estimates with named sources and dates,
  currency converter, gold and zakat calculators, price alerts.
- **Screenshots to capture (per store, phone portrait):** (1) gold page with
  the price chart, (2) markets overview, (3) currency converter, (4) costs
  page (fuel/electricity), (5) calculators, (6) a second language (Arabic, RTL).
- **Privacy policy:** `https://radarprice.org/en/privacy/` is the store
  privacy URL (the same legal page exists in every language at
  `/<lang>/privacy/`). The app collects no data beyond
  what the website collects; it stores no accounts and no payment data.

## OWNER-only steps (cannot be done from a cloud session)

1. Apple Developer Program account (USD 99/yr) in the owner's name, if not
   already created. The Google Play listing already exists under
   `com.radarprice.app` (see above), so no new Play account/appId is needed
   for Android updates.
2. Signing: Android upload key (Play App Signing) and iOS distribution
   certificate/provisioning profile — created in Android Studio / Xcode with
   the owner's accounts; never commit keys to this repository.
3. Store console data: developer identity, content rating questionnaire, data
   safety form, pricing (free). Answer the data-safety form from what the
   shipped build actually collects — do not copy a blanket "no data
   collected" answer (the shell loads the live website and bundles the
   push-notifications plugin; if push registration is enabled in the
   shipped build, its token handling must be declared).
4. Submission and review responses in App Store Connect / Play Console.

## CI (already in the repo)

`.github/workflows/validate.yml` already runs on every pull request
(i18n, retail, costs, datasets, icons and a page-budget build), alongside
the scheduled `costs.yml`, `pinksheet.yml`, `rebuild.yml` and `retail.yml`
workflows. What CI does not do is sign or submit the native apps: signing
keys/secrets and store submission stay owner-side (above) and are never
committed to this repository.

Store listings/ASO/screenshots/privacy labels: see `docs/store/README.md`
(single source `docs/store/listings.json`, 10 locales, limits test-enforced).
Version bump: `cd app && npm run release:bump -- minor --notes "…" --notes-ar "…"`
(updates package.json, Android versionCode/iOS build in generated projects,
and `app/CHANGELOG.md`).
