// Widget page content (en + ar, editorial — same pattern as comparisons.ts /
// deletion.ts). Everything stated here is verified against the backend's
// actual widget implementation (server.js: GET /widget.js + GET /embed/:symbol):
// any catalog symbol works; the card is a fixed 300x118 dark USD card with the
// price, the day change and — for precious metals — a per-gram line; there are
// NO theme/size/currency parameters, so the builder offers none. The
// "Powered by Radar Price" link is baked into the card itself.
//
// Gallery extension (2026-12-09): the page is a gallery — a grid of live
// cards for the featured symbols below, plus a builder whose picker covers
// the catalog's core assets grouped by kind (composed in widget.astro from
// data/assets CORE) supplemented by WIDGET_PICKER_EXTRA (the most requested
// forex pairs and headline stocks, which the catalog flags as tail). Picker
// labels come from the dicts' asset names via assetLabel, so this module
// keeps only the editorial strings and the symbol lists. Every symbol named
// here was verified against the backend catalog (BY_SYM, 157 symbols) and
// the live /embed/:symbol route.
export interface WidgetText {
  title: string;
  intro: string;
  galleryH: string;
  galleryNote: string;
  useLabel: string;
  demoNote: string;
  builderH: string;
  symbolLabel: string;
  methodLabel: string;
  methodScript: string;
  methodIframe: string;
  codeLabel: string;
  copyLabel: string;
  copiedLabel: string;
  noteH: string;
  notes: string[];
  kindNames: Record<string, string>;
  // Local-price badge generator (embed-badge.js). The section renders
  // hidden and is revealed client-side only while the owner flag
  // (GET /api/embed-badges) is on — flag off, nothing new renders.
  badgeH: string;
  badgeNote: string;
  badgeVariantLabel: string;
  badgeGold: string;
  badgeFuel: string;
  badgeSpot: string;
  badgeCountryLabel: string;
  badgeLangLabel: string;
  badgeKaratLabel: string;
  badgeMethodImg: string;
  // Optional external attribution for the badge snippet, same contract
  // as attrLabel/attrNote for the main widget (authority 2026-12-24).
  badgeAttrLabel: string;
  badgeAttrNote: string;
  linkLabel: string;
  linkLine: string;
  // Optional crawlable attribution line appended to the copied snippet
  // (links-assets 2026-12-24): a plain text link under the widget,
  // on by default, removable via the builder checkbox — the widget
  // works identically without it. Distinct from the in-card
  // "Powered by" line, which is part of the free card itself.
  attrLabel: string;
  attrNote: string;
}

// Live-preview grid, in display order: the assets a site owner most often
// embeds, spanning every kind. All are also present in the builder picker.
export const WIDGET_FEATURED: string[] = [
  "GOLD",
  "SILVER",
  "PLATINUM",
  "COPPER",
  "WTI",
  "BRENT",
  "BTC",
  "ETH",
  "SP500",
  "NASDAQ",
  "EURUSD",
  "AAPL",
];

// Picker supplement: tail-flagged symbols that belong in a widget picker
// regardless — the major and most-traded currency pairs and the headline
// stocks. Kind grouping is resolved from the catalog in widget.astro.
export const WIDGET_PICKER_EXTRA: string[] = [
  "EURUSD",
  "GBPUSD",
  "USDJPY",
  "USDCHF",
  "AUDUSD",
  "USDCAD",
  "NZDUSD",
  "USDCNY",
  "USDINR",
  "USDTRY",
  "USDEGP",
  "USDSAR",
  "AAPL",
  "MSFT",
  "NVDA",
  "GOOGL",
  "AMZN",
  "META",
  "TSLA",
  "ARAMCO",
];

export const WIDGET: Record<"en" | "ar", WidgetText> = {
  en: {
    title: "Free price widget",
    intro:
      "Add a live price card to your own website or blog — free, no API key and no sign-up. Pick a symbol, copy the code, and the card keeps itself up to date.",
    galleryH: "Live gallery",
    galleryNote:
      "Every card below is the real widget running live, exactly as it will appear on your site. Choose one to build your embed code.",
    useLabel: "Use this widget",
    demoNote: "Live preview — the card updates as you change the symbol:",
    builderH: "Build your widget",
    symbolLabel: "Symbol",
    methodLabel: "Embed method",
    methodScript: "Script (recommended)",
    methodIframe: "Iframe",
    codeLabel: "Your embed code",
    copyLabel: "Copy code",
    copiedLabel: "Copied",
    noteH: "Good to know",
    notes: [
      "The card is a fixed size (300 × 118) with a dark design and prices in US dollars; precious metals also show the price per gram.",
      "The card itself shows a small “Powered by Radar Price” line — that is part of the free widget. The separate text link the builder adds under the widget is optional: untick it and the code is generated without it, and the widget works exactly the same.",
      "The picker covers the main assets. Any other symbol on Radar Price works too — for example SHIB or XLM: just replace the symbol in the embed code.",
      "You can place several widgets on one page: with the script method, add one block per symbol and include the script only once.",
      "The price on the card refreshes automatically; your page does not need to reload.",
    ],
    kindNames: {
      precious: "Precious metals",
      industrial: "Industrial metals",
      energy: "Energy",
      agri: "Agriculture",
      crypto: "Cryptocurrencies",
      stock: "Stocks",
      index: "Stock indices",
      forex: "Currency pairs",
    },
    badgeH: "Local-price badges for blogs",
    badgeNote:
      "A compact badge with the price in your readers' own currency: the local gold gram, the local petrol price, or any asset converted to the local currency. The badge itself shows a visible “Prices by Radar Price” line — that is part of the free badge. The separate external source link in the generated code is optional (checkbox below, on by default). Board and pump prices show their publisher and date; estimates are labelled as estimates.",
    badgeVariantLabel: "Badge",
    badgeGold: "Gold gram (local)",
    badgeFuel: "Petrol 95 (local)",
    badgeSpot: "Asset in local currency",
    badgeCountryLabel: "Country",
    badgeLangLabel: "Badge language",
    badgeKaratLabel: "Karat",
    badgeMethodImg: "Image",
    badgeAttrLabel: "Include a source link with the badge (optional)",
    badgeAttrNote: "On by default: the image is wrapped in a link, and iframe/script code gets a small text link under the badge, to the country page so readers can verify the figure. Untick it and the generated code carries no external link — the badge works exactly the same; the small \u201cPrices by Radar Price\u201d line inside the badge itself remains, as part of the free badge.",
    linkLabel: "Free price widget",
    linkLine: "put a live price card on your own site.",
    attrLabel: "Include a source link under the widget (optional)",
    attrNote: "A small text link to this asset\u2019s page on Radar Price, so your readers can check the full price, unit and update time. Optional \u2014 untick it and the generated code carries no external link (the small \u201cPowered by Radar Price\u201d line inside the card itself remains, as part of the free widget) and the widget works exactly the same.",
  },
  ar: {
    title: "ودجت الأسعار المجاني",
    intro:
      "أضف بطاقة سعر حية إلى موقعك أو مدونتك — مجاناً، دون مفتاح API ودون تسجيل. اختر رمزاً، وانسخ الكود، وستُحدِّث البطاقة نفسها بنفسها.",
    galleryH: "المعرض الحي",
    galleryNote:
      "كل بطاقة بالأسفل هي الودجت الحقيقي يعمل مباشرة، بالضبط كما سيظهر في موقعك. اختر واحدة لبناء كود التضمين الخاص بك.",
    useLabel: "استخدم هذا الودجت",
    demoNote: "معاينة حية — تتحدث البطاقة كلما غيّرت الرمز:",
    builderH: "ابنِ الودجت الخاص بك",
    symbolLabel: "الرمز",
    methodLabel: "طريقة التضمين",
    methodScript: "سكربت (موصى به)",
    methodIframe: "إطار (Iframe)",
    codeLabel: "كود التضمين الخاص بك",
    copyLabel: "انسخ الكود",
    copiedLabel: "تم النسخ",
    noteH: "معلومات مفيدة",
    notes: [
      "البطاقة بحجم ثابت (300 × 118) وبتصميم داكن والأسعار بالدولار الأمريكي؛ والمعادن الثمينة تعرض أيضاً السعر لكل جرام.",
      "البطاقة نفسها تعرض سطراً صغيراً «Powered by Radar Price» — وهو جزء من الودجت المجاني. أما رابط النص المنفصل الذي يضيفه المنشئ تحت الودجت فهو اختياري: ألغِ تحديده وسيُولَّد الكود بدونه، ويعمل الودجت بالطريقة نفسها تماماً.",
      "القائمة تغطي الأصول الرئيسية. وأي رمز آخر موجود في رادار الأسعار يعمل أيضاً — مثل SHIB أو XLM: بدّل الرمز في كود التضمين فقط.",
      "يمكنك وضع عدة ودجتات في صفحة واحدة: بطريقة السكربت، أضف كتلة لكل رمز وأدرج السكربت مرة واحدة فقط.",
      "السعر على البطاقة يتجدد تلقائياً؛ صفحة موقعك لا تحتاج إلى إعادة تحميل.",
    ],
    kindNames: {
      precious: "المعادن الثمينة",
      industrial: "المعادن الصناعية",
      energy: "الطاقة",
      agri: "الزراعة",
      crypto: "العملات الرقمية",
      stock: "الأسهم",
      index: "مؤشرات الأسهم",
      forex: "أزواج العملات",
    },
    badgeH: "شارات الأسعار المحلية للمدونات",
    badgeNote:
      "شارة مدمجة بالسعر بعملة قرّائك: جرام الذهب المحلي، أو سعر البنزين المحلي، أو أي أصل محوّل إلى العملة المحلية. الشارة نفسها تعرض سطراً ظاهراً «الأسعار من رادار الأسعار» — وهو جزء من الشارة المجانية. أما رابط المصدر الخارجي المنفصل في الكود المولَّد فهو اختياري (خانة الاختيار بالأسفل، مفعّلة افتراضيًا). أسعار السوق والمحطات تظهر مع ناشرها وتاريخها، والتقديرات موسومة كتقديرات.",
    badgeVariantLabel: "الشارة",
    badgeGold: "جرام الذهب (محلي)",
    badgeFuel: "بنزين 95 (محلي)",
    badgeSpot: "أصل بالعملة المحلية",
    badgeCountryLabel: "الدولة",
    badgeLangLabel: "لغة الشارة",
    badgeKaratLabel: "العيار",
    badgeMethodImg: "صورة",
    badgeAttrLabel: "إضافة رابط مصدر مع الشارة (اختياري)",
    badgeAttrNote: "مفعّل افتراضيًا: تُغلَّف الصورة برابط، ويحصل كود الإطار/السكربت على رابط نصي صغير تحت الشارة إلى صفحة الدولة ليتحقق القراء من الرقم. ألغِ تحديده وسيُولَّد الكود بلا أي رابط خارجي — وتعمل الشارة بالطريقة نفسها تماماً؛ ويبقى السطر الصغير «الأسعار من رادار الأسعار» داخل الشارة نفسها، كجزء من الشارة المجانية.",
    linkLabel: "ودجت الأسعار المجاني",
    linkLine: "ضع بطاقة سعر حية في موقعك.",
    attrLabel: "إضافة رابط مصدر تحت الودجت (اختياري)",
    attrNote: "رابط نصي صغير إلى صفحة هذا الأصل في رادار الأسعار، ليتحقق قرّاؤك من السعر الكامل والوحدة ووقت التحديث. اختياري — ألغِ تحديده وسيُولَّد الكود بلا أي رابط خارجي (ويبقى السطر الصغير «Powered by Radar Price» داخل البطاقة نفسها، كجزء من الودجت المجاني) ويعمل الودجت بالطريقة نفسها تماماً.",
  },
};
