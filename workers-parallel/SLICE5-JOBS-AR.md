# شريحة 5 — تيليجرام/دفع/فيديو/تنبيهات (معطلة افتراضيًا)
- تيليجرام `src/jobs/telegram.mjs`: موجز يومي عربي+إنجليزي واحد في [08:00,12:00) الرياض وأسبوعي الجمعة، dedupe لكل يوم، UTM. تفعيل مالك: `TELEGRAM_PARALLEL_ENABLED="1"` + سرا `TELEGRAM_BOT_TOKEN`/`TELEGRAM_CHANNEL_ID`.
- دفع `src/jobs/payments.mjs`: مسارات billing/checkout/payments ترد 501 دائمًا هنا، لا مال حقيقي ولا منح؛ محاكاة webhook تتحقق HMAC وidempotency وتقرر `wouldGrant:false`.
- فيديو `src/jobs/video.mjs`: manifest حلقة يومية من بيانات overview فقط، dedupe يومي، وسم AI للمنصة فقط. تفعيل: `VIDEO_PARALLEL_ENABLED="1"` + ربطا `VIDEO_KV`/`VIDEO_R2`؛ بدونهما الحالة `manifest-ready-publish-blocked`.
- تنبيهات `src/jobs/alerts.mjs`: مربوطة بتوكن التطبيق (مجزأ SHA-256 عند الحفظ)، تفضيلات #869 حرفيًا (opt-in وأنواع ومفضلة وساعات هدوء تؤجل ولا تسقط)، تقييم فوق/تحت ضد كتالوج 157، dedupe. تفعيل: `ALERTS_PARALLEL_ENABLED="1"` + سر `FCM_SERVICE_ACCOUNT_JSON` ومرسِل FCM فعلي.
- الدمج وحده لا يفعّل شيئًا؛ لا route إنتاجي ولا مساس Render.
