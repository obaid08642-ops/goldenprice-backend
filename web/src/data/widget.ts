// Widget page content (en + ar, editorial — same pattern as comparisons.ts /
// deletion.ts). Everything stated here is verified against the backend's
// actual widget implementation (server.js: GET /widget.js + GET /embed/:symbol):
// any catalog symbol works; the card is a fixed 300x118 dark USD card with the
// price, the day change and — for precious metals — a per-gram line; there are
// NO theme/size/currency parameters, so the builder offers none. The
// "Powered by Radar Price" link is baked into the card itself.
export interface WidgetText {
  title: string;
  intro: string;
  demoH: string;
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
  linkLabel: string;
  linkLine: string;
}

export const WIDGET_SYMBOLS: { sym: string; en: string; ar: string }[] = [
  { sym: "GOLD", en: "Gold", ar: "الذهب" },
  { sym: "SILVER", en: "Silver", ar: "الفضة" },
  { sym: "PLATINUM", en: "Platinum", ar: "البلاتين" },
  { sym: "PALLADIUM", en: "Palladium", ar: "البلاديوم" },
  { sym: "BTC", en: "Bitcoin", ar: "بيتكوين" },
  { sym: "ETH", en: "Ethereum", ar: "إيثيريوم" },
];

export const WIDGET: Record<"en" | "ar", WidgetText> = {
  en: {
    title: "Free price widget",
    intro:
      "Add a live price card to your own website or blog — free, no API key and no sign-up. Pick a symbol, copy the code, and the card keeps itself up to date.",
    demoH: "Live demo",
    demoNote: "This is the real widget, showing the live gold price exactly as it will appear on your site:",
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
      "Every widget carries a small “Powered by Radar Price” link — that link is part of the free widget and cannot be removed.",
      "Any symbol on Radar Price works, not just the ones in the list above: use its code (for example COPPER or EURUSD) in the embed code.",
      "The price on the card refreshes automatically; your page does not need to reload.",
    ],
    linkLabel: "Free price widget",
    linkLine: "put a live price card on your own site.",
  },
  ar: {
    title: "ودجت الأسعار المجاني",
    intro:
      "أضف بطاقة سعر حية إلى موقعك أو مدونتك — مجاناً، دون مفتاح API ودون تسجيل. اختر رمزاً، وانسخ الكود، وستُحدِّث البطاقة نفسها بنفسها.",
    demoH: "عرض حي",
    demoNote: "هذا هو الودجت الحقيقي، يعرض سعر الذهب الحي بالضبط كما سيظهر في موقعك:",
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
      "البطاقة بحجم ثابت (300 × 118) وبتصميم داكن والأسعار بالدولار الأمريكي؛ والمعادن الثمينة تعرض أيضاً السعر لكل غرام.",
      "كل ودجت يحمل رابطاً صغيراً «Powered by Radar Price» — هذا الرابط جزء من الودجت المجاني ولا يمكن إزالته.",
      "أي رمز موجود في رادار الأسعار يعمل، لا الرموز في القائمة أعلاه فقط: استخدم رمزه (مثل COPPER أو EURUSD) في كود التضمين.",
      "السعر على البطاقة يتجدد تلقائياً؛ صفحة موقعك لا تحتاج إلى إعادة تحميل.",
    ],
    linkLabel: "ودجت الأسعار المجاني",
    linkLine: "ضع بطاقة سعر حية في موقعك.",
  },
};
