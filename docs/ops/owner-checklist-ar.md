# قائمة المالك النهائية — خطوة بخطوة بالعربية

> هذا هو المرجع الواحد لكل ما لا يستطيع Muse تنفيذه بنفسه: حساباتك،
> أسرارك، كونسولاتك، دفعك، متاجرك. الكود جاهز ومدموج؛ كل بند هنا
> «تفعيل» لا «برمجة». القيم السرية لا تُكتب في الشات ولا في Git أبدًا —
> تُزرع بيدك في المكان المذكور فقط. الترتيب مقصود: لا تقفز لبند لاحق
> قبل سابقه إلا حيث قيل «مستقل».
>
> حقائق البنية: الموقع على Cloudflare Pages (مشروعان)، الباك إند ولوحة
> الإدارة على Render (`https://api.radarprice.org/admin.html`)، قاعدة
> البيانات Neon، بوابة المشتركين Cloudflare Worker غير منشورة بعد،
> اللقطة Render→R2 مطفأة حتى تُضبط. Render يبقى مجانيًا دائمًا وهو
> الجامع؛ Cloudflare يوزّع فقط.

## ملخص الوقت

| المرحلة | الوقت التقديري | الأثر |
|---|---|---|
| 1. تأكيد النشر التلقائي | 15 دقيقة | الدمج يصل حيًا فعلًا |
| 2. بريد موثق Resend + DNS | 20 دقيقة + انتظار تحقق | مفاتيح API وتنبيهات تصل |
| 3. R2 + لقطة + Pages env + كاش | 45 دقيقة | خروج Render يتوقف عن النمو |
| 4. بوابة Worker + KV + WAF | 60 دقيقة | مشتركو API على Cloudflare |
| 5. إعلانات الويب + Funding Choices | 2–4 ساعات | ملء المساحات الثابتة |
| 6. AdMob + Play | ساعة + مراجعة متجر | إعلان التطبيق |
| 7. PayPal اشتراكات | ساعة + اختبار Sandbox | تجديد تلقائي |
| 8. GSC + Bing | 30 دقيقة | فهرسة مُقاسة |
| 9. GitHub workflows يدويًا | 20 دقيقة | CI يختبر فعلًا |
| 10. Apple + Firebase + TestFlight | نصف يوم + مراجعة Apple | تطبيق iOS |
| 11. حماية ونسخ احتياطي وبصمة | ساعة | تشغيل آمن |

---

## 1. تأكيد النشر التلقائي (15 دقيقة) — أولًا دائمًا

1. افتح Render ← خدمة `goldenprice-backend` ← Settings ← Build &
   Deploy: تأكد **Auto-Deploy = Yes** والفرع `main`. ثم افتح تبويب
   Events وقارن آخر Commit منشور مع آخر Commit على GitHub `main`.
2. افتح GitHub ← المستودع `obaid08642-ops/goldenprice-backend` ←
   Settings ← Secrets and variables ← Actions: تأكد وجود
   `CF_DEPLOY_HOOK` و`CF_WORLD_DEPLOY_HOOK`. إن غاب أحدهما: Cloudflare
   ← Workers & Pages ← المشروع (`goldenprice-backend` للأصل،
   `radarprice-world` للعالمي) ← Settings ← Builds & deployments ←
   Deploy hooks ← أنشئ Hook وانسخ رابطه إلى سر GitHub بالاسم نفسه.
3. في مشروعي Pages تأكد: Production branch = `main`، وAutomatic
   deployments = **OFF** (مقصود لحماية حصة البناء؛ النشر عبر
   Workflow كل ساعة في ساعات السوق، يصل خلال ~ساعتين ونصف كحد أقصى،
   أو فورًا من GitHub ← Actions ← rebuild ← Run workflow).
4. اضبط على Render ← Environment: `API_PUBLIC_URL=https://api.radarprice.org`
   ثم Save (يعيد النشر تلقائيًا إن كان Auto-Deploy يعمل).

**لو تخطيتها:** تدمج PRs ولا يصل شيء حيًا، أو يصل الموقع دون الباك إند
(أو العكس) فتظن أن الكود مكسور وهو لم يُنشر أصلًا. روابط العملاء
والتنبيهات قد تحمل نطاق `onrender.com` بدل نطاقك.

## 2. بريد موثق: Resend + DNS (20 دقيقة + انتظار)

1. Resend ← Domains ← Add Domain: `mail.radarprice.org` (نطاق فرعي
   حتى لا تلمس DNS الموقع).
2. يعرض Resend ثلاثة سجلات؛ أضفها في Cloudflare ← DNS ← Records
   حرفيًا كما تظهر: DKIM ‏(TXT باسم `resend._domainkey`)، SPF ‏(TXT
   على النطاق الفرعي)، MX للارتداد.
3. أضف DMARC: ‏TXT باسم `_dmarc` وقيمته
   `v=DMARC1; p=none; rua=mailto:dmarc@radarprice.org; adkim=s; aspf=s`
   وبعد أسبوعين من تقارير سليمة ارفع `p=none` إلى `p=quarantine`
   ثم `p=reject`.
4. انتظر حالة **Verified** في Resend، ثم على Render ← Environment:
   `RESEND_API_KEY` (من Resend ← API Keys)،
   `MAIL_FROM=Radar Price <alerts@mail.radarprice.org>`،
   `ALERT_EMAIL=` بريدك الذي تصلك عليه إشعارات المفاتيح والتنبيهات.
   لا تضبط `MAIL_ALLOW_SANDBOX` في الإنتاج أبدًا.
5. اختبر: أنشئ تنبيه سعر ببريد غير بريدك؛ يجب أن تصل رسالة تأكيد
   (Double opt-in) وأن يعمل رابطها. واطلب مفتاح API مجانيًا من صفحة
   المطورين؛ يجب أن يصلك إشعار مالك وأن يصل العميل كود التحقق.

**لو تخطيتها:** لا بريد عملاء إطلاقًا بقرار مقصود في الكود (المرسِل
الرملِي كان يبتلع الرسائل صامتًا فأُلغي): مفاتيح API المجانية تعود
للموافقة اليدوية، تنبيهات البريد والتجديد والمطالبة لا تصل، وأكواد
حذف/تصدير البيانات لا تصل.

## 3. Cloudflare: R2 واللقطة وكاش Pages (45 دقيقة)

### 3أ. إنشاء R2 وتشغيل الدفع
1. Cloudflare ← R2 ← Create bucket: الاسم `radarprice-snapshot`
   (مخصص؛ لا تعيد استخدام أي Bucket آخر).
2. داخل الـBucket ← Settings ← Object lifecycle rules ← Add rule:
   Prefix = `snapshot/`، Expire after = **1 day**. (بدونها تتراكم
   ~2.9GB شهريًا؛ معها ~100MB.)
3. R2 ← Manage R2 API Tokens ← Create API token: صلاحية Object Read
   & Write ومقصور على هذا الـBucket فقط. انسخ Access Key ID وSecret
   (يظهران مرة واحدة).
4. Render ← Environment: `SNAPSHOT_R2_BUCKET=radarprice-snapshot`،
   `R2_ACCESS_KEY_ID`، `R2_SECRET_ACCESS_KEY`،
   `SNAPSHOT_R2_ACCOUNT_ID` (معرّف حساب Cloudflare من الشريط الجانبي)،
   واختياريًا `SNAPSHOT_SIGNING_SECRET` (سلسلة عشوائية طويلة من عندك).
5. أعد نشر Render وتحقق: السجلات فيها
   `[snapshot-push] R2 snapshot push enabled (15s adaptive)`؛ الـBucket
   فيه `snapshot/latest.json` و`snapshot/<seq>.json` يتجدد كل ~15
   ثانية؛ لوحة الإدارة/الصحة `snapshotPush.enabled=true` و`alert70=false`.
   راقب خروج Render أول أسبوع (السقف المجاني 5GB/شهر؛ الدفع كل 15
   ثانية ≈2.98GB/شهر ويتباطأ آليًا 30/60 عند الخطر، تنبيه عند 70%).

### 3ب. تقديم اللقطة للزوار والتطبيق
1. اربط الـBucket بنطاق عام (R2 ← Bucket ← Settings ← Custom domain،
   مثل `snapshot.radarprice.org`) أو Worker تقديم، بشرط: ETag قوي
   يتغير مع المحتوى، `Cache-Control: public, max-age=0, s-maxage=10,
   stale-while-revalidate=30`، وCORS:
   `Access-Control-Allow-Origin: *` و`Access-Control-Expose-Headers: ETag`.
2. في مشروعي Pages ← Settings ← Environment variables (Production):
   `PUBLIC_SNAPSHOT_URL=https://<نطاق-اللقطة>/snapshot/latest.json`
   و`SNAPSHOT_URL=` القيمة نفسها. أعد نشر المشروعين.
3. أضف نطاق اللقطة إلى `connect-src` في `web/public/_headers` عبر PR
   (اطلب من Muse) قبل تشديد CSP.
4. تحقق: طلبات Polling في المتصفح تذهب لنطاق اللقطة وترجع 304 بين
   الدفعات، وختم السعر يبقى حديثًا بالدقائق، وحركة
   `/api/overview` على Render تهبط للاحتياطي فقط. راقب الخروج 3 أيام.
   التراجع: احذف المتغيرين وأعد النشر.

### 3ج. قواعد الكاش وDNS
1. Cloudflare ← Caching ← Cache Rules: قاعدة HTML للمسارات `/*/` و
   `/*.html` مؤهلة للكاش مع احترام هيدرات الأصل (حقن السعر الطازج
   يضبط `s-maxage=60`). تحقق بطلبين متتاليين لصفحة ذهب: الثاني
   `cf-cache-status: HIT` وفيه `x-edge-fresh: 1`.
2. راقب طلبات Workers/Functions 3 أيام مقابل سقف 100 ألف/يوم المشترك؛
   عند الخطر اضبط في Pages: `EDGE_FRESH=off` (يرجع HTML المبني +
   Polling كما اليوم).
3. DNS: `api.radarprice.org` بروكسي (سحابة برتقالية) إلى نطاق Render
   المخصص، وقاعدة إعادة توجيه `www` إلى الأصل
   (`docs/ops/mirror-redirect-rules.md`).

**لو تخطيتها:** كل زائر ومشترك يضرب Render؛ خروج 5GB المجاني ينكسر
عند ~50–110 مشترك نشط أو نمو زوار، وتجاوزه بلا وسيلة دفع يعلّق
خدماتك المجانية لبقية الشهر. وسعر الزاحف/الذكاء الاصطناعي يبقى قديمًا
حتى ~3 ساعات.

## 4. بوابة المشتركين Worker + KV + WAF (60 دقيقة، بعد 3)

1. من جهازك داخل مجلد `gateway/`: ‏`npx wrangler kv namespace create KEYS`
   والصق الـid والـpreview_id في `gateway/wrangler.toml` مكان
   `REPLACE_WITH_KV_NAMESPACE_ID`، وفك تعليق `[[r2_buckets]]` باسم
   `radarprice-snapshot`.
2. اختر قيمة سرية طويلة: ازرعها على Render باسم `GATEWAY_SECRET`
   ونفسها في Worker: ‏`npx wrangler secret put GATEWAY_SECRET`.
3. انشر ظلًا بلا Route: ‏`npx wrangler deploy` ثم اختبر بمفتاح حقيقي
   على نطاق workers.dev: نظرة عامة تخصم 25 كريديت، `/v1/usage`
   صحيحة، 401/403/429 سليمة، CORS من المتصفح يعمل.
4. فعّل Route: ‏`api.radarprice.org/v1/*` على الـWorker، وأضف قاعدة
   WAF Rate limiting واحدة على المسار نفسه (الظهر العالمي لسقف
   100 ألف طلب/يوم؛ ميزانية التشغيل 80 ألفًا، منها ~60 ألفًا
   للمشتركين بعد حجز الموقع/التطبيق).
5. راقب أول أيام: طلبات Worker، مزامنة المفاتيح (دليل ثابت = صفر
   كتابات KV مقابل حد 1,000/يوم)، وخروج Render. التراجع: احذف الـRoute.

**لو تخطيتها:** مشتركو API يبقون على Render مباشرة بخروجه المجاني
المحدود، وسقف المفاتيح المجانية النشطة الآمن (171 أسوأ حالة) يبقى
هو الحماية الوحيدة.

## 5. إعلانات الويب وFunding Choices (2–4 ساعات، مستقل)

القاعدة غير القابلة للتفاوض: أماكن ثابتة محجوزة فقط، بانر/Native
فقط، لا Pop ولا Vignette ولا Interstitial ولا Push ولا تغطية محتوى.
معرّف فارغ في الكود = لا شيء يُعرض ولا صندوق أبيض.

1. **AdSense** ← Ads ← By ad unit ← Display ads: أنشئ 12 وحدة
   Responsive (side، rail/sec، pair، wide، footWide، bottom، small1،
   tabRail، homeRail، tileNative/news، legal، listing/feed) والصق
   معرّفاتها في `AD_SLOTS` داخل `web/src/lib/ads.ts` عبر PR. أبقِ
   Auto ads وVignette وAnchor **OFF**.
2. **Funding Choices**: ‏AdSense ← Privacy & messaging ← GDPR:
   أنشئ/انشر رسالة الموافقة لنطاقيك وتحقق من نطاق أوروبي أن الرسالة
   تظهر وأن تحديثات الموافقة تُطلق. (الكود يحجب كل الشبكات والتحليلات
   في أوروبا/بريطانيا/سويسرا حتى الموافقة، مع بانر احتياطي؛ لكن
   AdSense أوروبيًا قد يشترط CMP معتمدًا.)
3. **Adsterra**: أنشئ Placements إضافية مميزة: 300x250 ×3، 320x50 ×2،
   160x300، 160x600، 468x60، Native — والصق مفاتيحها في
   `ADSTERRA_EXTRA_KEYS`.
4. **Adcash**: Zones ‏320x50، 468x60، 300x250 ثانٍ، 728x90 ثانٍ
   (و160ات إن عرضها اللوح) في `ADCASH_EXTRA_ZONES`؛ احذف/عطّل Autotag.
5. **Clickadu**: بانر فقط 300x250 ×2، 300x100 ×2، 728x90 في
   `CLICKADU_ZONES` (لا يوجد 160x600 عندهم).
6. **Mondiad**: بانر/Native ‏300x250، 300x100، 468x60، 250x250،
   728x90، 120x600، Native في `MONDIAD_ZONES`؛ تأكد توفر البانر.
7. **Bitmedia**: ‏125x125، 180x150، 200x200، 250x100، 300x100،
   320x100، 120x600، 160x600، 300x600، 336x280، 970x90، 300x250
   في `BITMEDIA_ZONES`.
8. من كل شبكة: **تأكيد كتابي** باستبعاد فئات البالغين/الجنسية على كل
   الـZones (لقطة شاشة + بريد)، وسطر `ads.txt`/`app-ads.txt` الدقيق
   كما تصدره اللوحة — الصقه حرفيًا، لا تخترع سطرًا ولا تكرر سطر Google
   الموجود. RollerAds وMonetag مرفوضتان نهائيًا (لا بانر/Native آمن).
9. بعد اللصق والدمج والنشر: تحقق بعينك على موبايل وتابلت وسطح مكتب
   أن الإعلانات في أماكنها الثابتة جنبًا إلى جنب حيث يتسع، ولا شيء
   فوق المحتوى، ولا قفز تخطيط.

**لو تخطيتها:** المساحات جاهزة لكن الملء مربوط بالمخزون الحالي
(شبكتان/10 وحدات)؛ AdSense صفر من 29 معرّفًا. وبلا Funding Choices
منشور قد لا يخدم AdSense زوار أوروبا أصلًا.

## 6. AdMob وGoogle Play (ساعة + مراجعة، مستقل)

1. admob.google.com ← Apps ← Add app ← Android ← اربط تطبيق Play
   المنشور `com.radarprice.app` وانسخ **App ID**.
2. Ad units ← Add ad unit ← **Banner** فقط (اسم مثل
   `android-anchored-banner`) وانسخ **Ad unit ID**. لا تنشئ
   Interstitial/App-open/Rewarded — محظورة بقرارك.
3. Privacy & messaging: انشر رسالة GDPR/UMP للتطبيق.
4. Blocking controls: استبعد فئات البالغين/الجنسية (لقطة للسجل).
5. تحقق سطر DIRECT في app-ads.txt؛ إن اختلف معرّف pub- عن الموجود
   في `web/public/app-ads.txt` استبدل السطر (لا تكرره).
6. الصق الاثنين معًا عبر PR: App ID في `app/admob.config.json`
   ‏(`androidAppId`)، ومعرّف البانر في `web/src/lib/admob-config.ts`
   ‏(`androidBannerUnitId`). أبقِ `isTesting=false`.
7. بناء: `cd app && npm install && npx cap sync && npm run apply-native`
   ثم مسار Internal testing أولًا: البانر يحجز شريطه ولا يغطي،
   لا-ملء ينكمش لصفر، نموذج UMP قبل أي إعلان أوروبيًا، الرفض = لا إعلانات.
8. Play Console ← App content: إعلان الإعلانات = **يحتوي إعلانات**؛
   Data safety: صرّح Advertising ID للإعلانات. حدّث القوائم من
   `docs/store/listings.json` واللقطات حسب `docs/store/README.md`،
   واطرح تدريجيًا 10% ← 50% ← 100%.

**لو تخطيتها:** التطبيق بلا إعلانات إطلاقًا (SDK لا يُهيأ بمعرّفات
فارغة) — آمن لكن صفر دخل تطبيق.

## 7. PayPal: اشتراكات وتجديد تلقائي (ساعة + Sandbox)

1. PayPal ← Subscriptions: أنشئ خطة فوترة لكل خطة×فترة تريد عرضها
   (Starter/Pro/Business/Local × شهري/سنوي؛ السنوي = 10× الشهري:
   ‏$70/$190/$490/$490).
2. ازرع معرّفات الخطط على Render بالأسماء: `PAYPAL_PLAN_STARTER_MONTHLY`،
   `PAYPAL_PLAN_STARTER_ANNUAL`، `PAYPAL_PLAN_PRO_MONTHLY`،
   `PAYPAL_PLAN_PRO_ANNUAL`، `PAYPAL_PLAN_BUSINESS_MONTHLY`،
   `PAYPAL_PLAN_BUSINESS_ANNUAL`، `PAYPAL_PLAN_LOCAL_MONTHLY`،
   `PAYPAL_PLAN_LOCAL_ANNUAL`. أي تركيبة ناقصة تعرض شراءً لمرة واحدة
   بصدق بدل كسر الدفع.
3. Webhook في PayPal يشترك في: `PAYMENT.CAPTURE.COMPLETED`،
   `PAYMENT.SALE.COMPLETED`، `BILLING.SUBSCRIPTION.PAYMENT.FAILED`،
   `BILLING.SUBSCRIPTION.SUSPENDED`، `BILLING.SUBSCRIPTION.CANCELLED`،
   `BILLING.SUBSCRIPTION.EXPIRED`، والاسترداد/النزاع القائمة.
4. اختبر Sandbox من الطرف للطرف قبل الإعلان: اشتراك ← بيع يجدد
   30/365 يومًا مرة واحدة حتى مع إعادة الإرسال ← فشل دفع يبدأ بريد
   مطالبة ← إلغاء يوقف التجديد ويبقي الوقت المدفوع. واثبت أيضًا
   شراءً لمرة واحدة (Capture) في Sandbox — لم يُثبت بعد بأوراقك.

**لو تخطيتها:** الدفع لمرة واحدة يعمل، لكن لا تجديد تلقائي؛ تذكيرات
7/3/1 أيام وإنقاذ الإلغاء يعملان، والمشتركون يتسربون عند الانتهاء.

## 8. Search Console وBing (30 دقيقة، مستقل)

1. Google Search Console: خاصيتان منفصلتان للأصل و`world`؛ في كل
   واحدة Sitemaps ← أرسل خريطة نطاقها (الأصل 19,810 رابطًا، العالم
   7,673). لا تصلح فئات «إعادة توجيه / Canonical بديل / noindex» —
   متوقعة ومقصودة وموثقة في `docs/seo/phase8-indexing-audit.md`.
2. بعد نشر إصلاح 404 (حروف كبيرة/شرطة مزدوجة): تحقق من الفئة في
   GSC ولا تعيد توجيه روابط ميتة للرئيسية. اطلب فهرسة صفحات المال
   العليا فقط، وراجع أعداد الفئات شهريًا.
3. Bing Webmaster Tools: استورد من GSC (IndexNow حي أصلًا).
4. أعد تشغيل PageSpeed بحصتك/مفتاحك (حصتنا المشتركة رجعت 429).

**لو تخطيتها:** الفهرسة تحدث بلا قياس ولا إرسال خرائط؛ لا تعرف إن
كانت صفحاتك تُكتشف أصلًا ولا أين تتسرب.

## 9. GitHub: ملفات Workflow يدويًا (20 دقيقة)

تطبيق GitHub يرفض كتابة `.github/workflows/*` من قناتنا (403)، فهذه
لا تصل إلا بيدك من واجهة GitHub:

1. طبّق `phase1-workflows.patch` (عند Muse في
   `~/workspace/projects/radar-price-audit/` — اطلبه ملفًا): يضيف
   `validate.yml` (اختبارات على PR)، `costs.yml`، `pinksheet.yml`،
   `retail.yml` بإجراءات مثبتة بـSHA.
2. طبّق `docs/ops/action-pinning.patch` داخل المستودع (تثبيت
   checkout/setup-node على SHA كاملة؛ `git apply --check` متحقق).
3. تحقق أن أول PR لاحق يشغّل الاختبارات فعلًا في تبويب Actions.

**لو تخطيتها:** CI لا يشغّل أي اختبار على PRs (حاليًا صفر) وبناء
الموقع الكامل (~19.8 ألف ملف) لا يُتحقق منه إلا عند النشر.

## 10. Apple وFirebase وiOS (نصف يوم + مراجعة Apple)

1. Apple Developer Program ‏($99/سنة) باسمك؛ سجّل Team ID وتحقق أنه
   صاحب ملف apple-app-site-association الحالي.
2. Certificates, Identifiers & Profiles ← App ID:
   ‏`com.radarprice.app` بقدرتي Push Notifications وAssociated Domains.
3. أنشئ مفتاح APNs ‏(.p8) — يُنزّل مرة واحدة، احفظه بأمان، لا يُرفع Git.
4. Firebase ← مشروعك (نفس مشروع أندرويد إن وجد) ← Add app iOS
   ‏`com.radarprice.app` ← نزّل `GoogleService-Info.plist` ← Project
   settings ← Cloud Messaging ← Apple app: ارفع مفتاح .p8 + Key ID + Team ID.
5. Render ← Environment: ‏`FCM_SERVICE_ACCOUNT_JSON` (حساب خدمة
   Firebase) — بدونه كل إرسال Native يفشل مغلقًا.
6. على Mac: ‏`cd app && npm install && npx cap add ios &&
   npm run apply-native && npx @capacitor/assets generate &&
   npx cap sync && npx cap open ios`. الأصول الثلاثة (أيقونة/بداية)
   تتولد بـ`app/scripts/generate-assets.py` إن غابت.
7. في Xcode مرة واحدة: أضف `GoogleService-Info.plist` و
   `PrivacyInfo.xcprivacy` لهدف App، فعّل Push + Background Modes
   ‏(Remote notifications)، اختر فريقك للتوقيع، وتأكد
   `aps-environment=production` في بناء الأرشيف. زد `IOS_BUILD_NUMBER`
   مع كل رفع.
8. اختبر على iPhone حقيقي (المحاكي لا يستقبل Push): تفعيل إشعارات ←
   تسجيل Token بنوع fcm ← بث إداري وتنبيه سعر يصلان ← النقر يفتح
   صفحة الأصل. واختبر Universal Links ووضع الطيران.
9. App Store Connect: أنشئ التطبيق بنفس Bundle ID، املأ القائمة من
   `docs/store/listings.json`، لقطات 6.7"/6.5" ‏(وiPad إن ادعيت
   التابلت)، سياسة خصوصية `https://radarprice.org/en/privacy/`،
   استبيان App Privacy من البناء المشحون فعليًا، تصنيف عمري، مجاني،
   امتثال تصدير HTTPS فقط. في ملاحظات المراجعة اذكر قيمة Native
   (تنبيهات Push، Haptics، Offline، Deep links) ضد رفض 4.2.
10. Archive ← Upload ← TestFlight داخلي ← Submit for review.
    AdMob iOS لاحقًا فقط: وحدات iOS + `ADMOB_IOS_APP_ID` عند
    apply-native + مراجعة PrivacyInfo/App Privacy أولًا.

**لو تخطيتها:** لا تطبيق iOS وإشعارات iOS مؤجلة بأمان (لا تضيع،
لا تُرسل لتوكنات خام). أندرويد المنشور لا يتأثر.

## 11. حماية وتشغيل: بصمة ونسخ ومراقبة (ساعة)

1. ادخل لوحة الإدارة `https://api.radarprice.org/admin.html`
   بـ`ADMIN_TOKEN`، سجّل Passkey، اختبر دخول البصمة، **ثم فقط**
   اضبط على Render: ‏`ADMIN_MFA_REQUIRED=1`. (قبل التسجيل يغلق عليك
   التعديلات؛ الاسترداد = إلغاء المتغير وإعادة نشر.) اختياريًا
   `ADMIN_SESSION_TTL_DAYS` بين 1 و30 (الافتراضي 7؛ أول دخول بعد
   النشر يعيد تسجيلك مرة لأن الكوكي القديم لا يتحقق).
2. Render ← Environment: ‏`LOG_FORMAT=json`،
   `OPS_ALERT_WEBHOOK_URL`، `ERROR_WEBHOOK_URL` (نقطة Webhook عندك
   تستقبل تنبيهات الحداثة/الأخطاء)؛ أضف فحص
   `scripts/uptime-check.mjs` إلى الروبوت الذي ينبض كل 5 دقائق.
3. نسخ احتياطي: أنشئ R2 Bucket خاصًا للنسخ، جدوِل
   `scripts/backup.mjs` يوميًا مع رفع خارج المضيف (قرص Render
   زائل)، وتأكد نافذة Neon PITR، ونفّذ تدريب استعادة شهريًا بـ
   `scripts/restore-drill.mjs` (يرفض هدفًا يساوي الإنتاج).
4. GA4: علّم `key_signup` و`purchase` كأحداث مفتاحية.
5. قرارات لك وحدك: كيان/ولاية قانونية ومدد احتفاظ مع محامٍ، ترخيص
   حقوق تجارية لمصادر البيانات قبل رفع أسعار API، ووضع ولايات
   أمريكية بعد GPC.

**لو تخطيتها:** إدارة بتوكن وحده، لا تنبيه عند سقوط الحداثة، ونسخة
احتياطية لم تُستعد يومًا = لا نسخة عند الكارثة.

---

## ما يستطيع Muse فعله بعد كل بند

التحقق قراءةً فقط من الروابط الحية، لصق المعرّفات التي تعطيه إياها
في الكود عبر PR تدمجه أنت، ومراقبة الأرقام (خروج Render <70% من
5GB، طلبات Worker <80 ألف/يوم، عمر اللقطة صادق، عدّادات اللوحة).
ما لا يستطيع: دخول كونسولاتك، زرع أسرار، دفع، توقيع متاجر، أو دمج
PR — الدمج لك وحدك دائمًا.
