# Store listings, ASO, screenshots, privacy labels (Phase 5 slice C)

Single source: [`listings.json`](listings.json) — 10 locales (en, ar authored;
es, fr, de, pt, hi, ur, tr, id keyword-checked, **native review before
submission**). Limits enforced by `tests/p5-store-aso.test.mjs` (Play title
30 / short 80 / full 4000; Apple name 30 / subtitle 30 / keywords 100 /
promo 170). Terms are real search terms (gold price today, per gram/ounce,
karat, جنيه ذهب، كسر (المستعمل), çeyrek altın, sone ka bhav, تولہ…); no
competitor names, no #1/best claims, no price promises. Facts only:
157 assets, 166 currencies, 215 countries, 97 languages.

Categories: Play **Finance** (secondary Tools if offered); Apple primary
**Finance**, secondary Utilities. Age rating: everyone/4+ expected (no
gambling, no user content; ads if AdMob ships → declare contains ads).
Price: free, no in-app purchases (paid API plans are website-only, never
linked for purchase inside the app — store billing rule already in code).

## Screenshot plan (capture on real devices, approved design V3, no mock prices that look like promises; show update timestamps)

Order (first 3 carry conversion):
1. Gold page hero — local price per gram + karat table (caption en "Gold per gram in your currency" / ar «جرام الذهب بعملتك المحلية»)
2. Markets overview — metals/crypto/currencies tiles («كل الأسواق في مكان واحد»)
3. Price alert sheet («تنبيه عند السعر اللي تختاره»)
4. Currency converter («محول 166 عملة»)
5. Local prices — fuel/electricity («الوقود والكهرباء في دولتك»)
6. Calculators — gold/zakat («حاسبة الذهب والزكاة»)
7. Watchlist + chart («قائمة متابعتك ورسومها»)
8. Arabic RTL gold page for en listing; English page for ar listing (proves 97 languages)

Sizes: Play phone 1080×1920 (min 320, max 3840, 16:9–9:16), 7" tablet
1200×1920, 10" tablet 1600×2560, feature graphic 1024×500, icon 512×512.
Apple 6.9" 1320×2868, 6.5" 1284×2778 (or 1242×2688), 5.5" 1242×2208 if
required, iPad 13" 2064×2752. Max 8 Play / 10 Apple per device class.
Captions burned in top third, large type, brand navy/gold, no device frames
required; keep price numerals legible at thumbnail size. Localize captions
en+ar first; other locales reuse en screenshots initially (allowed) then
localize top markets.

## Release notes

Template + history in `app/CHANGELOG.md`; bump with
`cd app && node scripts/bump-version.mjs minor --notes "…" --notes-ar "…"`.
Play release notes ≤500 chars/locale, Apple "What's New" ≤4000.
Next release (1.2.0) draft en: "Faster live prices, new design with bottom
navigation and price-alert sheets, local gold terms for your country, and
reliability fixes." ar: «أسعار أسرع، تصميم جديد بشريط سفلي وتنبيهات أسهل،
مصطلحات ذهب محلية لدولتك، وإصلاحات موثوقية.» Do not mention AdMob/ads in
notes until the build actually contains them.

## Data safety (Play) / Privacy labels (Apple) — mapped from actual code

Shell loads radarprice.org; GA4 and AdSense loaders are **skipped inside
Capacitor** (`web/src/layouts/Base.astro`). No account in app, no GPS, no
contacts/photos/mic, holdings/watchlist/preferences are localStorage-only
(on-device, not collected). What leaves the device:

| Data | Code evidence | Play Data safety | Apple label |
|---|---|---|---|
| Push token + platform + lang + country code | `POST /api/push/register` (server.js push_tokens), only if user enables notifications | Device or other IDs — collected, app functionality, optional, not shared, encrypted in transit, deletion on request | Identifiers: Device ID — App Functionality, not linked to identity, no tracking |
| Price-alert targets (asset, direction, target, currency, lang, cc) tied to push token | `POST /api/push/native-alerts` | App activity / other user-generated content — app functionality, optional | Other Data — App Functionality, not linked |
| IP address (server logs / geo country detection, consent region via /cdn-cgi/trace) | hosting + consent.ts; no precise location permission | Approximate location (IP-derived country) — app functionality | Coarse Location — App Functionality, not linked (declare only if retained beyond logs) |
| Consent choice, watchlist, holdings, prefs | localStorage `rp_consent_v1`, `rp_watch`, mygold LS | Not collected (on-device only) | Not collected |
| Email | only if user contacts support / website API signup outside app | Personal info (email) — only declare if in-app form reachable; contact form exists on site loaded in shell → declare Email, app functionality/support, optional, not shared | Contact Info: Email — App Functionality, not linked |
| Advertising ID | **only if AdMob build ships (Phase 5 slice A)** | Device or other IDs — advertising, shared with ad network; declare "contains ads" | Identifiers: Device ID — Third-Party Advertising + tracking prompt (ATT) if used for tracking |

Never answer blanket "no data collected": push token alone invalidates it.
Data deletion: no account; owner must provide deletion path for push token/
alerts (in-app disable + support email + web deletion page) and declare URL
in Play. Privacy policy URL: https://radarprice.org/en/privacy/ (per-lang
`/<lang>/privacy/`). Target audience: not directed at children; declare
18+/general audience per finance content, no Families program.

## Owner console steps

1. Play Console (existing listing com.radarprice.app): paste listings.json
   fields per locale, upload screenshots/feature graphic, set Finance,
   free, contains-ads answer matching shipped build, data-safety form per
   table above, content-rating questionnaire, target audience, privacy URL,
   data-deletion URL/email.
2. App Store Connect (new iOS app): same bundle id, listings, keywords,
   screenshots 6.9"/iPad, privacy labels per table, age rating, export
   compliance (HTTPS only → standard exemption), review notes: shell loads
   live site for fresh prices, no login needed, alerts optional.
3. Native-review es/fr/de/pt/hi/ur/tr/id listings before submitting them;
   en+ar can ship first.
4. Each release: bump-version script, build/sign owner-side, paste release
   notes, staged rollout Play 10%→50%→100%, watch crash/ANR + reviews.
