# بروكسي Cloudflare للـAPI — تقليل egress من Render

الهدف: الواجهة تستطلع `https://api.radarprice.org` (Cloudflare) بدل
`goldenprice-backend.onrender.com` مباشرة، فيمتص كاش الحواف أغلب
الاستطلاعات ولا يدفع Render إلا عند تحديث الكاش. الباك إند جاهز من
ناحيته: ردود الأسعار العامة تحمل `s-maxage` + ETag، وأي طلب ببيانات
اعتماد (`Authorization` / `x-api-key` / `x-admin-token`) أو مسار شخصي
(admin/keys/billing/alerts/push/health/status/cache) يحمل `no-store`،
والـ`/v1` المدفوع يحمل `private` من `clients.js`. لا يُكاش أي رد
مصادَق عليه في كاش مشترك أبدًا.

## قواعد الكاش لكل فئة

| الفئة | المسارات | Cache-Control من الأصل | قاعدة Cloudflare |
|---|---|---|---|
| استطلاع الأسعار | `/api/overview*` | `s-maxage=10, stale-while-revalidate=30` + ETag | Cache Everything، Edge TTL احترام الأصل |
| أسعار العملات | `/api/rates` | `s-maxage=300, swr=600` + ETag | Cache Everything، احترام الأصل |
| قراءات عامة | `/api/*` GET بلا اعتماد | `max-age=30, s-maxage=60, swr=120` | Cache Everything، احترام الأصل |
| مصادَق/شخصي | `/v1/*`, `/mcp`, `/api/admin*`, `/api/keys*`, `/api/billing*`, `/api/alerts*`, `/api/push*` | `private` / `no-store` | **Bypass cache** دائمًا |
| كتابة | أي POST/PUT/DELETE | — | Bypass (Cloudflare لا يكاشها افتراضيًا) |

ملحوظة: Cloudflare لا يكاش ردودًا تحمل `Set-Cookie` افتراضيًا، وردود
الأسعار العامة لا تحمله. الاستطلاع بـ`?since=` (دلتا) يختلف رابطه كل
مرة فيمرّ للأصل — حجمه صغير أصلًا؛ المكسب الأكبر في الاستطلاع الكامل
والزواحف ومستهلكي الـAPI العام.

## خطوات المالك (مرة واحدة، ~١٠ دقائق)

1. **Render — إضافة كارت (الأهم، قبل أي شيء):** dashboard.render.com ←
   Billing ← Payment Method ← Add Card. من غير كارت، تجاوز ٥ جيجا
   باندويث يوقف الخدمة لبقية الشهر؛ بالكارت التجاوز ٠٫١٥$/جيجا فقط.
2. **Render — دومين مخصص:** خدمة `goldenprice-backend` ← Settings ←
   Custom Domains ← Add `api.radarprice.org` — Render هيعرض سجل CNAME
   هدفه `goldenprice-backend.onrender.com`.
3. **Cloudflare — DNS:** لوحة radarprice.org ← DNS ← Add record:
   نوع CNAME، الاسم `api`، الهدف `goldenprice-backend.onrender.com`،
   والبروكسي **مفعّل** (السحابة البرتقالية). انتظر تحقق Render من
   الدومين (دقائق) حتى يصدر الشهادة.
4. **Cloudflare — قواعد الكاش:** Caching ← Cache Rules ← Create rule:
   - قاعدة ١ (تجاوز المصادَق): إذا كان المسار يبدأ بـ`/v1/` أو `/mcp`
     أو `/api/admin` أو `/api/keys` أو `/api/billing` أو `/api/alerts`
     أو `/api/push`، أو وُجد هيدر `x-api-key`/`Authorization` ←
     Bypass cache.
   - قاعدة ٢ (كاش العام): المسار يبدأ بـ`/api/` وطريقة GET ←
     Eligible for cache + Edge TTL: Use cache-control header from origin.
5. **Cloudflare Pages — توجيه الواجهة:** مشروعا Pages (apex وworld) ←
   Settings ← Environment variables ← `PUBLIC_API_URL` =
   `https://api.radarprice.org` ← إعادة نشر. (الكود يقرأ هذا المتغير
   أصلًا في `web/src/lib/api.ts` ومكوّنات الصفحات؛ لا تغيير كود.)
6. **تحقق:** افتح `https://api.radarprice.org/api/overview` مرتين —
   الثانية يجب أن تحمل `cf-cache-status: HIT`، و`/api/health` يجب أن
   يبقى `DYNAMIC`/`BYPASS`.

حتى تتم الخطوات، يعمل كل شيء كما هو على نطاق Render مباشرة؛
تغييرات هذا الـPR (conditional GET، حمولة Yahoo الأصغر، miniTicker،
إلغاء التكرار) تخفّض الاستهلاك وحدها دون أي خطوة مالك.
