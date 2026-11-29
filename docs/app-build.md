# Mobile apps — build guide (Price Radar)

The apps are a Capacitor shell over the live website (prices must always be
fresh), scaffolded under `app/`. Everything up to signing and store submission
is prepared in the repo; the steps marked OWNER can only be done by the owner.

## What is in the repo

- `app/package.json`, `app/capacitor.config.ts` — Capacitor 6 project config
  (appId `com.priceradar.app`, name "Price Radar"; change before first
  submission — the appId can never change afterwards).
- `app/www/index.html` — offline placeholder bundled as webDir; at runtime the
  shell loads the production origin set in `capacitor.config.ts` (`server.url`).
- PWA: `web/public/manifest.webmanifest`, `web/public/sw.js` (offline fallback
  page `web/public/offline.html`), icons in `web/public/` (192/512/maskable).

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

- **Name:** Price Radar — Gold & Prices
- **Short description (en):** Live gold, silver, crypto and currency prices in
  your local currency, plus fuel, electricity and cost-of-living data.
- **Short description (ar):** أسعار الذهب والفضة والعملات لحظة بلحظة بعملتك
  المحلية، مع أسعار الوقود والكهرباء وتكلفة المعيشة.
- **Full description:** live spot prices for precious metals, energy, crypto,
  indices and currencies for 200+ countries in 40+ languages; per-gram and
  per-ounce prices, local retail estimates with named sources and dates,
  currency converter, gold and zakat calculators, price alerts.
- **Screenshots to capture (per store, phone portrait):** (1) gold page with
  the price chart, (2) markets overview, (3) currency converter, (4) costs
  page (fuel/electricity), (5) calculators, (6) a second language (Arabic, RTL).
- **Privacy policy:** the page already published at `/en/privacy/` (and every
  other language) is the store privacy URL. The app collects no data beyond
  what the website collects; it stores no accounts and no payment data.

## OWNER-only steps (cannot be done from a cloud session)

1. Apple Developer Program account (USD 99/yr) and Google Play Console account
   (USD 25 once) in the owner's name.
2. Signing: Android upload key (Play App Signing) and iOS distribution
   certificate/provisioning profile — created in Android Studio / Xcode with
   the owner's accounts; never commit keys to this repository.
3. Store console data: developer identity, content rating questionnaire, data
   safety form (answer: no data collected by the app shell), pricing (free).
4. Submission and review responses in App Store Connect / Play Console.

## CI proposal (for the owner to add)

A workflow that runs `cd web && npm run check && npm run build` on pull
requests into `muse/staging` would gate data and SEO regressions. Workflow
files are intentionally not added here — the owner adds them under
`.github/workflows/` together with any signing secrets.
