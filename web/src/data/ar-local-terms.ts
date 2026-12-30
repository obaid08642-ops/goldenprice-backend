// Arabic local-terms layer (Phase 2 slice C, audit 14 finding 1): one MSA
// dictionary served 22 Arab countries, and the highest-intent local gold
// vocabulary (جنيه ذهب in Egypt, ليرة ذهب in the Levant) was absent from
// page copy. These per-country term packs ride INSIDE the existing /ar/
// routes — no new URLs, no dialect dictionaries — and surface in the gold
// page title suffix and a local-terms FAQ on asset pages, where a searcher
// typing the dialect term lands on copy that speaks it back.
// Terms are standard market vocabulary per country (coin/bar names, the
// dominant karat, making-charge wording, pump fuel names, colloquial
// currency + subunit names). Prices are never stated here — terms only.
export interface ArLocalTerms {
  /** Local gold coin / unit people ask for by name, if any. */
  goldCoin?: string;
  /** Bar wording in local trade. */
  bar: string;
  /** Dominant jewelry karat quoted first in this market. */
  karatMain: number;
  /** Making-charge local wording. */
  making: string;
  /** Pump fuel names as signed locally. */
  fuel: string;
  /** Colloquial currency name + subunit. */
  currencyLocal: string;
  /** One natural sentence naming the local terms (FAQ answer body). */
  note: string;
}
export const AR_LOCAL_TERMS: Record<string, ArLocalTerms> = {
  EG: { goldCoin: "الجنيه الذهب ونصف الجنيه وربع الجنيه", bar: "السبيكة", karatMain: 21, making: "المصنعية والدمغة", fuel: "بنزين 80 و92 و95 والسولار", currencyLocal: "الجنيه المصري والقرش", note: "في مصر يُسأل عن الذهب غالبًا بسعر الجرام عيار 21 وعن الجنيه الذهب (8 جرامات عيار 21) ونصف الجنيه وربع الجنيه، ويُضاف عند الشراء المصنعية والدمغة، وأسماء الوقود على المحطات بنزين 80 و92 و95 والسولار." },
  SA: { goldCoin: "السبيكة والأونصة", bar: "السبيكة", karatMain: 22, making: "المصنعية", fuel: "بنزين 91 و95 والديزل", currencyLocal: "الريال السعودي والهللة", note: "في السعودية يُتداول الذهب بالمصنعية على عيار 21 و22 غالبًا، والاستثمار بالسبيكة والأونصة، وأسماء الوقود بنزين 91 و95 والديزل، والعملة الريال والهللة." },
  AE: { goldCoin: "السبيكة والأونصة", bar: "السبيكة", karatMain: 22, making: "المصنعية", fuel: "بنزين خصوصي وممتاز وسوبر والديزل", currencyLocal: "الدرهم الإماراتي والفلس", note: "في الإمارات يُسأل عن الذهب عيار 22 و21 مع المصنعية، والسبيكة والأونصة للاستثمار، وأسماء الوقود خصوصي وممتاز وسوبر، والعملة الدرهم والفلس." },
  KW: { goldCoin: "السبيكة والأونصة", bar: "السبيكة", karatMain: 22, making: "المصنعية", fuel: "بنزين ممتاز وخصوصي وألترا والديزل", currencyLocal: "الدينار الكويتي والفلس", note: "في الكويت يُتداول الذهب عيار 22 و21 بالمصنعية، والسبيكة للادخار، وأسماء الوقود ممتاز وخصوصي وألترا، والعملة الدينار والفلس." },
  QA: { goldCoin: "السبيكة والأونصة", bar: "السبيكة", karatMain: 22, making: "المصنعية", fuel: "بنزين ممتاز وسوبر والديزل", currencyLocal: "الريال القطري والدرهم", note: "في قطر يُسأل عن الذهب عيار 22 و21 مع المصنعية والسبيكة، وأسماء الوقود ممتاز وسوبر، والعملة الريال والدرهم." },
  BH: { goldCoin: "السبيكة والأونصة", bar: "السبيكة", karatMain: 22, making: "المصنعية", fuel: "بنزين ممتاز وسوبر والديزل", currencyLocal: "الدينار البحريني والفلس", note: "في البحرين يُتداول الذهب عيار 22 و21 بالمصنعية والسبيكة، والعملة الدينار والفلس." },
  OM: { goldCoin: "السبيكة والأونصة", bar: "السبيكة", karatMain: 22, making: "المصنعية", fuel: "بنزين عادي وممتاز والديزل", currencyLocal: "الريال العماني والبيسة", note: "في عُمان يُسأل عن الذهب عيار 22 و21 مع المصنعية والسبيكة، وأسماء الوقود عادي وممتاز، والعملة الريال والبيسة." },
  MA: { goldCoin: "السبيكة واللويز", bar: "السبيكة", karatMain: 18, making: "المصنعية", fuel: "البنزين الممتاز والغازوال", currencyLocal: "الدرهم المغربي والسنتيم", note: "في المغرب العيار السائد 18، ويُسأل عن السبيكة واللويز، وأسماء الوقود البنزين الممتاز والغازوال، والعملة الدرهم والسنتيم." },
  IQ: { goldCoin: "المثقال والسبيكة", bar: "السبيكة", karatMain: 21, making: "الأجور (المصنعية)", fuel: "البنزين المحسّن والعادي والكاز", currencyLocal: "الدينار العراقي والفلس", note: "في العراق يُسأل عن الذهب بالمثقال (5 جرامات) عيار 21 غالبًا وتسمى المصنعية الأجور، وأسماء الوقود البنزين المحسّن والعادي والكاز، والعملة الدينار والفلس." },
  JO: { goldCoin: "الليرة الذهب والأونصة", bar: "السبيكة", karatMain: 21, making: "المصنعية", fuel: "بنزين 90 و95 والديزل", currencyLocal: "الدينار الأردني والقرش", note: "في الأردن يُسأل عن الليرة الذهب وعيار 21 مع المصنعية، وأسماء الوقود بنزين 90 و95، والعملة الدينار والقرش." },
  LB: { goldCoin: "الليرة الذهب والأونصة", bar: "السبيكة", karatMain: 21, making: "المصنعية", fuel: "بنزين 95 و98 والمازوت", currencyLocal: "الليرة اللبنانية", note: "في لبنان يُسأل عن الليرة الذهب وعيار 21 مع المصنعية، وأسماء الوقود بنزين 95 و98 والمازوت، والعملة الليرة اللبنانية." },
  SY: { goldCoin: "الليرة الذهب والأونصة", bar: "السبيكة", karatMain: 21, making: "المصنعية (الأجرة)", fuel: "البنزين والمازوت", currencyLocal: "الليرة السورية والقرش", note: "في سوريا يُسأل عن الليرة الذهب وعيار 21 وتسمى المصنعية الأجرة، والعملة الليرة والقرش." },
  DZ: { goldCoin: "السبيكة واللويز", bar: "السبيكة", karatMain: 18, making: "المصنعية", fuel: "البنزين الممتاز والعادي والمازوت", currencyLocal: "الدينار الجزائري والسنتيم", note: "في الجزائر العيار السائد 18 ويُسأل عن السبيكة واللويز، والعملة الدينار والسنتيم." },
  TN: { goldCoin: "السبيكة", bar: "السبيكة", karatMain: 18, making: "المصنعية", fuel: "البنزين الخالي من الرصاص والغازوال", currencyLocal: "الدينار التونسي والمليم", note: "في تونس العيار السائد 18، والعملة الدينار والمليم، وأسماء الوقود البنزين الخالي من الرصاص والغازوال." },
  LY: { goldCoin: "السبيكة", bar: "السبيكة", karatMain: 21, making: "المصنعية", fuel: "البنزين والديزل (النافطة)", currencyLocal: "الدينار الليبي والدرهم", note: "في ليبيا يُسأل عن الذهب عيار 21 مع المصنعية والسبيكة، ويسمى الديزل النافطة، والعملة الدينار والدرهم." },
  YE: { goldCoin: "الجنيه الذهب والسبيكة", bar: "السبيكة", karatMain: 21, making: "المصنعية", fuel: "البترول والديزل", currencyLocal: "الريال اليمني والفلس", note: "في اليمن يُسأل عن الجنيه الذهب وعيار 21 مع المصنعية، والعملة الريال والفلس." },
  PS: { goldCoin: "الليرة الذهب والأونصة", bar: "السبيكة", karatMain: 21, making: "المصنعية", fuel: "بنزين 95 و98 والسولار", currencyLocal: "الشيكل والأغورة", note: "في فلسطين يُسأل عن الليرة الذهب وعيار 21 مع المصنعية، والعملة الشيكل والأغورة." },
  SD: { goldCoin: "الجنيه الذهب والسبيكة", bar: "السبيكة", karatMain: 21, making: "المصنعية", fuel: "البنزين والجازولين", currencyLocal: "الجنيه السوداني والقرش", note: "في السودان يُسأل عن الجنيه الذهب وعيار 21 مع المصنعية، ويسمى الديزل الجازولين، والعملة الجنيه والقرش." },
};
export const arLocalTerms = (cc: string): ArLocalTerms | undefined =>
  Object.hasOwn(AR_LOCAL_TERMS, cc) ? AR_LOCAL_TERMS[cc] : undefined;
/** Gold-page title suffix in local vocabulary (ar only); "" when none. */
export const arGoldTitleSuffix = (cc: string): string => {
  const t = arLocalTerms(cc);
  if (!t) return "";
  const coin = cc === "EG" || cc === "YE" || cc === "SD" ? "الجنيه الذهب"
    : ["JO", "LB", "SY", "PS"].includes(cc) ? "الليرة الذهب"
    : cc === "IQ" ? "المثقال"
    : ["MA", "DZ"].includes(cc) ? "اللويز والسبيكة"
    : "السبيكة والأونصة";
  return ` | ${coin} وعيار ${t.karatMain}`;
};
/** Local-terms FAQ pair for ar asset pages; null outside the pack. */
export const arLocalFaq = (cc: string, countryAr: string, slug: string): [string, string] | null => {
  const t = arLocalTerms(cc);
  if (!t) return null;
  if (slug === "gold")
    return [`ما المصطلحات المحلية للذهب في ${countryAr}؟`, `${t.note} ويُباع الذهب القديم للمحلات باسم الكسر (المستعمل). الأسعار المعروضة هنا قبل ${t.making} ما لم يُذكر خلاف ذلك.`];
  if (slug === "gasoline" || slug === "diesel" || slug === "heating-oil")
    return [`ما أسماء الوقود المحلية في ${countryAr}؟`, `تُباع أنواع الوقود في ${countryAr} بأسماء ${t.fuel}. ${t.note}`];
  return null;
};
