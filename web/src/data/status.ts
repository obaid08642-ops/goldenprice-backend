// Status page content (en + ar, editorial — same pattern as comparisons.ts).
// The page polls the backend's public GET /api/status, which exposes ONLY feed
// names and the age of each feed's freshest price — no prices, no keys, no
// internals. Feed display names below cover the source identifiers the
// backend uses; anything unknown is shown by its raw name (see status.astro).
export interface StatusText {
  title: string;
  intro: string;
  feedCol: string;
  ageCol: string;
  stateCol: string;
  fresh: string;
  stale: string;
  loading: string;
  error: string;
  note: string;
  linkLabel: string;
  linkLine: string;
}

export const STATUS: Record<"en" | "ar", StatusText> = {
  en: {
    title: "Service status",
    intro:
      "Every price on Radar Price comes from a market data feed. This page shows, for each feed, how long ago it last delivered a price — so you can see at a glance whether the numbers you are looking at are fresh.",
    feedCol: "Feed",
    ageCol: "Last price",
    stateCol: "State",
    fresh: "Fresh",
    stale: "Stale",
    loading: "Loading feed status…",
    error: "The status feed could not be reached. Please try again in a minute.",
    note: "A feed counts as fresh when its latest price is at most 15 minutes old; monthly sources (such as the World Bank Pink Sheet) are expected to be older between releases. This page refreshes itself every minute.",
    linkLabel: "Service status",
    linkLine: "see whether every price feed is fresh.",
  },
  ar: {
    title: "حالة الخدمة",
    intro:
      "كل سعر في رادار الأسعار يأتي من مصدر بيانات سوق. تعرض هذه الصفحة، لكل مصدر، كم مضى منذ أن سلّم آخر سعر — لترى بنظرة واحدة ما إذا كانت الأرقام التي تنظر إليها حديثة.",
    feedCol: "المصدر",
    ageCol: "آخر سعر",
    stateCol: "الحالة",
    fresh: "حديث",
    stale: "قديم",
    loading: "جارٍ تحميل حالة المصادر…",
    error: "تعذّر الوصول إلى بيانات الحالة. حاول مرة أخرى بعد دقيقة.",
    note: "يُعدّ المصدر حديثاً إذا كان أحدث سعر منه لا يتجاوز عمره 15 دقيقة؛ والمصادر الشهرية (مثل ورقة البنك الدولي الوردية) يُتوقع أن تكون أقدم من ذلك بين الإصدارات. تُحدِّث هذه الصفحة نفسها كل دقيقة.",
    linkLabel: "حالة الخدمة",
    linkLine: "تحقق من حداثة كل مصادر الأسعار.",
  },
};

// Friendly display names for the backend's feed identifiers, per page
// language. Unknown identifiers fall back to the raw name.
export const FEED_NAMES: Record<string, Record<"en" | "ar", string>> = {
  twelvedata: { en: "Twelve Data", ar: "Twelve Data" },
  yahoo: { en: "Yahoo Finance", ar: "Yahoo Finance" },
  coingecko: { en: "CoinGecko", ar: "CoinGecko" },
  "open.er-api.com": { en: "Open Exchange Rates", ar: "Open Exchange Rates" },
  "worldbank-pinksheet": { en: "World Bank Pink Sheet", ar: "ورقة البنك الدولي الوردية" },
  tradingeconomics: { en: "Trading Economics", ar: "Trading Economics" },
  "tradingeconomics+lme": { en: "Trading Economics + LME", ar: "Trading Economics + LME" },
  lme: { en: "LME (Westmetall)", ar: "بورصة لندن للمعادن (Westmetall)" },
  scrape: { en: "Web sources", ar: "مصادر الويب" },
  "rates-cross": { en: "Exchange-rate cross check", ar: "التحقق المتقاطع لأسعار الصرف" },
  manual: { en: "Manual entry", ar: "إدخال يدوي" },
  history: { en: "Recorded history", ar: "السجل المسجل" },
};
