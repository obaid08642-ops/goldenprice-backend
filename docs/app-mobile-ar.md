# تطبيق Radar Price — الروابط العميقة والإشعارات والبناء (خطوات المالك بالعربية)

الكود جاهز في الريبو. اللي باقي قيم لا يملكها إلا المالك (بصمة توقيع أندرويد،
Apple Team ID، مفاتيح Firebase/FCM) — لا تُخترع ولا تُكتب في الشات أبدًا.
كل خطوة تحت مكتوبة بمكانها الدقيق. بعد كل خطوة لازم نشر الموقع
(apex + world) أو بناء نسخة تطبيق جديدة حسب ما هو مكتوب، وإلا لن تعمل.

## ١) Android App Links — بصمة SHA-256 (خطوة مالك)

الملف المنشور: `web/public/.well-known/assetlinks.json` وفيه حاليًا
`"sha256_cert_fingerprints": []` فارغة عمدًا (لا بصمة مخترعة)، فالتحقق متوقف
حتى تملأها.

1. افتح Google Play Console واختر تطبيق Radar Price (`com.radarprice.app`).
2. من القائمة: **Setup ← App signing** (بالعربية: الإعداد ← توقيع التطبيق).
3. انسخ قيمة **SHA-256 certificate fingerprint** من قسم
   **App signing key certificate** (شهادة مفتاح توقيع التطبيق) — هذه هي
   البصمة التي يتحقق منها أندرويد لنسخ Play.
4. (اختياري، للتجربة خارج Play) انسخ أيضًا بصمة **Upload key certificate**.
5. الصق القيم في `web/public/.well-known/assetlinks.json` داخل
   `sha256_cert_fingerprints` كنصوص بين علامتي تنصيص، مثال الشكل فقط:
   `"sha256_cert_fingerprints": ["AA:BB:…:FF"]` — بصمتك الحقيقية مكان المثال.
6. ادمج وانشر الموقع على النطاقين، ثم تحقق أن الرابطين يفتحان الملف:
   `https://radarprice.org/.well-known/assetlinks.json` و
   `https://world.radarprice.org/.well-known/assetlinks.json`
7. ابنِ نسخة التطبيق الجديدة (قسم ٤) وارفعها؛ على جهاز مثبت عليه النسخة:
   `adb shell pm get-app-links com.radarprice.app` يجب أن يظهر `verified`
   للنطاقين. قبل ذلك تفتح الروابط في المتصفح أو تظهر قائمة اختيار — طبيعي.

## ٢) iOS Universal Links — Apple Team ID (خطوة مالك)

الملف المنشور: `web/public/.well-known/apple-app-site-association` وفيه
`REPLACE_WITH_APPLE_TEAM_ID.com.radarprice.app` كموضع استبدال واحد واضح.

1. يحتاج حساب Apple Developer Program (99 دولار/سنة) باسم المالك إن لم يوجد.
2. افتح developer.apple.com ← **Account ← Membership** وانسخ **Team ID**
   (10 أحرف/أرقام).
3. استبدل `REPLACE_WITH_APPLE_TEAM_ID` في الملف أعلاه بالـ Team ID الحقيقي،
   فيصبح الشكل `XXXXXXXXXX.com.radarprice.app`.
4. ادمج وانشر الموقع على النطاقين وتحقق من فتح
   `https://radarprice.org/.well-known/apple-app-site-association`.
5. في Xcode (قسم ٤): قدرة **Associated Domains** مفعّلة وملف
   `App.entitlements` مربوط — سكربت `npm run apply-native` يكتبه ويربطه،
   لكن تأكد بصريًا في Signing & Capabilities أن النطاقين ظاهران:
   `applinks:radarprice.org` و `applinks:world.radarprice.org`.
6. ملحوظة: لا يوجد تطبيق iOS منشور بعد؛ Universal Links تعمل فقط بعد أول
   نسخة iOS تصل للمستخدمين، وApple قد تتأخر في تحديث نسختها من الملف.

## ٣) Push Notifications — مفاتيح FCM/APNs (خطوات مالك دقيقة)

الكود: التطبيق يسجّل التوكن في `POST /api/push/register`، والسيرفر يرسل عبر
`fcm-push.js` (FCM HTTP v1) من نقطة الإدارة `POST /api/admin/push/send`.
بدون المفاتيح الإرسال متوقف تمامًا (fail-closed) ولا ينهار شيء.

1. افتح console.firebase.google.com وأنشئ مشروعًا (أو اختر مشروعك).
2. **Add app ← Android**: اسم الحزمة بالضبط `com.radarprice.app`، ونزّل
   `google-services.json` وضعه في `app/android/app/google-services.json`
   (بعد توليد مجلد android في قسم ٤). لا ترفعه في الشات.
3. **Add app ← iOS**: Bundle ID بالضبط `com.radarprice.app`، ونزّل
   `GoogleService-Info.plist` وأضفه في Xcode إلى هدف App
   (`app/ios/App/App/`).
4. APNs (لإشعارات آيفون): في developer.apple.com ← Certificates, Identifiers
   & Profiles ← **Keys** أنشئ مفتاحًا بخدمة **Apple Push Notifications
   service (APNs)** ونزّل ملف `.p8` مرة واحدة واحفظه عندك. ثم في Firebase
   ← Project settings ← **Cloud Messaging** ← قسم Apple app configuration
   ارفع الـ `.p8` مع **Key ID** و **Team ID**.
5. مفتاح إرسال السيرفر: Firebase ← Project settings ← **Service accounts**
   ← **Generate new private key** — ينزّل ملف JSON. هذا سرّ: لا يُرفع في
   الريبو ولا الشات.
6. في Render (خدمة الباك إند) ← Environment: أضف متغيرًا اسمه بالضبط
   `FCM_SERVICE_ACCOUNT_JSON` وقيمته محتوى ملف JSON كاملًا (أو Base64 منه
   إن شوّهت المنصة الأسطر)، ثم أعد النشر. بدون هذا المتغير يرد الإرسال
   `fcm-not-configured`.
7. تجربة إرسال (بعد نسخة تطبيق فيها الإذن والتوكن مسجل):
   `POST https://api.radarprice.org/api/admin/push/send` بهيدر
   `x-admin-token: <توكن الإدارة عندك>` وجسم
   `{"title":"…","body":"…","url":"https://radarprice.org/ar/eg/gold/"}`
   — الضغط على الإشعار يفتح صفحة الأصل داخل التطبيق. فلاتر اختيارية:
   `platform` (`android`/`ios`) و `lang` و `cc`.
8. أندرويد 13+: إذن الإشعارات يطلبه التطبيق؛ إن رفضه المستخدم لن تصل
   إشعارات حتى يفعّله من إعدادات الجهاز.

## ٤) بناء النسخة (AAB / iOS) — على جهاز المالك

لا يوجد JDK/Android SDK/Xcode في بيئة Muse، فالبناء والتوقيع عند المالك:

```
cd app && npm install
npx cap add android     # مرة واحدة — يولّد app/android
npx cap add ios         # مرة واحدة — macOS فقط
npm run apply-native    # intent filters + POST_NOTIFICATIONS + FCM Gradle + entitlements
npx cap sync
npx cap open android    # Android Studio: Build ← Generate Signed App Bundle
npx cap open ios        # Xcode: Product ← Archive
```

- قبل البناء: ضع `google-services.json` (قسم ٣-٢)، وارفع `versionCode`
  أندرويد ورقم بناء iOS عن آخر نسخة منشورة (Play حاليًا v1.0.1)، وحدّث
  وصف متجر Play من الأرقام القديمة (219 دولة/51 لغة) إلى الحالية
  (215 دولة/97 لغة/157 أصلًا/166 عملة).
- في Xcode فعّل يدويًا: **Push Notifications** و **Background Modes ←
  Remote notifications**، وتأكد من Associated Domains (قسم ٢-٥).
- أيقونة/شاشة بداية: `app/assets/icon.png` ‏(1024×1024) و
  `app/assets/splash.png` ‏(2732×2732) ثم `npx @capacitor/assets generate`.

## ٥) ما يعمل من الكود الآن (بعد الدمج والنشر وبناء نسخة جديدة)

- زر رجوع أندرويد: يرجع لصفحة سابقة، ويخرج فقط من جذر التصفح
  (`web/src/scripts/app-shell.ts`، يُحمّل داخل التطبيق فقط).
- رابط Radar Price يُضغط خارج التطبيق: يفتح داخل التطبيق على نفس الصفحة
  (App Links/Universal Links + `appUrlOpen` + رابط الإطلاق البارد)،
  بشرط إكمال قسمي ١ و٢ وبناء نسخة فيها intent filters/entitlements.
- ضغط إشعار Push: يفتح صفحة الأصل (مدمج سابقًا في #864).
- إرسال Push من الإدارة لكل التوكنات المسجلة مع حذف التوكنات الميتة،
  بشرط مفاتيح قسم ٣.
- تنبيهات الأسعار الشخصية داخل التطبيق: التوكنات الحالية غير مربوطة
  بتنبيه سعر لكل مستخدم (تنبيهات الويب مربوطة باشتراك المتصفح)؛ الإرسال
  الحالي إعلاني/عام من الإدارة. ربط تنبيه شخصي بالتوكن خطوة لاحقة منفصلة.

## ٦) شاشة إعدادات الإشعارات وإحساس التطبيق (2026-12-25)

- الشاشة في صفحة «ذهبي» قسم **تنبيهات السعر** (`/{lang}/my-gold/#notifications`)
  في كل اللغات، وتعمل في التطبيق والموقع: حالة إذن النظام، تشغيل/إيقاف عام،
  الأنواع (تنبيهات أسعار الأصول المفضلة / الموجز اليومي / الأخبار والموجز)،
  الأصول المفضلة (قائمة المتابعة نفسها، تُحذف من الشاشة)، وساعات الهدوء
  (من/إلى بتوقيت الجهاز، تعبر منتصف الليل).
- **لا إزعاج تلقائي:** التطبيق لم يعد يطلب إذن الإشعارات عند فتح الصفحة ولا
  يسجّل الجهاز من نفسه. الطلب يحدث فقط عندما يشغّل المستخدم المفتاح العام
  في الشاشة. التوكنات القديمة المسجلة بلا اختيار لا تستقبل أخبارًا ولا
  موجزًا ولا بثًا إداريًا حتى يختار صاحبها من الشاشة.
- الإرسال يحترم الاختيار في كل الطرق: بث الإدارة (`type` افتراضيًا `news`)،
  تنبيهات الأسعار على الويب، والموجز اليومي (يستخدم الأصول المفضلة أولًا).
  في ساعات الهدوء يتأجل الإرسال ولا يضيع: تنبيه السعر ينتظر حتى تنتهي
  الساعات، والموجز يصل في اليوم نفسه بعدها. الإيقاف العام يوقف الكل ويلغي
  تسجيل الجهاز في التطبيق.
- تنبيهات البريد الإلكتروني منفصلة (أنشأها المستخدم ببريده) ولا تتأثر
  بمفتاح إشعارات الجهاز.
- **ثبات الحجم كتطبيق:** داخل التطبيق فقط يُقفل التكبير (pinch/double-tap)
  ويُمنع انجراف الصفحة والوميض الأبيض والسحب الزائد، وحقول الإدخال 16px
  حتى لا يقرّب آيفون الشاشة عند الكتابة. الموقع العام لم يتغير ويحتفظ
  بالتكبير كاملًا لإمكانية الوصول.
- **هيكل تحميل (skeleton):** إذا تأخر أول رسم حي أكثر من 1.2 ثانية يظهر
  هيكل وامض بشكل الصفحة بدل شعار متجمد، وعند لمس رابط داخل التطبيق يظهر
  الهيكل فورًا ليغطي وميض WebView الأبيض حتى تصل الصفحة التالية.

## ٧) بناء AAB وIPA سحابيًا — ما يمكن هنا وخطوات الحساب الدقيقة

الحقيقة أولًا: بيئة Muse لينكس بلا JDK/Android SDK وبلا macOS/Xcode، فلا
يمكن بناء أو توقيع AAB/IPA داخلها، ولا توجد مهارة (skill) بناء سحابي جاهزة
في الكتالوج. الحل العملي بلا شراء Mac: خدمة بناء سحابية. أُضيف قالب
`codemagic.yaml` في جذر الريبو (أندرويد على Linux، آيفون على Mac mini،
توقيع ونشر مُداران). هو قالب لم يُشغَّل بعد؛ أول بناء يشغّله المالك هو
التحقق، وقد يحتاج ضبط أسماء التوقيع لتطابق الحساب كما أُنشئ.
البديل: GitHub Actions (الريبو عام، فالـ runners القياسية مجانية عليه
حاليًا، ومنها macOS)، لكن ملف workflow جديدًا لا تستطيع Muse رفعه
(صلاحية workflows غير متاحة لها) فيلصقه المالك بنفسه؛ Codemagic يتجنب
ذلك لأن ملفه في جذر الريبو.

خطوات المالك بالترتيب، **بلا أي كلمة سر أو مفتاح في المحادثة أبدًا** —
كل سر يُدخل في واجهة الخدمة نفسها أو في إعداداتها الآمنة فقط:

1. **Apple Developer Program** (إن لم يوجد): من تطبيق Apple Developer على
   آيفون أو developer.apple.com/programs/enroll، حساب فردي، 99 دولارًا/سنة،
   تحقق هوية ودفع ببطاقتك. بعد التفعيل: developer.apple.com ← Account ←
   Membership وانسخ **Team ID** (10 رموز) — هذا ليس سرًا، يُلصق مكان
   `REPLACE_WITH_APPLE_TEAM_ID` (قسم ٢).
2. **App Store Connect API Key** (للبناء/النشر السحابي بدل كلمة السر):
   appstoreconnect.apple.com ← Users and Access ← Integrations ←
   App Store Connect API ← Generate API Key، الاسم مثلًا `Codemagic`،
   الدور **App Manager** (أو Admin إن طلبت الخدمة). نزّل ملف `.p8` مرة
   واحدة واحفظه عندك، وسجّل **Key ID** و**Issuer ID** الظاهرين في الصفحة.
3. **حساب Codemagic:** codemagic.io ← Sign up بحساب GitHub نفسه، ثم
   Add application واختر ريبو `goldenprice-backend` وطريقة
   `codemagic.yaml`. الخطة المجانية للأفراد شملت 500 دقيقة Mac mini M2
   شهريًا عند الفحص 2026-12-25 — تأكد من صفحة الأسعار قبل الاعتماد عليها.
4. في Codemagic: Team settings ← Integrations ← App Store Connect وارفع
   مفتاح الخطوة ٢ (Issuer ID + Key ID + ملف `.p8`) وسمِّ التكامل
   `radarprice_asc` كما في القالب. وTeam settings ← Code signing
   identities ← Android keystores وارفع keystore الرفع الموجود عندك
   (نفس ملف Play الحالي — لا تنشئ واحدًا جديدًا وإلا رفض Play التحديث)
   وسمِّه `radarprice_upload` وأدخل كلمات سره هناك فقط.
5. متغيرات آمنة في Codemagic (Environment variables، مجموعة مثلًا
   `radarprice`): `GOOGLE_SERVICES_JSON_BASE64` و
   `GOOGLE_SERVICE_INFO_PLIST_BASE64` (محتوى ملفي Firebase من قسم ٣
   محوّلًا Base64) واختياريًا `GCLOUD_SERVICE_ACCOUNT_CREDENTIALS`
   لحساب خدمة Play إن أردت رفعًا تلقائيًا للمسار الداخلي.
6. شغّل workflow الأندرويد أولًا (أرخص/أسرع للتحقق) ونزّل الـ AAB من
   Artifacts أو دعه يرفعه مسودة للمسار الداخلي، ثم شغّل iOS وسيصل
   البناء إلى TestFlight. قبل كل إصدار ارفع `versionCode`/رقم بناء iOS
   عن آخر نسخة منشورة.
7. لا ترسل لي: كلمة سر Apple ID، ملف `.p8`، keystore أو كلمات سره، أو
   JSON حساب الخدمة. الذي أحتاجه منك فقط: Team ID (ليس سرًا)، وبصمة
   SHA-256 من Play (ليست سرًا، قسم ١)، وتأكيد أن الخطوات تمت أو نص أي
   خطأ يظهر في أول بناء سحابي لأصلحه في القالب.
