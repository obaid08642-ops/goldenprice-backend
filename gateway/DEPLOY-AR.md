# خطوات نشر بوابة API على Cloudflare — للمالك (نايف)

النشر **لا يحدث تلقائيًا** بدمج هذا الـPR. البوابة تبدأ العمل فقط بعد
الخطوات التالية، وكلها قابلة للتراجع (حذف الـRoute يعيد كل شيء كما كان).
الترتيب مهم: الباك إند أولًا، ثم الـWorker، ثم تفعيل الـRoute أخيرًا.

## ١) تجهيز السرّ المشترك
1. ولّد سرًّا عشوائيًا طويلًا (مثلًا من مدير كلمات المرور، ٤٠ حرفًا فأكثر).
2. في لوحة استضافة الباك إند ← Environment: أضف `GATEWAY_SECRET` بنفس القيمة.
   لا ترسله في المحادثة ولا تضعه في أي ملف.

## ٢) تفعيل نقاط الباك إند الداخلية (PR صغير منفصل)
في `server.js` بجانب سطر `mountClients(...)` أضف:
```js
import { mountGateway } from "./gateway/backend/gateway-sync.js";
mountGateway({ app, sql, PLANS, getOverview: getOverviewBody, getRates: () => RATES, CATALOG })
  .catch((e) => console.error("gateway mount", e));
```
(الاستيراد في أعلى الملف مع باقي الاستيرادات.) بدون `GATEWAY_SECRET`
لا تُركَّب النقاط أصلًا — آمن. بعد النشر تأكد من سجل الباك إند:
`gateway: internal endpoints mounted`.

## ٣) إنشاء KV ونشر الـWorker (من جهازك)
```bash
cd gateway
npm install
npx wrangler login
npx wrangler kv namespace create KEYS
```
انسخ الـ`id` الذي يظهر والصقه في `wrangler.toml` مكان
`REPLACE_WITH_KV_NAMESPACE_ID`، ثم:
```bash
npx wrangler secret put GATEWAY_SECRET   # الصق نفس سرّ الخطوة ١
npx wrangler deploy
```
ملحوظة: أول نشر سيفعّل الـRoute المكتوب في `wrangler.toml`
(`api.radarprice.org/v1/*`). إن أردت التجربة قبل التفعيل: احذف قسم
`routes` مؤقتًا، وانشر، وجرّب على رابط `*.workers.dev` الذي يظهر،
ثم أعد القسم وانشر مرة أخرى.

## ٤) التحقق قبل الاعتماد
1. `https://api.radarprice.org/v1/gateway-health` ← يجب أن يرجع
   `keySyncAgeSec` أقل من ٣٠٠ بعد أول مزامنة (خلال ٥ دقائق).
2. بمفتاح API حقيقي: `/v1/overview` و`/v1/price/GOLD` و`/v1/usage` —
   تأكد من هيدر `X-Gateway: edge` ومن أن البيانات مطابقة لما قبل.
3. مفتاح خاطئ ← 401. مفتاح خارج النطاق ← 403.
4. في لوحة Cloudflare ← Workers ← البوابة ← Metrics: راقب CPU time
   (يجب أن يبقى تحت ١٠ms على الخطة المجانية) وعدد الطلبات اليومي.
5. في لوحة الاستضافة: راقب خروج البيانات — يجب أن يتوقف نموّه مع عدد المشتركين.

## ٥) إلغاء مفتاح فورًا عند الطوارئ
المزامنة العادية تطبّق الإلغاء خلال ≤٥ دقائق. للإلغاء الفوري:
Cloudflare ← Workers KV ← namespace البوابة ← احذف مفتاح
`key:<hash>` الخاص بالمشترك (يظهر في سجل المزامنة)، أو عطّل المفتاح
من لوحة الأدمن وانتظر المزامنة التالية.

## ٦) التراجع الكامل
Cloudflare ← الدومين ← Workers Routes ← احذف Route البوابة.
يرجع ترافيك `/v1` إلى الباك إند مباشرة كما كان، دون أي تغيير على
المشتركين أو مفاتيحهم.

## ٧) متى ننتقل للخطة المدفوعة؟
المجاني يكفي حتى ~١٠٠ ألف طلب API/يوم (~١١٧ مشتركًا بالمزيج الواقعي).
عند الاقتراب: Cloudflare ← Workers ← Plans ← Workers Paid ($5/شهر،
١٠ ملايين طلب). لا تغيير في الكود.

## ٧) إضافات المرحلة ٤ (R2 + ميزانية 100k)
1. أنشئ R2 bucket وفعّل دفع اللقطة من Render (مفاتيح S3 على Render
   فقط)، ثم فكّ تعليق `[[r2_buckets]]` في `wrangler.toml` باسم الـbucket
   وانشر. تحقق: `gateway-health` يرجع `r2Snapshot:true` وعمر لقطة صغير.
2. قاعدة WAF rate-limit واحدة على `api.radarprice.org/v1/*`
   (مثلًا 600 طلب/10ث/IP) لحماية ميزانية Workers المجانية
   (100k طلب/يوم للحساب كله) من حرق مفاتيح وهمية.
3. راقب `isolateRequestsToday` في health وتنبيهات الميزانية في
   سجلات Worker؛ عند الاقتراب من 80k/يوم شرعيًا القرار للمالك:
   قبول سقف المجاني أو Workers Paid — لا ترقية Render أبدًا.
4. تجربة ظل قبل الـroute: انشر بلا routes، جرّب بمفتاح حقيقي
   (overview يخصم 25، usage، 401/403/429، CORS من متصفح)، ثم فعّل.
