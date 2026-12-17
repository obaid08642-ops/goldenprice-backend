// Partners page content (en + ar, editorial — same pattern as comparisons.ts /
// deletion.ts / widget.ts). Everything stated here is limited to what exists
// today: the free embeddable widget (/{lang}/widget/, no key, no sign-up), the
// API with a free plan and paid plans (/{lang}/developers/, keys approved
// manually), and the per-country gold shop tables published on the gold pages
// (researched data — the page invites shops to talk to us about their
// country's table; it does NOT promise a self-serve listing or guaranteed
// inclusion). Contact is the site's one public route: support@radarprice.org
// plus the contact page. No partner names, counts or testimonials are claimed.
export interface PartnersText {
  title: string;
  intro: string;
  whoH: string;
  who: { h: string; p: string }[];
  getH: string;
  widgetH: string;
  widgetP: string;
  widgetLink: string;
  apiH: string;
  apiP: string;
  apiLink: string;
  tablesH: string;
  tablesP: string;
  joinH: string;
  joinP: string;
  contactLink: string;
  badgeH: string;
  badgeP: string;
  badgeCode: string;
  badgeNote: string;
}

export const PARTNERS: Record<"en" | "ar", PartnersText> = {
  en: {
    title: "Partner with Radar Price",
    intro:
      "Radar Price publishes live gold, silver, metal, commodity and crypto prices in 166 currencies, in 97 languages. If you sell gold, publish price content, or build apps, you can put those prices to work in your shop, on your site or in your product — free tools first, and a direct line to us when you need more.",
    whoH: "Who this page is for",
    who: [
      {
        h: "Gold shops and jewellers",
        p: "Show live gold prices on your website and in your shop, and talk to us about the shop price tables we publish for your country.",
      },
      {
        h: "Bullion dealers",
        p: "Give your customers a live reference price next to your own prices, with the free widget or the API.",
      },
      {
        h: "Publishers and bloggers",
        p: "Embed live price cards in your articles instead of screenshots that go stale, and send readers to full pages in their own currency.",
      },
      {
        h: "App developers",
        p: "Build on the same prices through the API — a free plan to start, and paid plans when you grow.",
      },
    ],
    getH: "What partners get",
    widgetH: "The free price widget",
    widgetP:
      "A live price card for any asset in our catalogue that you embed on your site in minutes. It is free, needs no API key and no sign-up, and it keeps itself up to date.",
    widgetLink: "Build your widget",
    apiH: "The Radar Price API",
    apiP:
      "Programmatic access to the same live prices, including local-currency data. The free plan covers every asset; paid plans raise the limits. We approve keys ourselves, so tell us what you are building.",
    apiLink: "See the API and the plans",
    tablesH: "Shop and dealer price tables",
    tablesP:
      "Our gold pages publish per-country shop tables — making charges and buy-back estimates next to the live price — researched country by country. If you run a gold shop or a dealership, contact us about your country's table: where we publish one, we would rather base it on real shops than on estimates alone.",
    joinH: "How to join",
    joinP:
      "Tell us who you are, your website or shop, and what you want to do — that is all it takes to start. Write to us at:",
    contactLink: "Contact page",
    badgeH: "The “Prices by Radar Price” badge",
    badgeP:
      "If you show our prices or link to us as your price source, add the badge so your visitors know where the numbers come from. Copy the HTML below and paste it where you want it to appear — it is a plain link and image, with no scripts.",
    badgeCode:
      '<a href="https://radarprice.org" target="_blank" rel="noopener" style="display:inline-flex;align-items:center;gap:8px;min-height:44px;box-sizing:border-box;padding:6px 12px;border:1px solid #c9ced6;border-radius:999px;text-decoration:none;font-family:sans-serif;font-size:14px;color:#0b1f3a"><img src="https://radarprice.org/logo.png" alt="Prices by Radar Price" width="24" height="24" loading="lazy" decoding="async" style="border:0"> Prices by Radar Price</a>',
    badgeNote:
      "The badge links to radarprice.org. Please do not alter the image, and do not present the badge as an endorsement of your products by Radar Price.",
  },
  ar: {
    title: "شراكة مع رادار الأسعار",
    intro:
      "ينشر رادار الأسعار أسعار الذهب والفضة والمعادن والسلع والعملات الرقمية مباشرةً بـ166 عملة، وبـ97 لغة. إذا كنت تبيع الذهب، أو تنشر محتوى عن الأسعار، أو تطوّر التطبيقات، يمكنك الاستفادة من هذه الأسعار في محلك أو على موقعك أو في منتجك — بأدوات مجانية أولًا، وتواصل مباشر معنا عند الحاجة إلى المزيد.",
    whoH: "لمن هذه الصفحة؟",
    who: [
      {
        h: "محلات الذهب والمجوهرات",
        p: "اعرض أسعار الذهب المباشرة على موقعك وفي محلك، وتواصل معنا بشأن جداول أسعار المحلات التي ننشرها لبلدك.",
      },
      {
        h: "تجار السبائك",
        p: "وفّر لعملائك سعرًا مرجعيًا مباشرًا إلى جانب أسعارك، عبر الأداة المجانية أو واجهة البرمجة.",
      },
      {
        h: "الناشرون والمدوّنون",
        p: "ضمّن بطاقات أسعار مباشرة في مقالاتك بدل لقطات الشاشة التي تَقدم بسرعة، ووجّه قرّاءك إلى صفحات كاملة بعملتهم المحلية.",
      },
      {
        h: "مطوّرو التطبيقات",
        p: "ابنِ على الأسعار نفسها عبر واجهة البرمجة — خطة مجانية للبدء، وخطط مدفوعة عند النمو.",
      },
    ],
    getH: "ماذا يحصل عليه الشركاء",
    widgetH: "أداة الأسعار المجانية",
    widgetP:
      "بطاقة سعر مباشر لأي أصل في كتالوجنا تضمّنها في موقعك خلال دقائق. الأداة مجانية، ولا تحتاج إلى مفتاح API ولا إلى تسجيل، وتُحدّث نفسها بنفسها.",
    widgetLink: "أنشئ أداتك",
    apiH: "واجهة برمجة رادار الأسعار",
    apiP:
      "وصول برمجي إلى الأسعار المباشرة نفسها، بما فيها البيانات بالعملات المحلية. الخطة المجانية تغطي كل الأصول، والخطط المدفوعة ترفع الحدود. نوافق على المفاتيح بأنفسنا، فأخبرنا بما تبنيه.",
    apiLink: "اطّلع على الواجهة والخطط",
    tablesH: "جداول أسعار المحلات والتجار",
    tablesP:
      "تنشر صفحات الذهب لدينا جداول أسعار محلات لكل دولة — المصنعية وتقديرات إعادة الشراء إلى جانب السعر المباشر — مبنية على بحث دولةً دولة. إذا كنت تدير محل ذهب أو تجارة سبائك، تواصل معنا بشأن جدول بلدك: حيثما ننشر جدولًا، نفضّل أن يستند إلى محلات حقيقية لا إلى التقديرات وحدها.",
    joinH: "كيف تنضم؟",
    joinP:
      "أخبرنا من أنت، وما موقعك أو محلك، وماذا تريد أن تفعل — هذا كل ما يلزم للبدء. راسلنا على:",
    contactLink: "صفحة التواصل",
    badgeH: "شارة «الأسعار من رادار الأسعار»",
    badgeP:
      "إذا كنت تعرض أسعارنا أو تربط إلينا بوصفنا مصدر أسعارك، أضف الشارة ليعرف زوّارك مصدر الأرقام. انسخ كود HTML التالي والصقه حيث تريد أن تظهر — إنه رابط وصورة فقط، بلا أي سكربتات.",
    badgeCode:
      '<a href="https://radarprice.org" target="_blank" rel="noopener" style="display:inline-flex;align-items:center;gap:8px;min-height:44px;box-sizing:border-box;padding:6px 12px;border:1px solid #c9ced6;border-radius:999px;text-decoration:none;font-family:sans-serif;font-size:14px;color:#0b1f3a"><img src="https://radarprice.org/logo.png" alt="الأسعار من رادار الأسعار" width="24" height="24" loading="lazy" decoding="async" style="border:0"> الأسعار من رادار الأسعار</a>',
    badgeNote:
      "تربط الشارة بموقع radarprice.org. من فضلك لا تعدّل الصورة، ولا تقدّم الشارة على أنها تزكية من رادار الأسعار لمنتجاتك.",
  },
};
