# Google Play listing pack v2 — corrected and char-verified (Phase 12, 2026-12-07)

Package: `com.radarprice.app`. This pack replaces the listing texts in
`~/workspace/gp-app-build/PLAY-LISTING-PACK.md` (v1, 2026-12-03). Every number
below was re-verified against the live platform on 2026-12-07 (see
`PHASE12-REPORT.md` for the evidence per number). Character counts were
measured by script against the current Play Console limits (app name 30,
short description 80, full description 4,000, release notes 500 — Play
Console Help, checked 2026-12-07).

Why v2 exists: the live listing still carries the pre-launch catalogue
numbers. Between the v1 pack (2026-12-03) and today the catalogue was
deduplicated (164 → 157 assets), the country count was corrected
(219 → 215), the language set grew (51 → 97 across the two hosts) and the
currency table grew (161 → 166). Google Play policy requires listing claims
to match the app, so the texts below are the ones to apply.

Standing rule from this phase: re-verify every number in this pack at each
future app release before reusing it. The numbers drift as the catalogue
changes (assets moved by 7 in three days in December 2026).

## Store listing — English (default)

- **App name (29 of 30 chars):** `Radar Price: Live Gold Prices`
- **Short description (74 of 80 chars):**
  `Live gold, silver, metals, energy, crypto & forex prices in 215 countries.`
- **Full description (1,981 of 4,000 chars):**

```
Radar Price tracks live prices for 157 assets in 215 countries and 97 languages — always showing both the global market price and your local price in your own currency.

WHAT YOU CAN TRACK
• Precious metals: gold, silver, platinum, palladium — per gram, per ounce, per kilo and per tola, with gold prices by karat (24K, 22K, 21K, 18K and more)
• Industrial & rare metals: copper, aluminium, nickel, zinc, lead, tin, cobalt, lithium, steel, iron ore, uranium and more
• Energy: crude oil (Brent & WTI), natural gas, gasoline, diesel, heating oil
• Agriculture: wheat, corn, coffee, sugar, cocoa, cotton, livestock and more
• Cryptocurrencies: Bitcoin, Ethereum and 37 more, priced in your currency
• Forex & world currencies: exchange rates for 166 currencies, including every major currency pair
• Stock indices and shares from markets around the world

LOCAL PRICES, NOT JUST GLOBAL ONES
For every country you get local-currency prices, local gold retail estimates with making charges and taxes, used-gold buyback estimates, coin prices, and everyday local costs — fuel, electricity and staple foods — researched from official sources, each with its source and date shown on the page.

TOOLS THAT DO THE MATH FOR YOU
• Gold value calculator (weight × karat)
• Zakat calculator for gold and silver
• Scrap gold calculator
• Profit / ROI calculator and unit converter (gram, ounce, tola, kilo…)
• Tax & duty calculator for bullion and jewellery in 198 countries

STAY AHEAD OF THE MARKET
• Price alerts: set a target and get an email when the market reaches it
• Interactive charts with real open/high/low/close history
• Watchlist: star the assets you care about and see them first

FOR DEVELOPERS
Radar Price offers a free developer API and embeddable price widgets for websites. Inside the app you can apply for the free plan; paid plans are handled on our website.

Radar Price is a price-information service. Prices are indicative, may be delayed, and are not financial advice.
```

## Store listing — Arabic

- **App name (26 of 30 chars):** `رادار الأسعار: أسعار الذهب`
  (fallback: `رادار الأسعار | أسعار الذهب` — 27 chars. The v1 pack's first
  choice, `رادار الأسعار: أسعار الذهب مباشر`, measures 32 chars and exceeds
  the 30-char limit, exactly the rejection the v1 pack anticipated.)
- **Short description (72 of 80 chars):**
  `أسعار مباشرة للذهب والفضة والمعادن والطاقة والعملات الرقمية في 215 دولة.`
- **Full description (1,770 of 4,000 chars):**

```
يتابع «رادار الأسعار» الأسعار المباشرة لـ157 أصلًا في 215 دولة وبـ97 لغة — ويعرض دائمًا السعر العالمي والسعر المحلي بعملة بلدك معًا.

ماذا يمكنك متابعته
• المعادن الثمينة: الذهب والفضة والبلاتين والبلاديوم — بالجرام والأونصة والكيلو والتولة، وأسعار الذهب بكل العيارات (24 و22 و21 و18 وغيرها)
• المعادن الصناعية والنادرة: النحاس والألومنيوم والنيكل والزنك والرصاص والقصدير والكوبالت والليثيوم والصلب وخام الحديد واليورانيوم وغيرها
• الطاقة: النفط الخام (برنت والأمريكي) والغاز الطبيعي والبنزين والديزل وزيت التدفئة
• السلع الزراعية: القمح والذرة والقهوة والسكر والكاكاو والقطن والمواشي وغيرها
• العملات الرقمية: بيتكوين وإيثريوم و37 عملة أخرى بعملة بلدك
• العملات وأسعار الصرف: 166 عملة عالمية تشمل كل أزواج العملات الرئيسية
• مؤشرات الأسهم والأسهم من أسواق العالم

أسعار محلية وليست عالمية فقط
لكل دولة: الأسعار بالعملة المحلية، وتقديرات أسعار الذهب بالتجزئة شاملة المصنعية والضرائب، وتقديرات شراء الذهب المستعمل، وأسعار العملات الذهبية، وتكاليف محلية يومية — الوقود والكهرباء والأغذية الأساسية — موثقة من مصادر رسمية مع ذكر المصدر والتاريخ في الصفحة نفسها.

أدوات تحسب عنك
• حاسبة قيمة الذهب (الوزن × العيار)
• حاسبة زكاة الذهب والفضة
• حاسبة الذهب الكسر (الخردة)
• حاسبة الربح والعائد ومحوّل الوحدات (جرام، أونصة، تولة، كيلو…)
• حاسبة الضرائب والرسوم على السبائك والمجوهرات في 198 دولة

ابقَ في الصورة دائمًا
• تنبيهات الأسعار: حدّد سعرًا مستهدفًا ليصلك بريد إلكتروني عند وصول السوق إليه
• رسوم بيانية تفاعلية ببيانات تاريخية حقيقية (افتتاح/أعلى/أدنى/إغلاق)
• قائمة متابعة: ضع نجمة على ما يهمك لتراه أولًا

للمطورين
يوفر «رادار الأسعار» واجهة برمجة (API) مجانية للمطورين وودجت أسعار قابلًا للتضمين في المواقع. من داخل التطبيق يمكنك طلب الخطة المجانية؛ والخطط المدفوعة تتم عبر موقعنا.

«رادار الأسعار» خدمة معلومات أسعار. الأسعار استرشادية وقد تتأخر، وليست نصيحة مالية.
```

## Release notes for the next release (61 of 500 chars)

```
Live prices for 157 assets in 215 countries and 97 languages.
```

## How to apply (owner, Play Console)

1. Play Console → the app → **Grow users → Store presence → Store listings**
   → the default listing: replace App name, Short description and Full
   description with the English texts above → Save.
2. In the same Store listings page, open the **Arabic** listing (Manage
   translations) and replace the three fields with the Arabic texts above →
   Save. Both listings currently show the old numbers, including "219
   countries" four times across the two languages.
3. No new AAB is needed for a listing-text change. Listing changes go
   through Google's standard review before they appear.
4. Screenshots, icon and feature graphic stay as they are for this change
   (they are within current specs). A screenshot refresh with captures of
   the current site design is recommended as a separate step — the uploaded
   captures date from 2026-12-03, before the mobile header fix merged on
   2026-12-06.
5. Optional, same visit: under **Grow users → Store presence → Store
   listing experiments**, the console offers A/B experiments for the title
   and short description once the corrected texts are live. That is the
   supported way to test title variants; do not keyword-stuff — Play's
   metadata policy treats repetitive or irrelevant keywords as a violation.

## What this pack deliberately does not change

- The FOR DEVELOPERS paragraph keeps its v1 substance. It states that a
  free developer API exists and paid plans are sold on the website — both
  true today. Phase 11 recorded that the paid API runs over restricted
  upstream data sources and produced a replacement roadmap (R-0…R-6) for
  the owner's decision. No new API marketing claim is added here; if the
  owner later changes the API offering under that roadmap, re-check this
  paragraph at that time.
- No claim about push notifications. In the current build, alerts arrive
  by email only (there is no Firebase configuration in the AAB and the
  Android WebView does not support the Web Push API), so the texts say
  "email" explicitly.
- No preview video. Play accepts a YouTube video URL on the listing; none
  exists yet. Adding one is an owner asset decision, not a listing fix.
- No other listing languages. The listing ships in English + Arabic; the
  app itself serves the site's 97 languages. Expanding listing
  localizations is staged behind the programme's human translation review
  (machine-translated store copy is a claims risk in every language it
  touches) — priority order when it runs: the site's top non-EN/AR
  markets by traffic.
