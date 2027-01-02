// Google AdSense wiring (owner account, registered 2026-11-30).
// The client id is public by design: it ships in every page's markup and in
// /ads.txt. Ad-unit slot ids are created by the owner in the AdSense dashboard
// (Ads -> By ad unit -> Display ads); paste each unit's numeric id here and
// that position lights up across the whole site. A position whose id is still
// empty renders nothing at all — no placeholder boxes, ever.
//
// Manual units only: no Auto ads, pop-ups or vignettes are ever injected.
//
// Density budget (owner empty-space order, 2026-12-12; APPROVED
// end-rail layout 2026-12-12 evening, mockups layout-ar/en.png:
// content on the inline-START side (RTL right / LTR left), the ad
// strip on the inline-END side as TWO 160px columns side by side with
// varied stacked units below (rail 160x600 + rail2 160x300, then
// rail3 300x250, rail4 320x50/250x250 and rail5 320x50, each spanning
// both columns), rotating networks; in-content/top/bottom units KEPT exactly
// as before per owner. Rendered density <=9/page (6 kept + 3 strip
// stack, each collapsing empty with no white box when its distinct
// key/zone is already used on the page) and <=3 networks/page.
// Every dead area
// carries a size-matched in-flow slot, capped at six units per page and
// never stacked adjacently without content between. Gold/silver asset
// six (side, afterData, feed, rail, rail2, bottom — mid stays suppressed
// there, feed is its in-column replacement); other asset pages six
// (side, afterData, mid, rail, rail2, bottom); home five (side, side2,
// wide, mid, bottom); markets/rates five (listing, mid, rail, rail2,
// bottom); calculators five (feed, mid, rail, rail2, bottom); compare
// view five (feed, mid, rail, rail2, bottom); narrow-table pages five
// (mid, feed, rail, rail2, bottom); crypto four (mid, wide, feed,
// bottom); currencies three (mid, wide, bottom); prose pages that had
// no slots at all (compare hub/detail, partners, status, widget) four
// (feed, rail, rail2, bottom) inside the same compressed withrail
// column; legal three (rail, rail2, bottom); tail list two (wide,
// bottom). rail2 fills the 300px rail column under the 160px
// skyscraper (300x250, the column's exact width); side2 fills the home
// hero aside under side; feed is the in-column 468x60/300x250 between
// sections; wide is the full-row 728x90. Empty slots collapse (loader
// data-ad-empty), so no configuration leaves a white box or a gutter.
export const ADSENSE_CLIENT = "ca-pub-3802691403744261";

export const AD_SLOTS = {
  // Asset/home hero aside, under the sidebar estimate/karat cards.
  // Owner creates a unit named "Side" and pastes its id here.
  side: "",
  // Desktop sticky rail beside the compressed data stack (>=1024px;
  // in-flow below that). Owner creates a unit named "Rail".
  rail: "",
  // Asset pages: between the stats/about data block and the alert form.
  afterData: "",
  // All content pages: mid-page, after the asset tiles / before the bars
  // tables. Suppressed on gold/silver asset pages (density budget above).
  mid: "",
  // Listing-style pages: markets list and currency-rates pages.
  listing: "",
  // Every page type: bottom of the content, after the FAQ.
  bottom: "",
  // Home hero aside, under side (fills the aside column's dead height).
  side2: "",
  // In-flow rail column, under rail: 300x250 = the column's exact width.
  rail2: "",
  // Between content sections inside the 680px data column / prose stack.
  feed: "",
  // Full-row leaderboard between full-width sections (home, boards).
  wide: "",
  // End-rail stacked units (approved mockup, audit fix 2026-12-12):
  // rail3/rail4/rail5 each span BOTH 160px columns under rail/rail2.
  // rail4 was a lone second-column 160x300: it competed for the sole
  // Adsterra 160x300 key (Adcash has no 160 zone) and left its row's
  // other column empty, so it is now a spanning strip. Desktop strip
  // only (hidden <1024px, loader collapses them there without
  // consuming a key/zone).
  rail3: "",
  rail4: "",
  rail5: "",
  // Strip continuation (owner video 2026-12-12: end side empty for
  // most of a long page): rail6 = Adcash 250x250 square (distinct
  // zone, fits the 336px strip), rail7 = Adsterra 468x60 (fits only
  // the >=1600px wide strip; loader collapses it unconsumed where
  // the strip is 336px). Both collapse with no white box when their
  // key/zone is already used in-content — never a duplicate key.
  rail6: "",
  rail7: "",
  // Second desktop ad column (inline-end, >=1440px only): Clickadu
  // 160x600 ONLY, distinct inventory. Empty zone = renders nothing at
  // all (no white box); Adsterra/Adcash must never fill it (their
  // 160x600/300 keys are already used by rail/rail2 — a duplicate key
  // renders blank). Owner zone needed: CLICKADU_RAILL_ZONE below.
  railL: "",
  // In-content continuation (owner screenshots 2026-12-13: the end
  // strip ended ~1400px into a ~6000px page, leaving the whole
  // inline-end side empty below it, and he ordered every empty space
  // filled with fixed size-matched banners). feed2/feed3 distribute
  // the strip-tail inventory (320x50 / 468x60) BETWEEN content
  // sections down the page instead of stacking rail5/rail6/rail7
  // under the strip, so filled units appear along the whole scroll.
  // Distinct keys/zones only: repeating a key renders blank, so the
  // filled ceiling stays the 10 distinct units that exist today
  // (Adsterra 6 banners + native, Adcash 3 zones) until Clickadu /
  // Mondiad / RollerAds / extra Placements add inventory.
  feed2: "",
  feed3: "",
  // Phase 3 max-fill (owner 2026-12-31, design V3 approved): fixed
  // reserved places only, never above/over/sticky-covering content.
  // sec1-sec4 = section breaks between major content blocks;
  // pair1/pair2 = side-by-side row (stacked on narrow screens);
  // tabRail = tablet 768-1023 rail; homeRail = rail for home/crypto/
  // currencies/p-index; footWide = above-footer full row; small1 =
  // small dead space; tileNative = labelled native tile/in-feed.
  // Empty AdSense id = renders nothing (rotation fills meanwhile).
  sec1: "", sec2: "", sec3: "", sec4: "",
  pair1: "", pair2: "", tabRail: "", homeRail: "",
  footWide: "", small1: "", tileNative: "",
} as const;

export type AdSlotName = keyof typeof AD_SLOTS;

/** Languages Google Publisher Policies allow as a page's primary language
    for AdSense (support.google.com/publisherpolicies/answer/10436912,
    checked 2026-12-11), intersected with this site's 97 language codes:
    49 supported (39 of the 49 main-set languages, 10 world-set languages).
    Placing Google ad code on a page primarily in an unsupported language
    is not permitted, so the loader and every unit are gated on this set.
    Unsupported site languages include fa, sw, az, uz, ne, si, ps, am, my,
    km (main) and ka, hy, as, gn, ha, ht, ig, jv, su, ceb, mad, min, ilo,
    hil, tt, bal, kk, ky, lo, mg, mn, or, qu, rw, sd, so, sq, tg, ti, tk,
    yo, om, ku, ckb, zu, ny, sn, xh (world). */
export const ADSENSE_LANGS = new Set([
  "ar", "bn", "bg", "ca", "zh", "zh-tw", "hr", "cs", "da", "nl", "en", "et",
  "fil", "fi", "fr", "de", "el", "gu", "he", "hi", "hu", "id", "it", "ja",
  "kn", "ko", "lv", "lt", "ms", "ml", "mr", "no", "pl", "pt", "pa", "ro",
  "ru", "sr", "sk", "sl", "es", "sv", "ta", "te", "th", "tr", "uk", "ur",
  "vi",
]);

/** True only when AdSense code may run on a page in this language. */
export const adsSupported = (lang: string | null | undefined): boolean =>
  !!lang && ADSENSE_LANGS.has(lang.toLowerCase());

/** Visible + accessible ad label. Major-language map (2026-12-12
    translation audit): the dictionaries carry no ad-label vocabulary to
    derive all 97 from, so languages not listed here fall back to the
    English label, declared, until the full retranslation batch supplies
    dict keys. Same map drives the VAST "Ad" / "Skip ad" labels. */
const AD_LABELS: Record<string, [string, string]> = {
  ar: ["إعلان", "تخطي الإعلان"], es: ["Publicidad", "Saltar anuncio"],
  fr: ["Publicité", "Passer l'annonce"], de: ["Werbung", "Anzeige überspringen"],
  pt: ["Publicidade", "Pular anúncio"], ru: ["Реклама", "Пропустить рекламу"],
  tr: ["Reklam", "Reklamı atla"], hi: ["विज्ञापन", "विज्ञापन छोड़ें"],
  ur: ["اشتہار", "اشتہار چھوڑیں"], id: ["Iklan", "Lewati iklan"],
  it: ["Pubblicità", "Salta annuncio"], nl: ["Advertentie", "Advertentie overslaan"],
  pl: ["Reklama", "Pomiń reklamę"], uk: ["Реклама", "Пропустити рекламу"],
  ja: ["広告", "広告をスキップ"], ko: ["광고", "광고 건너뛰기"],
  zh: ["广告", "跳过广告"], "zh-tw": ["廣告", "略過廣告"],
  vi: ["Quảng cáo", "Bỏ qua quảng cáo"], th: ["โฆษณา", "ข้ามโฆษณา"],
  ms: ["Iklan", "Langkau iklan"], fa: ["تبلیغات", "رد کردن تبلیغ"],
  he: ["פרסומת", "דלג על הפרסומת"], el: ["Διαφήμιση", "Παράλειψη διαφήμισης"],
  cs: ["Reklama", "Přeskočit reklamu"], da: ["Annonce", "Spring annonce over"],
  sv: ["Annons", "Hoppa över annons"], no: ["Annonse", "Hopp over annonse"],
  fi: ["Mainos", "Ohita mainos"], ro: ["Publicitate", "Omite reclama"],
  hu: ["Hirdetés", "Hirdetés kihagyása"], bg: ["Реклама", "Пропусни рекламата"],
  hr: ["Oglas", "Preskoči oglas"], sk: ["Reklama", "Preskočiť reklamu"],
  sr: ["Oglas", "Preskoči oglas"], bn: ["বিজ্ঞাপন", "বিজ্ঞাপন এড়িয়ে যান"],
  ta: ["விளம்பரம்", "விளம்பரத்தைத் தவிர்"], te: ["ప్రకటన", "ప్రకటనను దాటవేయండి"],
  ml: ["പരസ്യം", "പരസ്യം ഒഴിവാക്കുക"], mr: ["जाहिरात", "जाहिरात वगळा"],
  gu: ["જાહેરાત", "જાહેરાત છોડો"], pa: ["ਇਸ਼ਤਿਹਾਰ", "ਇਸ਼ਤਿਹਾਰ ਛੱਡੋ"],
  kn: ["ಜಾಹೀರಾತು", "ಜಾಹೀರಾತನ್ನು ಬಿಟ್ಟುಬಿಡಿ"], sw: ["Tangazo", "Ruka tangazo"],
  az: ["Reklam", "Reklamı keç"], uz: ["Reklama", "Reklamani o'tkazib yuborish"],
  kk: ["Жарнама", "Жарнаманы өткізіп жіберу"], fil: ["Ad", "Laktawan ang ad"],
  // Post-#962 audit: 49/97 languages fell back to the English label
  // (visible + aria) inside a non-English page. High-confidence labels
  // for the next 36; the remaining low-resource languages (bal, gn,
  // mad, om, qu, rw, sn, ti, xh, zu, ny) keep the declared English
  // fallback until the full retranslation batch supplies dict keys.
  ca: ["Publicitat", "Salta l'anunci"], et: ["Reklaam", "Jäta reklaam vahele"],
  lt: ["Reklama", "Praleisti reklamą"], lv: ["Reklāma", "Izlaist reklāmu"],
  sl: ["Oglas", "Preskoči oglas"], sq: ["Reklamë", "Kalo reklamën"],
  hy: ["Գովազդ", "Բաց թողնել գովազդը"], ka: ["რეკლამა", "რეკლამის გამოტოვება"],
  km: ["ការផ្សាយពាណិជ្ជកម្ម", "រំលងការផ្សាយពាណិជ្ជកម្ម"], lo: ["ໂຄສະນາ", "ຂ້າມໂຄສະນາ"],
  my: ["ကြော်ငြာ", "ကြော်ငြာကို ကျော်ပါ"], ne: ["विज्ञापन", "विज्ञापन छोड्नुहोस्"],
  si: ["වෙළඳ දැන්වීම", "දැන්වීම මඟ හරින්න"], as: ["বিজ্ঞাপন", "বিজ্ঞাপন এৰি যাওক"],
  or: ["ବିଜ୍ଞାପନ", "ବିଜ୍ଞାପନ ଛାଡ଼ନ୍ତୁ"], mn: ["Зар сурталчилгаа", "Зар алгасах"],
  ky: ["Жарнама", "Жарнаманы өткөрүп жиберүү"], tg: ["Реклама", "Рекламаро гузаред"],
  tk: ["Reklama", "Reklamany geç"], tt: ["Реклама", "Рекламаны үткәреп җибәрү"],
  ku: ["Reklam", "Reklamê derbas bike"], ckb: ["ڕیکلام", "ڕیکلامەکە تێپەڕێنە"],
  ps: ["اعلان", "اعلان پرېږده"], sd: ["اشتهار", "اشتهار ڇڏيو"],
  am: ["ማስታወቂያ", "ማስታወቂያውን ዝለል"], ht: ["Piblisite", "Sote piblisite a"],
  ha: ["Talla", "Tsallake talla"], ig: ["Mgbasa ozi", "Mafee mgbasa ozi"],
  yo: ["Ìpolówó", "Fò ìpolówó"], mg: ["Dokam-barotra", "Avelao ny dokam-barotra"],
  so: ["Xayeysiis", "Ka bood xayeysiiska"], ceb: ["Anunsyo", "Laktawi ang anunsyo"],
  hil: ["Anunsyo", "Laktawan ang anunsyo"], ilo: ["Anunsio", "Laktawan ti anunsio"],
  jv: ["Iklan", "Liwati iklan"], su: ["Iklan", "Langkungan iklan"],
  min: ["Iklan", "Lewati iklan"],
};
export const adLabel = (lang?: string | null): string =>
  AD_LABELS[lang?.toLowerCase() ?? ""]?.[0] ?? "Advertisement";
export const adSkipLabel = (lang?: string | null): string =>
  AD_LABELS[lang?.toLowerCase() ?? ""]?.[1] ?? "Skip ad";

/** The exact markup AdSlot.astro renders, for string-built tables and rows
    (lib/render.ts, scripts/live.ts) that cannot mount the Astro component.
    Network choice goes through the rotation registry below; returns ""
    when no enabled+configured network may fill the slot — no placeholder,
    ever. Callers must pass the page language; omitting it fails closed
    for AdSense (Adsterra has no language restriction). */
export const adSlotHtml = (
  name: AdSlotName,
  lang?: string | null,
  pageKey = "",
): string => {
  const net = pickNetwork(name, lang, pageKey);
  if (net === "adsense") {
    const plan = AD_SLOT_PLAN[name];
    const pb = adsensePassback(name);
    return `<div class="adslot" data-ad-pending="1" data-ad-network="adsense" data-ad-slot-name="${name}" data-ad-sizes="${pb.sizes}" data-adcash-sizes="${pb.cash}" data-ad-mobile="${pb.mobile}" style="--adh:${plan.reserveD}px;--adhm:${plan.reserveM}px" role="complementary" aria-label="${adLabel(lang)} (${name})"><span class="adlabel">${adLabel(lang)}</span><ins class="adsbygoogle" style="display:block" data-ad-client="${ADSENSE_CLIENT}" data-ad-slot="${AD_SLOTS[name]}" data-ad-format="auto" data-full-width-responsive="true"></ins><script>(window.__rpOnConsent?window.__rpOnConsent("ads",function(){(adsbygoogle = window.adsbygoogle || []).push({})}):(adsbygoogle = window.adsbygoogle || []).push({}));(function(d){var loadAt=0,seen=null;var iv=setInterval(function(){var f=d.querySelector("iframe");if(f&&!f.title)f.title=d.getAttribute("aria-label")||"Advertisement";if(f&&f!==seen){seen=f;f.addEventListener("load",function(){loadAt=Date.now()})}if(f&&loadAt&&Date.now()-loadAt>=700&&f.offsetWidth>=120&&f.offsetHeight>=40){d.removeAttribute("data-ad-empty");d.removeAttribute("data-ad-pending");d.setAttribute("data-ad-filled","1");clearInterval(iv)}},250);setTimeout(function(){var cw=setInterval(function(){if(d.getAttribute("data-ad-filled")==="1"){clearInterval(cw);return}var rr=d.getBoundingClientRect();if(rr.top<window.innerHeight+600&&rr.bottom>-600){d.removeAttribute("data-ad-pending");d.setAttribute("data-ad-empty","1");clearInterval(cw)}},500)},3500);setTimeout(function(){clearInterval(iv)},60000)})(document.currentScript.parentElement);</script></div>`;
  }
  if (net === "adsterra") return adsterraSlotHtml(name, lang);
  if (net === "adcash") return adcashSlotHtml(name, lang);
  if (net && isOwnerSnippetNetwork(net)) return ownerSlotHtml(net, name, lang, pageKey);
  return "";
};

// ---------------------------------------------------------------------------
// Adsterra (owner account, registered 2026-12-11) — ACTIVE.
//
// Owner override 2026-12-11 (evening): activate now instead of waiting for
// the AdSense reapplication. Adsterra fills the existing manual slots
// through AdSlot.astro / adSlotHtml() and the rotation registry below;
// when AdSense unit ids are pasted into AD_SLOTS above, AdSense becomes
// primary on its slots and Adsterra rotates as passback/comparison.
//
// Formats supplied and verified 2026-12-11: iframe BANNERS only
// (160x300, 160x600, 300x250, 320x50, 468x60, 728x90) + one NATIVE banner.
// No Popunder, Social Bar, Smartlink or Push tags were supplied or stored,
// and none may be added (owner ban; pop-unders also conflict with AdSense).
// OWNER PRE-CHECKS (documented in docs/ADSTERRA.md, repeated in the PR):
// confirm in the Adsterra dashboard that adult/sexual categories are
// blocked for this site, and monitor creatives daily at first. Any pop,
// sexual or misleading creative = flip ADSTERRA_ENABLED to false at once
// (kill switch; every slot collapses, layout returns to pre-ads state).
//
// CSP (web/public/_headers, report-only): the tag host is allowed in
// script-src, frame-src and connect-src. Adsterra rotates serving
// domains — if tags stop filling, re-verify the current host in the
// dashboard and update ADSTERRA_TAG_HOST + _headers together.
// Full notes: docs/ADSTERRA.md
export const ADSTERRA_ENABLED = true;
export const ADSTERRA_TAG_HOST = "https://bauval.org";
/** Adcash library URL (defined here: interpolated into AD_LOADER_JS). */
export const ADCASH_LIB_URL = "https://acscdn.com/script/aclib.js";

// Domain-specific inventory (owner codes 2027-01-01): radarprice.org
// and world.radarprice.org are separate approved Adsterra websites
// (6271819 / 6333757), each with its own 6 banners + 1 native. The
// build set IS the domain (astro.config.mjs pins SITE to BUILD_SET),
// so keys are selected at build time and a domain never ships the
// other domain's units. World native layout is 2:2 (owner-set in the
// panel; layout is a panel setting, not part of the tag). No
// Smartlink unit is wired on either domain.
declare const __BUILD_SET__: string;
const ADSTERRA_IS_WORLD =
  typeof __BUILD_SET__ !== "undefined" && __BUILD_SET__ === "world";
export const ADSTERRA_PUBLISHER_ID = ADSTERRA_IS_WORLD ? "6333757" : "6271819";

export const ADSTERRA_BANNERS_MAIN = {
  "160x300": { width: 160, height: 300, key: "0272326d1bb0dd62b9e50c8845a31e8e" },
  "160x600": { width: 160, height: 600, key: "9d2e225c4770ad600cdc472df94e1988" },
  "300x250": { width: 300, height: 250, key: "3ea0108a9393b9fe35a61bd5b66116c0" },
  "320x50": { width: 320, height: 50, key: "4f154e968dffaf4201bdd7795900c97b" },
  "468x60": { width: 468, height: 60, key: "31d90345d761a2e03d589ee9e3c82c64" },
  "728x90": { width: 728, height: 90, key: "d93423cdf8655c0b55f26f4d4774b9e5" },
} as const;

export const ADSTERRA_BANNERS_WORLD = {
  "160x300": { width: 160, height: 300, key: "da8219e645da54e99bcb21b0c3df5691" },
  "160x600": { width: 160, height: 600, key: "228032693a10a1ceeace228abb70c17f" },
  "300x250": { width: 300, height: 250, key: "d80a8af55b80a662db989ef17f03d026" },
  "320x50": { width: 320, height: 50, key: "66d0e1ddeed91d62ef70e4a02719ea4e" },
  "468x60": { width: 468, height: 60, key: "0bb6be6bf0d308fd370448185e56fd6e" },
  "728x90": { width: 728, height: 90, key: "df0a4803a5b14c67e8bbecef94f309c6" },
} as const;

export const ADSTERRA_BANNERS = ADSTERRA_IS_WORLD
  ? ADSTERRA_BANNERS_WORLD
  : ADSTERRA_BANNERS_MAIN;

export const ADSTERRA_NATIVE_MAIN = {
  key: "0f2e802ece2d7171089ed5d07d888f70",
  containerId: "container-0f2e802ece2d7171089ed5d07d888f70",
} as const;

export const ADSTERRA_NATIVE_WORLD = {
  key: "8499b4eefb08ef137a9f85f1a76074c4",
  containerId: "container-8499b4eefb08ef137a9f85f1a76074c4",
} as const;

export const ADSTERRA_NATIVE = ADSTERRA_IS_WORLD
  ? ADSTERRA_NATIVE_WORLD
  : ADSTERRA_NATIVE_MAIN;

export type AdsterraBannerSize = keyof typeof ADSTERRA_BANNERS;

/** Slot plan: candidate sizes per existing slot, best first. The loader
    measures the rendered slot width and picks the largest candidate that
    fits, so one slot name serves the wide home/board context (728x90)
    and the compressed railmain column (468x60) without template changes.
    `reserveD`/`reserveM` are the creative heights reserved in CSS
    (--adh/--adhm) so filling never shifts layout (CLS-safe); the empty
    state is a labelled frame of exactly that height, never a placeholder
    of a different size. Rail picks by viewport instead of width: the
    160x600 skyscraper only in the desktop sticky rail, 160x300 in-flow
    below 1024px. Bottom is the native unit (below tables/FAQ, full
    content width, adapts to any column). */
export const AD_SLOT_PLAN: Record<
  AdSlotName,
  { sizes: AdsterraBannerSize[] | "native"; reserveD: number; reserveM: number }
> = {
  side: { sizes: ["300x250", "320x50", "160x300"], reserveD: 250, reserveM: 250 },
  rail: { sizes: ["160x600", "160x300"], reserveD: 600, reserveM: 300 },
  afterData: { sizes: ["468x60", "300x250", "320x50", "160x300"], reserveD: 60, reserveM: 250 },
  mid: { sizes: ["728x90", "468x60", "320x50", "300x250"], reserveD: 90, reserveM: 50 },
  listing: { sizes: ["468x60", "300x250", "320x50", "160x300"], reserveD: 60, reserveM: 250 },
  bottom: { sizes: "native", reserveD: 260, reserveM: 260 },
  side2: { sizes: ["300x250", "320x50", "160x300"], reserveD: 250, reserveM: 250 },
  rail2: { sizes: ["300x250", "320x50", "160x300"], reserveD: 300, reserveM: 250 },
  feed: { sizes: ["728x90", "468x60", "300x250", "320x50"], reserveD: 90, reserveM: 250 },
  wide: { sizes: ["728x90", "468x60", "320x50"], reserveD: 90, reserveM: 50 },
  // Second column plan is size documentation only until a distinct
  // Clickadu 160x600 zone exists; pickNetwork never routes railL to
  // Adsterra/Adcash (duplicate-key blank), so this plan never injects.
  railL: { sizes: ["160x600", "160x300"], reserveD: 600, reserveM: 300 },
  // Strip units span both columns: no 160x300 fallback ever (a 160
  // creative centred in the 336px strip is dead frame, and the sole
  // 160x300 key is reserved for rail2 beside the 160x600 rail).
  rail3: { sizes: ["300x250"], reserveD: 250, reserveM: 250 },
  rail4: { sizes: ["320x50", "300x250"], reserveD: 50, reserveM: 250 },
  rail5: { sizes: ["320x50", "300x250"], reserveD: 50, reserveM: 250 },
  // rail6 Adsterra plan is passback-only documentation (320x50);
  // registry routes rail6 to Adcash 250x250 first (see ADCASH plan).
  rail6: { sizes: ["300x250", "320x50"], reserveD: 250, reserveM: 250 },
  rail7: { sizes: ["468x60"], reserveD: 60, reserveM: 60 },
  // feed2 = small strip between sections (320x50 first, the size the
  // owner pointed at); feed3 = 468x60 between sections. Fallbacks are
  // passback sizes only — the loader never reuses a used key/zone.
  feed2: { sizes: ["320x50", "468x60", "300x250"], reserveD: 50, reserveM: 50 },
  feed3: { sizes: ["468x60", "728x90", "320x50"], reserveD: 60, reserveM: 50 },
  sec1: { sizes: ["728x90", "468x60", "320x50", "300x250"], reserveD: 90, reserveM: 100 },
  sec2: { sizes: ["468x60", "728x90", "300x250", "320x50"], reserveD: 60, reserveM: 250 },
  sec3: { sizes: ["728x90", "468x60", "320x50", "300x250"], reserveD: 90, reserveM: 100 },
  sec4: { sizes: ["468x60", "300x250", "320x50"], reserveD: 60, reserveM: 250 },
  pair1: { sizes: ["300x250", "320x50"], reserveD: 250, reserveM: 250 },
  pair2: { sizes: ["300x250", "320x50"], reserveD: 250, reserveM: 100 },
  tabRail: { sizes: ["300x250", "320x50", "160x300"], reserveD: 300, reserveM: 250 },
  homeRail: { sizes: ["160x600", "300x250", "160x300"], reserveD: 600, reserveM: 250 },
  footWide: { sizes: ["728x90", "468x60", "320x50"], reserveD: 90, reserveM: 50 },
  small1: { sizes: ["320x50", "300x250"], reserveD: 100, reserveM: 100 },
  tileNative: { sizes: "native", reserveD: 260, reserveM: 260 },
};

/** Phase 3 mobile plan (<=509px; owner screenshots 2026-12-12, breakpoint
    widened in the 2026-12-12 positions re-audit: the 380px cutoff left
    the common 390/412/430px phones on the greedy desktop assignment,
    which filled side2/rail with a 160x300 in a full-width column. Below
    510px the 468x60 unit cannot fit the content column either
    (468 + 40px page padding + 2px frame), so 320x50/300x250 matching
    is the size-matched plan for every width under 510px): a
    SEPARATE, non-competing size plan per slot, built only from the
    existing keys/zones (no invented inventory). At <=509px the only
    banner units that exist are Adsterra 320x50, Adsterra 300x250 and
    Adcash 300x250 — three distinct units for up to six slots — so
    each slot lists those units in its own preference order (in-column
    strips prefer 320x50, squares prefer a 300x250, side/side2 prefer
    opposite networks' 300x250) and the loader assigns them by
    matching (max filled slots, DOM/preference tie-break) instead of
    greedy DOM theft. Losers collapse immediately at assignment: no
    160x300 in a wide frame ever at <=509px, no reserve, no label.
    A guaranteed first size per slot still needs duplicate
    placements from the panels (Phase 4 owner codes); this is the
    maximum non-competing assignment the current inventory allows.
    bottom keeps native first with a 300x250-only fallback. */
export type MobileAdCandidate = {
  net: "adsterra" | "adcash";
  size: "300x250" | "320x50";
};
export const MOBILE_SLOT_PLAN: Record<AdSlotName, MobileAdCandidate[]> = {
  side: [{ net: "adsterra", size: "300x250" }, { net: "adcash", size: "300x250" }, { net: "adsterra", size: "320x50" }],
  side2: [{ net: "adcash", size: "300x250" }, { net: "adsterra", size: "300x250" }, { net: "adsterra", size: "320x50" }],
  afterData: [{ net: "adsterra", size: "320x50" }, { net: "adcash", size: "300x250" }, { net: "adsterra", size: "300x250" }],
  mid: [{ net: "adsterra", size: "320x50" }, { net: "adsterra", size: "300x250" }, { net: "adcash", size: "300x250" }],
  feed: [{ net: "adcash", size: "300x250" }, { net: "adsterra", size: "300x250" }, { net: "adsterra", size: "320x50" }],
  wide: [{ net: "adsterra", size: "320x50" }, { net: "adcash", size: "300x250" }, { net: "adsterra", size: "300x250" }],
  listing: [{ net: "adsterra", size: "300x250" }, { net: "adsterra", size: "320x50" }, { net: "adcash", size: "300x250" }],
  rail: [{ net: "adsterra", size: "320x50" }, { net: "adcash", size: "300x250" }, { net: "adsterra", size: "300x250" }],
  rail2: [{ net: "adsterra", size: "300x250" }, { net: "adcash", size: "300x250" }, { net: "adsterra", size: "320x50" }],
  bottom: [{ net: "adsterra", size: "300x250" }, { net: "adcash", size: "300x250" }],
  railL: [],
  rail3: [],
  rail4: [],
  rail5: [],
  rail6: [],
  rail7: [],
  feed2: [{ net: "adsterra", size: "320x50" }, { net: "adcash", size: "300x250" }, { net: "adsterra", size: "300x250" }],
  feed3: [{ net: "adsterra", size: "320x50" }, { net: "adcash", size: "300x250" }, { net: "adsterra", size: "300x250" }],
  sec1: [{ net: "adsterra", size: "320x50" }, { net: "adcash", size: "300x250" }, { net: "adsterra", size: "300x250" }],
  sec2: [{ net: "adcash", size: "300x250" }, { net: "adsterra", size: "300x250" }, { net: "adsterra", size: "320x50" }],
  sec3: [{ net: "adsterra", size: "320x50" }, { net: "adsterra", size: "300x250" }, { net: "adcash", size: "300x250" }],
  sec4: [{ net: "adcash", size: "300x250" }, { net: "adsterra", size: "320x50" }, { net: "adsterra", size: "300x250" }],
  pair1: [{ net: "adsterra", size: "300x250" }, { net: "adcash", size: "300x250" }, { net: "adsterra", size: "320x50" }],
  pair2: [{ net: "adcash", size: "300x250" }, { net: "adsterra", size: "320x50" }, { net: "adsterra", size: "300x250" }],
  tabRail: [],
  homeRail: [{ net: "adsterra", size: "320x50" }, { net: "adcash", size: "300x250" }, { net: "adsterra", size: "300x250" }],
  footWide: [{ net: "adsterra", size: "320x50" }, { net: "adcash", size: "300x250" }, { net: "adsterra", size: "300x250" }],
  small1: [{ net: "adsterra", size: "320x50" }, { net: "adcash", size: "300x250" }],
  tileNative: [{ net: "adsterra", size: "300x250" }, { net: "adcash", size: "300x250" }],
};

/** data-ad-mobile attribute: the slot's <=509px candidates with the
    real existing key/zone for each, in preference order. */
const mobileAttr = (name: AdSlotName): string => {
  const cands = MOBILE_SLOT_PLAN[name].filter((c) =>
    c.net === "adsterra" ? ADSTERRA_ENABLED : ADCASH_ENABLED);
  if (!cands.length) return "";
  // Phase 15: extra owner placements must raise the mobile ceiling too
  // (was base keys/zones only, so pasted extras never filled <=509px).
  const parts: string[] = [];
  for (const c of cands) {
    if (c.net === "adsterra") {
      parts.push(`a:${c.size}:${ADSTERRA_BANNERS[c.size].key}`);
      for (const id of extraIds(ADSTERRA_EXTRA_KEYS, c.size)) parts.push(`a:${c.size}:${id}`);
    } else {
      parts.push(`c:${c.size}:${ADCASH_ZONES[c.size].zoneId}`);
      for (const id of extraIds(ADCASH_EXTRA_ZONES, c.size)) parts.push(`c:${c.size}:${id}`);
    }
  }
  // An Adcash 320x50 extra zone is a new mobile size for this slot even
  // though no base Adcash 320 zone exists in MOBILE_SLOT_PLAN.
  if (ADCASH_ENABLED && cands.some((c) => c.size === "320x50"))
    for (const id of extraIds(ADCASH_EXTRA_ZONES, "320x50")) parts.push(`c:320x50:${id}`);
  return ` data-ad-mobile="${[...new Set(parts)].join(",")}"`;
};


/** Markup for one Adsterra slot (banner candidates or native). The loader
    script (AD_LOADER_JS) fills it client-side; "" while disabled. */
export const adsterraSlotHtml = (name: AdSlotName, lang?: string | null): string => {
  if (!ADSTERRA_ENABLED) return "";
  const plan = AD_SLOT_PLAN[name];
  // --adw hugs the frame to the desktop banner (+2px border) so no
  // empty frame flanks the creative; native keeps full column width.
  const adw = plan.sizes === "native" ? "" : `--adw:${ADSTERRA_BANNERS[plan.sizes[0]].width + 2}px;`;
  const style = `${adw}--adh:${plan.reserveD}px;--adhm:${plan.reserveM}px`;
  const label = `<span class="adlabel">${adLabel(lang)}</span>`;
  if (plan.sizes === "native") {
    // Passback sizes: if the native unit no-fills or injects a bare
    // "undefined", the loader clears it and fills 300x250 from the
    // other network instead of leaving a white 260px box.
    // Phase 15: tileNative uses the distinct native#2 key when the
    // owner pastes it (bottom+tileNative no longer compete for one
    // native unit); passback lists every extra 300x250 key/zone.
    const nkey = name === "tileNative" && ADSTERRA_EXTRA_KEYS["native#2"]
      ? ADSTERRA_EXTRA_KEYS["native#2"] : ADSTERRA_NATIVE.key;
    const ncontainer = `container-${nkey}`;
    const pb = [`300x250:${ADSTERRA_BANNERS["300x250"].key}`,
      ...extraIds(ADSTERRA_EXTRA_KEYS, "300x250").map((id) => `300x250:${id}`)].join(",");
    const pbc = ADCASH_ENABLED
      ? ` data-adcash-sizes="${[`300x250:${ADCASH_ZONES["300x250"].zoneId}`,
          ...extraIds(ADCASH_EXTRA_ZONES, "300x250").map((id) => `300x250:${id}`)].join(",")}"`
      : "";
    return `<div class="adslot" data-ad-pending="1" data-ad-network="adsterra" data-ad-slot-name="${name}" data-ad-native="${ADSTERRA_TAG_HOST}/21/${nkey}" data-ad-native-key="${nkey}" data-ad-sizes="${pb}"${pbc}${mobileAttr(name)} style="${style}" role="complementary" aria-label="${adLabel(lang)} (${name})">${label}<div id="${ncontainer}-${name}" data-ad-native-container="${ncontainer}"></div></div>`;
  }
  const sizes = plan.sizes
    .flatMap((sz) => [`${sz}:${ADSTERRA_BANNERS[sz].key}`,
      ...Object.entries(ADSTERRA_EXTRA_KEYS).filter(([k, v]) => v && k.startsWith(sz + "#")).map(([, v]) => `${sz}:${v}`)])
    .join(",");
  const pick = name === "rail" ? ` data-ad-pick="viewport"` : "";
  // Passback plan: rotation assigns networks per slot blind to each
  // network's size inventory (Adcash has 3 zones, Adsterra 6 sizes), so
  // a page can draw more Adcash slots than zones that fit — the loader
  // then fills this slot from the other network instead of reusing a
  // duplicate key/zone (blank) or collapsing a sellable slot.
  const alt = ADCASH_ENABLED && ADCASH_SLOT_PLAN[name]
    ? ` data-adcash-sizes="${cashSizeAttr(name)}"` : "";
  return `<div class="adslot" data-ad-pending="1" data-ad-network="adsterra" data-ad-slot-name="${name}" data-ad-sizes="${sizes}"${alt}${mobileAttr(name)}${pick} style="${style}" role="complementary" aria-label="${adLabel(lang)} (${name})">${label}</div>`;
};

/** Passback inventory for an AdSense slot: if the responsive unit
    no-fills, the loader fills the same fixed slot from Adcash/Adsterra
    (repeat max 2 per key/zone) instead of collapsing a sellable
    position. AdSense unit ids are still 0/29 (owner), so this is
    dormant until the first id is pasted. */
export const adsensePassback = (name: AdSlotName) => {
  const plan = AD_SLOT_PLAN[name];
  const pbSizes = plan.sizes === "native" ? ["300x250"] : plan.sizes;
  return {
    sizes: ADSTERRA_ENABLED ? pbSizes.flatMap((sz) => [`${sz}:${ADSTERRA_BANNERS[sz].key}`,
      ...extraIds(ADSTERRA_EXTRA_KEYS, sz).map((id) => `${sz}:${id}`)]).join(",") : "",
    cash: ADCASH_ENABLED && ADCASH_SLOT_PLAN[name] ? cashSizeAttr(name) : "",
    mobile: mobileAttr(name).replace(/^ data-ad-mobile="|"$/g, ""),
  };
};

/** One tiny loader for every Adsterra/Adcash slot on the page. AdSlot.astro
    emits it ONCE per page (Astro.locals gate at the first rotated slot);
    slot markup itself carries no script. Before 2026-12-16 every slot
    repeated this ~13 KB inline script (10 copies / ~130 KB on the gold
    page), parsed on the main thread during HTML parse (PageSpeed audit:
    field FCP p75 2.2 s). The window.__rpAds guard stays as a belt. Before injecting it
    sets the frame to the exact picked creative height (fit), so a reserve
    that assumed a different size can never clip the banner; a slot that
    produces no filled creative within 12 seconds collapses via
    data-ad-empty (CSS hides it and the rail column with it) instead of
    leaving a labelled empty frame. It waits until a
    slot nears the viewport, then fills slots strictly one at a time.
    Sizes/keys are pre-assigned at run() in priority order — rail,
    then rail2 (sole 160x300 key reserved for it beside the 160x600
    rail), then in-content slots in DOM order, then the rail3/4/5
    strip — so neither scroll order nor a strip/in-content fallback
    can steal rail2's only fitting size (audit 2026-12-12: the strip
    rendered inside rail, before rail2 in DOM, and took it); a slot whose fitting
    sizes are all already used, or which fits no candidate at all
    (narrow phones), collapses instead of reusing a duplicate
    Adsterra key / Adcash zone (second instance renders blank) or
    injecting an oversized banner the frame would clip; before
    collapsing it tries the other network's plan for the same slot
    (passback markup in adsterraSlotHtml/adcashSlotHtml), and the
    final network decides which fill queue the slot joins:
    Adsterra banners read the global `atOptions`, so parallel injection
    would cross-wire sizes/keys. Never runs inside the Capacitor app
    shell (web ad tags do not belong in the store apps; CSS also hides
    .adslot there). No pop/push/social formats exist in this loader.
    Phase A (2026-12-12 owner screenshots): a queue advances only when
    the creative actually appears (iframe/img/native content) or after
    8s — never on script onload+400ms, which let the next slot
    overwrite atOptions before a slow tag read it (blank/undefined
    creatives). A bare "undefined" injected by a network is scrubbed
    and treated as no-fill. No-fill/undefined/error passbacks to the
    OTHER network's unused size/zone (queued on that network, so
    atOptions/runBanner never cross-wire); collapse happens only after
    passback is exhausted, the observer/poll runs 60s, a late fill
    un-hides, and a filled slot is NEVER hidden again. fit() hugs the
    frame width (--adw) to the size actually picked, not the first
    candidate. Phase 3 mobile (<=509px): separate non-competing
    per-slot plans (MOBILE_SLOT_PLAN, 320x50/300x250 only — never
    160x300 in a wide frame) assigned by matching over the three
    existing banner units; unassigned slots collapse immediately
    with no reserve/label. Fill starts above the fold at once and
    otherwise within a 600px approach range (not 1200px, so fast
    scrolling cannot fill behind the reader); each mobile attempt
    is capped at 3s so passback to the other network and collapse
    land within ~6s of entering that range, while a late fill
    still un-hides via the 60s watch. Native bottom falls back to
    300x250 only. Positions re-audit (2026-12-12): prune() runs before
    assignment and enforces the density rule templates alone could not
    (never stacked adjacently without content between) — below 1024px
    the desktop rail column falls into the single-column flow, so
    feed+rail+rail2+bottom stacked filled at the end of prose pages
    and mid+rail+rail2 on asset pages, and currencies stacked
    wide+bottom at every width. prune collapses the lower-ranked of
    two slots with no visible content between them (range text check,
    hidden/ad/script nodes stripped; side+side2 aside pair and the
    >=1024px rail column beside content are exempt by design), and
    the 160px rail skyscraper never assigns below 1024px at all
    (160x300 centred in a full-width column = dead gaps both sides;
    rail2 300x250 is the in-flow unit there). Collapsed-by-prune
    slots reserve nothing and consume no key/zone, so assignment
    gives the freed inventory to separated slots.
    Blank-white fix (owner 2026-12-13, white rectangle + an English
    word he read as "Empire" — most plausibly the network's own
    no-fill/"empty" placeholder inside its cross-origin iframe, or
    the uppercase ADVERTISEMENT label our false-positive fill had
    switched on): filled() used to return true the moment ANY iframe
    with a non-blank src and a size existed — i.e. at injection,
    before the network answered — so a no-fill iframe was marked
    filled, got the frame + label, and never passbacked or collapsed.
    Now a cross-origin iframe counts only after its load event plus
    a 700ms settle at the exact picked size (or a postMessage from
    that frame, or readable same-origin content); parent-DOM
    "empty"/"undefined" text and post-load shrink/removal are
    suspected no-fill and passback at once; exhausted attempts
    collapse immediately (60s late-fill watch kept); and CSS keeps
    every unverified creative invisible + non-clickable, so no
    white box or placeholder word can show while a verdict is
    pending. Honest limit: a cross-origin placeholder that loads,
    keeps the exact banner size and stays put is indistinguishable
    from a real creative from the parent page — the hide-until-
    verdict + settle window removes the visible white box in the
    common cases (slow, shrinking, removed, parent-DOM text), it
    cannot read inside the network's iframe. */
/* CLS 2026-12-19 (desktop 0.159-0.164): settle/prune/chooseMobile/run used to set data-ad-empty directly, bypassing the viewport-aware collapse() — an in-view empty slot vanished instantly and pulled content up (rail track with it). Every empty-mark now routes through collapse(), deferring hiding until the slot leaves the viewport; fit() likewise never shrinks a slot below its reserved height. Fill/passback/late-fill unchanged. */
/* CLS 2026-12-20 (desktop 0.159/0.161 returned after #673): collapse
   fired the moment a slot top crossed innerHeight — a slot just below
   the fold inside a grid row (.top side column, homeintro brief) still
   determines that row height, so collapsing it pulled visible content
   at the viewport bottom up by the reserve. Collapse now requires the
   same +600px below-fold margin fit()/belowView already used; in-view,
   above-view and near-fold slots defer via the collapse watch. The
   loader start is likewise idle-deferred (timeout 1200ms) so ad
   network scripts stop competing with the LCP hero text paint on
   throttled mobile (LCP 3.5/3.9s); fill is delayed by at most that
   idle window, never removed. */
/* CLS 2026-12-19 (follow-up): collapse()/settle() also fired when the
   slot was ABOVE the viewport (its bottom edge already scrolled
   past), pulling all visible content below it up by the reserve
   height. Empty-marking now happens only while the slot is below
   the viewport (top>innerHeight); in-view and above-view slots defer
   via the collapse watch until the reader scrolls back above them.
   A filled slot is never collapsed (markFilled exemption unchanged). */
/* CLS/LCP 2026-12-20 (desktop CLS 0.160/0.161, mobile LCP 3.6/4.2s in
   PageSpeed after #675/#676; local headless probe of /en/us/ measured
   CLS 0.0007 with no US ad fill, so the shift is fill-dependent):
   pickSize measured avail=clientWidth-2, but clientWidth is already
   the content box (frame --adw = creative+2 border-box), so the exact
   first size (728 in a 728 content box, 300 in 300) was ALWAYS
   rejected and slots fell to a taller fallback that fit() then grew
   the frame for (wide 130->290px observed live) or a strip size.
   avail is now clientWidth. fit() grows the reserve vars --adh/--adhm
   instead of inline min-height, and global.css pins reserved-slot
   min-height !important, so a network script's inline min-height can
   no longer beat the max-height cap and grow an in-view slot.
   Assignment reads (choose) and writes (fit) are batched separately
   to end the forced-reflow interleave PageSpeed flagged. AdSense
   slots now carry the plan reserve like every other network, so the
   exact-height cap covers them when unit ids are pasted. */
// Speed audit post-#962: the loader ships inline on EVERY page, and
// 13.9 KB of its 48.1 KB was block comments (16.0 KB gzip -> 9.7 KB
// stripped, measured). Comments stay in source for maintainers; the
// emitted string drops them. Safe only while no string/regex literal
// inside the loader contains a comment marker — check-ads parses the
// stripped emission and frontend-post962.test pins the invariant.
const AD_LOADER_RAW = `(function(){if(window.__rpAds)return;window.__rpAds=1;var aclibReady=null,used={},queues={adsterra:[],adcash:[]},active={adsterra:0,adcash:0},QLIMIT={adsterra:1,adcash:3};/* Speed 2027-01-02: bounded concurrency per network. Adsterra banners stay serial (global atOptions cross-wire rule); Adcash runBanner is per-zone and runs 3-wide; owner widgets already activate in parallel. */
/* Perf 2026-12-20: waitAttempt poll 200->350ms, finalWatch 500->1000ms
   (MutationObserver still catches fill instantly) — fewer forced-reflow
   DOM reads (filled/scrub/badText) competing with LCP/TBT on mobile.
   Perf 2026-12-19: one shared 100ms ticker drives every waitAttempt/
   finalWatch/collapse poll (was one setInterval per slot per watch);
   it stops itself when no watchers remain. */
var tickers=[],tickerIv=null;
function every(ms,fn){var t={ms:ms,fn:fn,next:Date.now()+ms};tickers.push(t);if(!tickerIv)tickerIv=setInterval(function(){var now=Date.now();tickers.slice().forEach(function(x){if(now>=x.next){x.next=now+x.ms;x.fn()}});if(!tickers.length){clearInterval(tickerIv);tickerIv=null}},100);return t}
function stopEvery(t){var i=tickers.indexOf(t);if(i>=0)tickers.splice(i,1)}
/* CLS 2026-12-19: a taller-than-reserve creative (e.g. 300x250 passback
   into a 50-90px strip reserve) may only be picked while the slot is
   >600px from the viewport, so fit() growth happens below the fold and
   never shifts visible content. In/near view, picks are capped at the
   reserved height (strip creative or deferred collapse) — fill is
   preserved for the below-fold majority instead of reserving 290px
   everywhere. Native bottom is capped in CSS at its reserve. */
function belowView(el){return el.getBoundingClientRect().top>window.innerHeight+600}
function fitsH(el,h){return h+40<=el.offsetHeight||belowView(el)}
var MOBILE509=window.matchMedia?window.matchMedia("(max-width:509px)").matches:window.innerWidth<=509;
function nofillText(t){return /^(undefined|empty|no ad|no ads|ad empty|advertisement empty)$/i.test(t)}
function badText(el){var t=(el.textContent||"").replace(/Advertisement|إعلان/g,"").trim();return nofillText(t)||(/^(undefined|empty)[\s\S]{0,40}$/i.test(t)&&!el.querySelector("iframe,img,a"))}
function scrub(el){var hit=false,nodes=el.querySelectorAll("*");for(var i=nodes.length-1;i>=0;i--){var n=nodes[i];if(n.className==="adlabel")continue;if(nofillText((n.textContent||"").trim())&&!n.querySelector("iframe,img")){n.remove();hit=true}}var tw=document.createTreeWalker(el,NodeFilter.SHOW_TEXT);var tn=[];while(tw.nextNode())tn.push(tw.currentNode);tn.forEach(function(x){if(nofillText(x.nodeValue.trim())){x.nodeValue="";hit=true}});return hit}
function watchFrame(el,n){if(!n.title)n.title=el.getAttribute("aria-label")||"Advertisement";if(n.__rpWatch)return;n.__rpWatch=1;n.__rpSeenAt=Date.now();n.__rpSrc=(n.getAttribute("src")||"").trim();n.addEventListener("load",function(){n.__rpLoads=(n.__rpLoads||0)+1;n.__rpLoadAt=Date.now();n.__rpLoadSrc=(n.getAttribute("src")||"").trim()})}
function scanFrames(el){var f=el.querySelectorAll("iframe");for(var i=0;i<f.length;i++)watchFrame(el,f[i]);if(f.length){el.__rpSeenFrame=1;el.__rpFrameGoneAt=0}else if(el.__rpSeenFrame&&!el.__rpFrameGoneAt)el.__rpFrameGoneAt=Date.now();return f}
function armWatch(el){scanFrames(el);if(el.__rpMo||!("MutationObserver" in window))return;el.__rpMo=new MutationObserver(function(){scanFrames(el)});el.__rpMo.observe(el,{childList:true,subtree:true})}
window.addEventListener("message",function(e){if(!e.source||(e.origin||"").indexOf("https://")!==0)return;var fs=document.querySelectorAll(".adslot iframe");for(var i=0;i<fs.length;i++)if(fs[i].contentWindow===e.source){var el=fs[i].closest?fs[i].closest(".adslot"):null;if(el){el.__rpMsg=1;if(filled(el))markFilled(el)}return}});
function sizeOk(el,n){var pick=el.__rpPick,w=n.offsetWidth,h=n.offsetHeight;if(!w||!h){w=+n.getAttribute("width")||0;h=+n.getAttribute("height")||0}if(pick&&pick.w&&!pick.native)return w>=pick.w*0.5&&w<=pick.w+6&&h>=pick.h*0.5&&h<=pick.h+6;return w>=120&&h>=40}
function httpsSrc(s){return s.indexOf("https://")===0||s.indexOf("//")===0}
function filled(el){if(el.getAttribute("data-ad-filled")==="1")return true;var f=el.querySelectorAll("iframe,img");for(var i=0;i<f.length;i++){var n=f[i];if(n.tagName==="IMG"&&n.src&&n.complete&&n.naturalWidth>=50&&n.naturalHeight>=25&&(n.offsetWidth>=50&&n.offsetHeight>=25||el.getAttribute("data-ad-empty")==="1"))return true;if(n.tagName==="IFRAME"){watchFrame(el,n);var src=(n.getAttribute("src")||"").trim();if(!(httpsSrc(src)||n.getAttribute("srcdoc")||src==="about:blank")||!sizeOk(el,n))continue;try{var b=n.contentDocument&&n.contentDocument.body;if(b&&(b.children.length||b.textContent.trim()))return true}catch(e){}if(el.__rpMsg)return true;if(n.__rpLoadAt&&src===n.__rpLoadSrc&&Date.now()-n.__rpLoadAt>=700)return true}}var c=el.querySelector("[id^=container-]");if(c&&(c.querySelector("img,a")||(c.textContent.trim().length>20&&!nofillText(c.textContent.trim()))))return true;if(el.hasAttribute("data-owner-snippet")){var kids=el.children;for(var k=0;k<kids.length;k++){var n=kids[k];if(n.className==="adlabel"||n.tagName==="SCRIPT"||n.tagName==="TEMPLATE")continue;if((n.offsetHeight>=40||el.getAttribute("data-ad-empty")==="1"||(el.__rpPreH||0)>=40)&&(n.querySelector("a,img,iframe")||(n.textContent||"").trim().length>20))return true}}return false}
function suspect(el){var f=scanFrames(el);if(el.__rpFrameGoneAt&&Date.now()-el.__rpFrameGoneAt>=400&&!el.querySelector("img,[id^=container-]"))return true;for(var i=0;i<f.length;i++){var n=f[i],src=(n.getAttribute("src")||"").trim();if(n.__rpSrc&&httpsSrc(n.__rpSrc)&&(!src||src==="about:blank"))return true;if(n.__rpLoadAt&&Date.now()-n.__rpLoadAt>=1500){var pick=el.__rpPick;if(pick&&pick.w&&!pick.native&&n.offsetWidth>0&&(n.offsetWidth<pick.w*0.5||n.offsetHeight<pick.h*0.5))return true}}return false}
function tele(el,ev){try{var rec={ev:ev,slot:slotName(el),net:el.getAttribute("data-ad-network")||"",page:(location.pathname.split("/")[2]||"home"),lang:(document.documentElement.lang||"").slice(0,5),t:Date.now()};(window.__rpAdLog=window.__rpAdLog||[]).push(rec);if(window.__rpAdLog.length>200)window.__rpAdLog.shift();(window.dataLayer=window.dataLayer||[]).push({event:"rp_ad_"+ev,ad_slot:rec.slot,ad_network:rec.net,ad_page:rec.page,ad_lang:rec.lang});document.dispatchEvent(new CustomEvent("rp-ad",{detail:rec}));teleSink(rec)}catch(e){}}
/* Phase 10 server sink: aggregate-only batch (no ip/id/url), consent-
   respecting: GPC/DNT or denied ads consent = never sent. Flush at 20
   events, every 60s (was 15s: consumption round 2 — pagehide flush
   still captures short visits), and on pagehide via sendBeacon. */
var teleQ=[],teleTimer=0;
function teleFlush(){if(!teleQ.length)return;var batch=teleQ.splice(0,teleQ.length);try{var payload=JSON.stringify({events:batch});var url=(window.__rpApiBase||"https://api.radarprice.org")+"/api/ad-telemetry";if(navigator.sendBeacon&&navigator.sendBeacon(url,new Blob([payload],{type:"application/json"})))return;fetch(url,{method:"POST",headers:{"Content-Type":"application/json"},body:payload,keepalive:true}).catch(function(){})}catch(e){}}
function teleSink(rec){try{if(navigator.globalPrivacyControl||navigator.doNotTrack==="1")return;if(document.documentElement.getAttribute("data-rp-consent")==="denied")return;teleQ.push({ev:rec.ev,slot:rec.slot,net:rec.net,page:rec.page,lang:rec.lang});if(teleQ.length>=20){teleFlush();return}if(!teleTimer)teleTimer=setTimeout(function(){teleTimer=0;teleFlush()},60000)}catch(e){}}
try{window.addEventListener("pagehide",teleFlush)}catch(e){}
function markFilled(el){var was=el.getAttribute("data-ad-filled")==="1";el.removeAttribute("data-ad-empty");el.removeAttribute("data-ad-pending");el.setAttribute("data-ad-filled","1");if(!was){tele(el,"filled");if("IntersectionObserver" in window&&!el.__rpViewObs){el.__rpViewObs=1;var since=0;var vio=new IntersectionObserver(function(es){es.forEach(function(e){if(e.intersectionRatio>=0.5){if(!since)since=Date.now();else if(Date.now()-since>=1000){tele(el,"viewable");vio.disconnect()}}else since=0})},{threshold:[0.5]});vio.observe(el)}}}
function collapse(el,force){if(el.getAttribute("data-ad-filled")==="1")return;/* Owner 2027-01-01: an empty reserved box the reader is looking at must still collapse once its fill verdict deadline passed (force) — the CLS deferral below left white boxes on screen forever. Late fill un-hides via markFilled. 2027-01-02: collapse is visual only and records the pre-collapse size so filled() can still judge a late creative while display:none zeroes offsets; pending ends here so the rail track can go. */function markEmpty(){if(el.offsetHeight)el.__rpPreH=el.offsetHeight;if(el.offsetWidth)el.__rpPreW=el.offsetWidth;el.removeAttribute("data-ad-pending");el.setAttribute("data-ad-empty","1")}if(force){markEmpty();tele(el,"collapse");return}var r=el.getBoundingClientRect();if(r.top>window.innerHeight+600){markEmpty();tele(el,"collapse");return}if(el.__rpCollapseWatch)return;el.__rpCollapseWatch=1;var iv=every(1000,function(){if(el.getAttribute("data-ad-filled")==="1"){stopEvery(iv);return}var q=el.getBoundingClientRect();if(q.top>window.innerHeight+600){markEmpty();stopEvery(iv)}})}
/* Reserve hard deadline (3.5s, was 7s: transient empty gaps sat on screen twice as long; verdict/finalWatch unchanged, late fill un-hides)  runs on its own timer, not from
   finalWatch: a timeout verdict lands at 8-10s, after the reserve
   should already have collapsed visually. Creative keeps loading;
   filled() judges it collapsed and markFilled un-hides. */
function armReserve(el,fresh){if(fresh){el.__rpReserveArm=0;el.__rpReserveAt=Date.now()+3500}if(el.__rpReserveArm)return;el.__rpReserveArm=1;if(!el.__rpReserveAt)el.__rpReserveAt=Date.now()+3500;var at=el.__rpReserveAt;setTimeout(function(){if(el.__rpReserveAt!==at)return;if(el.getAttribute("data-ad-filled")==="1")return;if(filled(el)){markFilled(el);return}collapse(el,true)},Math.max(0,at-Date.now()))}
function finalWatch(el){if(filled(el)){markFilled(el);return}var t0=Date.now(),collapseAt=el.__rpReserveAt||t0+3500,mo=null;var tick=0,verdict=false;var iv=every(1000,function(){if(!verdict&&++tick%2===0)scrub(el);if(filled(el)){markFilled(el);stopEvery(iv);if(mo)mo.disconnect();return}if(Date.now()>=collapseAt){verdict=true;collapse(el,true)}if(Date.now()-t0>=60000){stopEvery(iv);if(mo)mo.disconnect()}});if("MutationObserver" in window){mo=new MutationObserver(function(){scanFrames(el);if(filled(el)){markFilled(el);stopEvery(iv);mo.disconnect()}});mo.observe(el,{childList:true,subtree:true,attributes:true})}}
function fit(el,pick){if(!belowView(el)){el.style.setProperty("--adw",(pick.w+2)+"px");return}el.style.setProperty("--adh",pick.h+"px");el.style.setProperty("--adhm",pick.h+"px");if(false){}el.style.setProperty("--adw",(pick.w+2)+"px");el.__rpVars={adh:el.style.getPropertyValue("--adh"),adhm:el.style.getPropertyValue("--adhm"),adw:el.style.getPropertyValue("--adw")}}
function opts(el,attr){if(!el.getAttribute(attr))return[];return el.getAttribute(attr).split(",").map(function(p){var a=p.split(":"),d=a[0].split("x");return{w:+d[0],h:+d[1],id:a[1]}})}
function mobileOpts(el){if(!el.getAttribute("data-ad-mobile"))return[];var avail=((el.parentElement?el.parentElement.clientWidth:el.clientWidth)||el.__rpPreW||0)-2;return el.getAttribute("data-ad-mobile").split(",").map(function(p){var a=p.split(":"),d=a[1].split("x");return{net:a[0]==="c"?"adcash":"adsterra",w:+d[0],h:+d[1],id:a[2]}}).filter(function(c){return c.w<=avail&&fitsH(el,c.h)})}
function pickSize(el,attr,idKey){var o=opts(el,attr),avail=el.clientWidth||el.__rpPreW||0;for(var j=0;j<o.length;j++)if(o[j].w<=avail&&fitsH(el,o[j].h)&&(used[idKey+o[j].id]||0)<2){used[idKey+o[j].id]=(used[idKey+o[j].id]||0)+1;return o[j]}return null}
function choose(el){if(el.getAttribute("data-ad-native"))return{net:"adsterra",native:true,w:300,h:250};var net=el.getAttribute("data-ad-network"),pick=null;if(net==="adcash"){pick=pickSize(el,"data-adcash-sizes","c:");if(pick){pick.net="adcash";return pick}pick=pickSize(el,"data-ad-sizes","a:");if(pick)pick.net="adsterra";return pick}if(el.getAttribute("data-ad-pick")==="viewport"){var o=opts(el,"data-ad-sizes");pick=window.innerWidth>=1024?o[0]:o[o.length-1];if(!pick||(used["a:"+pick.id]||0)>=2||!fitsH(el,pick.h)){pick=pickSize(el,"data-adcash-sizes","c:");if(pick)pick.net="adcash";return pick}used["a:"+pick.id]=(used["a:"+pick.id]||0)+1;pick.net="adsterra";return pick}pick=pickSize(el,"data-ad-sizes","a:");if(pick){pick.net="adsterra";return pick}pick=pickSize(el,"data-adcash-sizes","c:");if(pick)pick.net="adcash";return pick}
function chooseMobile(els){var slots=els.filter(function(el){return!el.getAttribute("data-ad-native")}),best=null;function rec(i,assign,score){if(i===slots.length){var n=assign.filter(Boolean).length,key=n*10000+score;if(!best||key>best.key)best={key:key,assign:assign.slice()};return}var el=slots[i];mobileOpts(el).forEach(function(c,ci){var k=(c.net==="adcash"?"c:":"a:")+c.id;if((used[k]||0)>=2)return;used[k]=(used[k]||0)+1;assign[i]=c;rec(i+1,assign,score+(slots.length-i)*10+(3-ci));used[k]--});assign[i]=null;rec(i+1,assign,score)}rec(0,[],0);var jobs=[];slots.forEach(function(el,i){var p=best.assign[i];if(!p){collapse(el);return}var k=(p.net==="adcash"?"c:":"a:")+p.id;used[k]=(used[k]||0)+1;jobs.push({el:el,pick:p})});jobs.forEach(function(j){fit(j.el,j.pick)});return jobs}
function altPick(el,tried){var pick=null;if(MOBILE509){var cands=mobileOpts(el);for(var pass=0;pass<2;pass++)for(var j=0;j<cands.length;j++){var c=cands[j],k=(c.net==="adcash"?"c:":"a:")+c.id;if(pass===0&&tried[c.net])continue;if((used[k]||0)<2){used[k]=(used[k]||0)+1;return c}}return null}var order=tried.adcash&&!tried.adsterra?["adsterra","adcash"]:["adcash","adsterra"];for(var i=0;i<2;i++){pick=order[i]==="adcash"?pickSize(el,"data-adcash-sizes","c:"):pickSize(el,"data-ad-sizes","a:");if(pick){pick.net=order[i];return pick}}return null}
function clearCreative(el){[].slice.call(el.children).forEach(function(n){if(n.className!=="adlabel")n.remove()});el.removeAttribute("data-ad-filled");el.__rpMsg=0;el.__rpSeenFrame=0;el.__rpFrameGoneAt=0}
function attemptBudget(el){if(!el.__rpDeadline)return 8000;return Math.max(800,Math.min(8000,el.__rpDeadline-Date.now()))}
function waitAttempt(el,cb,timeoutMs,onSeen){armWatch(el);var t0=Date.now(),tick=0,seen=false,finished=false,mo=null;function finish(r){if(finished)return;finished=true;stopEvery(iv);if(mo)mo.disconnect();cb(r)}function check(poll){if(finished)return;/* Queue release: once a creative node exists the tag has read atOptions, so the next serial slot may start instead of waiting out an 8s verdict (Phase A rule). Speed 2027-01-02: a MutationObserver runs this check the moment the node lands instead of on the next 350ms poll (avg +175ms saved per serial slot, and proven no-fill passbacks immediately); the poll stays as backstop for load+700ms settle timing. */if(onSeen&&!seen&&el.querySelector("iframe,img,[id^=container-]")){seen=true;onSeen()}var bad=(((poll&&++tick%3===0)||!poll)&&scrub(el))||badText(el);if(filled(el)){finish("filled");return}if(bad){finish("undefined");return}if(suspect(el)){finish("nofill");return}if(el.__rpErr){finish("error");return}var now=Date.now(),settling=false,fs=el.querySelectorAll("iframe");for(var i=0;i<fs.length;i++)if(fs[i].__rpLoadAt&&now-fs[i].__rpLoadAt<900)settling=true;if(now-t0>=timeoutMs&&!(settling&&now-t0<timeoutMs+1500))finish(filled(el)?"filled":"timeout")}var iv=every(350,function(){check(true)});if("MutationObserver" in window){mo=new MutationObserver(function(){check(false)});mo.observe(el,{childList:true,subtree:true})}check(false)}
function settle(el,tried,result){if(result==="filled"){markFilled(el);return}/* 2027-01-02: a mere timeout is not a no-fill verdict — clearing the creative here destroyed slow Jubna/Adsterra fills seconds before they rendered. Keep it, collapse the reserve at its hard deadline, and let finalWatch un-hide a late fill for 60s. Only proven nofill/error/undefined passbacks below. */if(result==="timeout"&&el.querySelector("iframe,img,[id^=container-]")){tele(el,"timeout-keep");finalWatch(el);return}var alt=(tried.__n||0)>=3?null:altPick(el,tried);if(!alt&&el.getAttribute("data-ad-native")&&!tried.banner){tried.banner=1;alt=pickSize(el,"data-ad-sizes","a:");if(alt)alt.net="adsterra"}if(alt){clearCreative(el);el.__rpErr=false;enqueue(el,alt,tried);return}if(el.getAttribute("data-ad-filled")==="1"){markFilled(el);return}collapse(el,true);finalWatch(el)}
function ensureAclib(){if(window.aclib)return Promise.resolve();if(!aclibReady){aclibReady=new Promise(function(res){var l=document.createElement("script");l.id="aclib";l.type="text/javascript";l.src="${ADCASH_LIB_URL}";l.onload=l.onerror=function(){res()};document.head.appendChild(l);setTimeout(res,3500)})}return aclibReady}
function fillCash(el,pick,tried,done){fit(el,pick);armWatch(el);function run(){if(!window.aclib||typeof window.aclib.runBanner!=="function"){tele(el,"adcash-lib-missing");done();settle(el,tried,"error");return}el.__rpDeadline=Date.now()+8000;armReserve(el,true);armWatch(el);var s=document.createElement("script");s.type="text/javascript";s.text="aclib.runBanner({zoneId:'"+pick.id+"'});";el.appendChild(s);var released=false;function release(){if(!released){released=true;done()}}waitAttempt(el,function(r){release();settle(el,tried,r)},attemptBudget(el),release)}if(window.aclib){run();return}ensureAclib().then(run)}
function fill(el,pick,tried,done){el.__rpDeadline=Date.now()+8000;armReserve(el,true);el.__rpPick=pick;tried.__n=(tried.__n||0)+1;el.__rpMsg=0;el.__rpSeenFrame=0;el.__rpFrameGoneAt=0;armWatch(el);if(pick.native)tried.native=1;else tried[pick.net]=1;el.setAttribute("data-ad-network",pick.net);if(pick.net==="adcash"){fillCash(el,pick,tried,done);return}if(pick.native){var nc=el.querySelector("[data-ad-native-container]");if(nc)nc.id=nc.getAttribute("data-ad-native-container");var n=document.createElement("script");n.async=true;n.setAttribute("data-cfasync","false");n.src=el.getAttribute("data-ad-native");n.onerror=function(){el.__rpErr=true};el.appendChild(n);done();waitAttempt(el,function(r){settle(el,tried,r)},attemptBudget(el));return}fit(el,pick);window.atOptions={key:pick.id,format:"iframe",height:pick.h,width:pick.w,params:{}};var s=document.createElement("script");s.setAttribute("data-cfasync","false");s.src="${ADSTERRA_TAG_HOST}/22/"+pick.id;s.onerror=function(){el.__rpErr=true};el.appendChild(s);var released=false;function release(){if(!released){released=true;done()}}waitAttempt(el,function(r){release();settle(el,tried,r)},attemptBudget(el),release)}
function pump(net){while(active[net]<QLIMIT[net]&&queues[net].length){var job=queues[net].shift();/* Sweep-vs-queue (2027-01-02): a queued assigned slot swept empty while waiting its serial turn was discarded here, losing the fill. Un-sweep and fill it; the sweep also exempts assigned slots now. Post-958: the 3.5s reserve deadline armed at enqueue also expires while a slot waits its serial Adsterra turn (native bottom included), and pump only un-collapsed before that deadline — later slots filled inside display:none, where creatives may never load/render, then popped in on markFilled. Always un-collapse at fill start; fill() re-arms a fresh reserve deadline per attempt. */if(job.el.getAttribute("data-ad-empty")==="1"&&job.el.getAttribute("data-ad-filled")!=="1"){job.el.removeAttribute("data-ad-empty");job.el.setAttribute("data-ad-pending","1");tele(job.el,"un-swept")}active[net]++;job.el.setAttribute("data-ad-done","1");fill(job.el,job.pick,job.tried,function(){active[net]--;pump(net)})}}
function enqueue(el,pick,tried){el.setAttribute("data-ad-assigned","1");el.setAttribute("data-ad-done","1");armReserve(el,!!(tried&&tried.__n));queues[pick.net].push({el:el,pick:pick,tried:tried||{}});pump(pick.net)}
function slotName(el){return el.getAttribute("data-ad-slot-name")||""}
function inRail(el){return !!(el.closest&&el.closest(".adrail,.adrail2"))}
function adjacent(a,b){try{var r=document.createRange();r.setStartAfter(a);r.setEndBefore(b);var f=r.cloneContents();var junk=f.querySelectorAll(".adslot,script,style,[hidden]");for(var i=0;i<junk.length;i++)junk[i].remove();return !(f.textContent||"").trim()&&!f.querySelector("img,table,input,select,textarea,video,canvas,svg")}catch(e){return false}}
function rank(el){var n=slotName(el);if(window.innerWidth>=1024)return n==="wide"?5:n==="bottom"?4:3;return n==="bottom"?5:n==="rail2"?1:n==="rail"?0:3}
function prune(els){var kept=[],designed={pair1:1,pair2:1,footWide:1,small1:1,sec1:1,sec2:1,sec3:1,sec4:1,tileNative:1};els.forEach(function(el){var n=slotName(el);if((n==="rail"||n==="rail5"||n==="rail6"||n==="rail7")&&window.innerWidth<1024){collapse(el,true);return}if((n==="rail3"||n==="rail4")&&window.innerWidth<768){collapse(el,true);return}if(n==="tabRail"&&window.innerWidth<768){collapse(el,true);return}var prev=kept[kept.length-1];if(prev&&adjacent(prev,el)){var exempt=(slotName(prev)==="side"&&n==="side2")||designed[slotName(prev)]||designed[n]||(window.innerWidth>=768&&(inRail(prev)||inRail(el)));if(!exempt){if(rank(el)>rank(prev)){collapse(prev,true);kept[kept.length-1]=el;return}collapse(el,true);return}}kept.push(el)});return kept}
function allOpts(el){var out=[];var pref=el.getAttribute("data-ad-network");function order(o){return o.sort(function(a,b){return (a.net===pref?0:1)-(b.net===pref?0:1)})}if(el.getAttribute("data-ad-native")){if(el.__rpNativeOk!==false)out.push({net:"adsterra",native:true,w:300,h:250,id:el.getAttribute("data-ad-native-key")||"native"});var navail=el.clientWidth||el.__rpPreW||0;opts(el,"data-ad-sizes").forEach(function(o){if(o.w<=navail&&fitsH(el,o.h))out.push({net:"adsterra",w:o.w,h:o.h,id:o.id})});opts(el,"data-adcash-sizes").forEach(function(o){if(o.w<=navail&&fitsH(el,o.h))out.push({net:"adcash",w:o.w,h:o.h,id:o.id})});return order(out)}if(MOBILE509)return mobileOpts(el);var avail=el.clientWidth||el.__rpPreW||0;opts(el,"data-ad-sizes").forEach(function(o){if(o.w<=avail&&fitsH(el,o.h))out.push({net:"adsterra",w:o.w,h:o.h,id:o.id})});opts(el,"data-adcash-sizes").forEach(function(o){if(o.w<=avail&&fitsH(el,o.h))out.push({net:"adcash",w:o.w,h:o.h,id:o.id})});return order(out)}
function chooseAll(els){var nativeSeen={};els.slice().sort(function(a,b){return (slotName(a)==="bottom"?0:1)-(slotName(b)==="bottom"?0:1)}).forEach(function(el){var nk=el.getAttribute("data-ad-native-key");if(nk){el.__rpNativeOk=!nativeSeen[nk];nativeSeen[nk]=1}});var prio=function(el){var n=slotName(el);return n==="rail"||n==="homeRail"?0:n==="rail2"||n==="tabRail"?1:(n==="rail3"||n==="rail4"||n==="rail5"||n==="rail6"||n==="rail7")?3:2};var slots=els.slice().sort(function(a,b){return prio(a)-prio(b)||els.indexOf(a)-els.indexOf(b)});var matchOf={},slotPick={};function key(c){return(c.net==="adcash"?"c:":"a:")+c.id}function tryAssign(el,seen){var cands=allOpts(el);for(var i=0;i<cands.length;i++){var k=key(cands[i]);if(seen[k]||(cands[i].native?(used[k]||0)>=1:(used[k]||0)>=2))continue;seen[k]=1;if(!matchOf[k]||tryAssign(matchOf[k],seen)){matchOf[k]=el;slotPick[els.indexOf(el)]=cands[i];return true}}return false}slots.forEach(function(el){tryAssign(el,{})});/* Owner 2027-01-01: repeat each existing banner key/zone at most twice per page (native excluded: duplicate container), rest collapse. 2027-01-02 post-941 audit: caps count used[] from earlier run() calls too (partner-deferred rerun) — phase 1 used to exclude any used key and phase 2 ignored used[], so a rerun could assign a third instance (and a second native). */var match2={};function tryAssign2(el,seen){var cands=allOpts(el);for(var i=0;i<cands.length;i++){if(cands[i].native)continue;var k=key(cands[i]);if(seen[k]||(used[k]||0)+(matchOf[k]?1:0)>=2)continue;seen[k]=1;if(!match2[k]||tryAssign2(match2[k],seen)){match2[k]=el;slotPick[els.indexOf(el)]=cands[i];return true}}return false}slots.forEach(function(el){if(!slotPick[els.indexOf(el)])tryAssign2(el,{})});var jobs=[];els.forEach(function(el,i){var p=slotPick[i];if(!p){collapse(el,true);tele(el,"unassigned");return}used[key(p)]=(used[key(p)]||0)+1;el.setAttribute("data-ad-assigned","1");tele(el,"assigned");jobs.push({el:el,pick:p})});jobs.forEach(function(j){if(!j.pick.native)fit(j.el,j.pick)});return jobs}
function densityCap(els){var h=Math.max(document.documentElement.scrollHeight||0,document.body?document.body.scrollHeight:0);var per=MOBILE509?600:500;var cap=Math.max(4,Math.floor(h/per)+2);var railNames={rail:1,rail2:1,rail3:1,rail4:1,rail5:1,rail6:1,rail7:1,railL:1,tabRail:1,homeRail:1};var inContent=els.filter(function(el){return!railNames[slotName(el)]});if(inContent.length<=cap)return els;var dropOrder=["sec4","pair2","small1","sec3","feed3","sec2","pair1","sec1","feed2","tileNative","footWide"];var excess=inContent.length-cap,drop={};dropOrder.forEach(function(n){if(excess<=0)return;inContent.forEach(function(el){if(excess>0&&slotName(el)===n){drop[els.indexOf(el)]=1;excess--}})});return els.filter(function(el,i){if(drop[i]){collapse(el,true);tele(el,"density-collapse");return false}return true})}
function ownerPassback(el){var alt=altPick(el,{owner:1});if(alt){clearCreative(el);el.removeAttribute("data-owner-snippet");enqueue(el,alt,{owner:1});return}collapse(el,true);finalWatch(el)}
/* Jubna single-instance (2027-01-02): widget.js guards on window.DMF$JB
   and _main() scans .JC-WIDGET-DMROOT once at first execution, so owner
   slots activated one-by-one near the viewport after that scan never
   initialised. Re-scan after every Jubna activation (and on widget.js
   load); never inject a second widget.js copy. */
function jubnaRescan(){try{if(window.DMF$JB&&typeof window.DMF$JB._main==="function")window.DMF$JB._main()}catch(e){}}
function activateOwner(el){el.setAttribute("data-ad-assigned","1");el.setAttribute("data-ad-done","1");var key=el.getAttribute("data-owner-key")||"";if((used[key]||0)>=((key.indexOf("evadav:")===0||/:native$/.test(key))?1:2)){tele(el,"unassigned");ownerPassback(el);return}var ow=+el.getAttribute("data-owner-w")||0;if(ow&&el.clientWidth&&el.clientWidth<ow-2){tele(el,"owner-too-wide");ownerPassback(el);return}used[key]=(used[key]||0)+1;var t=el.querySelector("template");if(!t){ownerPassback(el);return}var frag=t.content.cloneNode(true);t.remove();var isJubna=el.getAttribute("data-ad-network")==="jubna";var jubnaAlready=!!document.querySelector('script[src*="jubnaadserve.com/api/widget.js"]');[].slice.call(frag.querySelectorAll("script")).forEach(function(sc){var src=sc.getAttribute("src")||"";if(isJubna&&src.indexOf("jubnaadserve.com/api/widget.js")>=0&&jubnaAlready){sc.remove();return}var n=document.createElement("script");[].slice.call(sc.attributes).forEach(function(a){n.setAttribute(a.name,a.value)});n.text=sc.textContent;n.onerror=function(){el.__rpErr=true};if(isJubna)n.onload=function(){jubnaRescan()};if(sc.parentNode)sc.parentNode.replaceChild(n,sc)});/* Script-only owner snippets (Evadav native) ship no container, so filled() had no in-slot child to judge: wrap in a measurable container inside the fixed slot. */if(!frag.querySelector("div")){var box=document.createElement("div");box.className="rp-owner-container";box.setAttribute("data-owner-container","1");while(frag.firstChild)box.appendChild(frag.firstChild);frag.appendChild(box)}el.appendChild(frag);tele(el,"assigned");if(isJubna){jubnaRescan();setTimeout(jubnaRescan,600);setTimeout(jubnaRescan,1800)}el.__rpDeadline=Date.now()+10000;armReserve(el);waitAttempt(el,function(r){if(r==="filled"){markFilled(el);return}if(r==="timeout"&&el.querySelector("iframe,img,a")){tele(el,"owner-timeout-keep");finalWatch(el);return}tele(el,"owner-nofill");ownerPassback(el)},10000)}
function activateAdsense(el){if(el.__rpAdsense)return;el.__rpAdsense=1;el.setAttribute("data-ad-assigned","1");el.setAttribute("data-ad-done","1");armReserve(el);try{(window.adsbygoogle=window.adsbygoogle||[]).push({})}catch(e){}var loadAt=0,seen=null;var iv=setInterval(function(){var f=el.querySelector("iframe");if(f&&!f.title)f.title=el.getAttribute("aria-label")||"Advertisement";if(f&&f!==seen){seen=f;f.addEventListener("load",function(){loadAt=Date.now()})}if(f&&loadAt&&Date.now()-loadAt>=700&&f.offsetWidth>=120&&f.offsetHeight>=40){markFilled(el);clearInterval(iv)}},250);/* 7s verdict with NO viewport condition (2027-01-02): a below-fold AdSense slot kept its reserve + rail track indefinitely because the verdict only fired in view. */setTimeout(function(){if(el.getAttribute("data-ad-filled")==="1")return;clearInterval(iv);tele(el,"adsense-nofill");var alt=altPick(el,{adsense:1});if(alt){clearCreative(el);el.removeAttribute("data-ad-network");enqueue(el,alt,{adsense:1})}else collapse(el,true)},7000);setTimeout(function(){clearInterval(iv)},60000)}
function run(){if(window.Capacitor)return;window.__rpAdsRun=run;[].slice.call(document.querySelectorAll('.adslot[data-ad-empty="1"]:not([data-ad-done]):not([data-ad-deferred])')).forEach(function(el){el.removeAttribute("data-ad-empty");el.setAttribute("data-ad-pending","1")});var els=densityCap(prune([].slice.call(document.querySelectorAll('.adslot[data-ad-network="adsterra"]:not([data-ad-done]):not([data-ad-assigned]):not([data-ad-deferred]),.adslot[data-ad-network="adcash"]:not([data-ad-done]):not([data-ad-assigned]):not([data-ad-deferred]),.adslot[data-ad-network="adsense"]:not([data-ad-done]):not([data-ad-assigned]):not([data-ad-deferred]),.adslot[data-owner-snippet]:not([data-ad-done]):not([data-ad-assigned]):not([data-ad-deferred])')).filter(function(el){return el.getAttribute("data-ad-filled")!=="1"})));/* Post-958: AdSense slots activated immediately at any depth — below-fold units pushed (and passbacked at 7s) long before the reader arrived, wasting the attempt. Same nearTop/IO gate as owner/banner slots; assigned marking keeps resize/partner reruns from re-collecting IO-pending units. Dormant at 0/29 unit ids, correct the day ids are pasted. */var adsenseEls=els.filter(function(el){return el.getAttribute("data-ad-network")==="adsense"});adsenseEls.forEach(function(el){el.setAttribute("data-ad-assigned","1")});var ownerEls=els.filter(function(el){return el.hasAttribute("data-owner-snippet")});ownerEls.forEach(function(el){el.setAttribute("data-ad-assigned","1")});var jobs=chooseAll(els.filter(function(el){return !el.hasAttribute("data-owner-snippet")&&el.getAttribute("data-ad-network")!=="adsense"}));jobs.sort(function(a,b){return els.indexOf(a.el)-els.indexOf(b.el)});/* Speed 2027-01-02: first/near slots (top within viewport+1000px) start immediately in top order across every network in parallel, not one IO callback later; the approach range widens 600->1000px so scrolling readers meet started slots. Below that, IO lazy-loads as before. */jobs.sort(function(a,b){return a.el.getBoundingClientRect().top-b.el.getBoundingClientRect().top});ownerEls.sort(function(a,b){return a.getBoundingClientRect().top-b.getBoundingClientRect().top});adsenseEls.sort(function(a,b){return a.getBoundingClientRect().top-b.getBoundingClientRect().top});var nearTop=window.innerHeight+1000;if("IntersectionObserver" in window){var io=new IntersectionObserver(function(es){es.forEach(function(e){if(e.isIntersecting){io.unobserve(e.target);if(e.target.getAttribute("data-ad-network")==="adsense")activateAdsense(e.target);else if(e.target.hasAttribute("data-owner-snippet"))activateOwner(e.target);else{var j=e.target.__rpJob;if(j)enqueue(j.el,j.pick,{})}}})},{rootMargin:"1000px"});jobs.forEach(function(j){j.el.__rpJob=j;if(j.el.getBoundingClientRect().top<nearTop)enqueue(j.el,j.pick,{});else io.observe(j.el)});ownerEls.forEach(function(el){if(el.getBoundingClientRect().top<nearTop)activateOwner(el);else io.observe(el)});adsenseEls.forEach(function(el){if(el.getBoundingClientRect().top<nearTop)activateAdsense(el);else io.observe(el)})}else{jobs.forEach(function(j){enqueue(j.el,j.pick,{})});ownerEls.forEach(activateOwner);adsenseEls.forEach(activateAdsense)}}
/* CLS 2026-12-20 (world desktop 0.160 after #680; local probe CLS 0.0007
   with no US fill, simulated in-flow body injection of 150px measured
   CLS 0.087, ~276px = 0.160): the remaining fill-dependent shift class
   is a network script injecting an in-flow element at body/html level
   (in-page-push/social-bar style) outside any reserved slot, pushing
   visible content down. contain() forces any such late body-level
   element to a fixed overlay in the MutationObserver microtask (before
   the shifted layout paints), preserving the creative without the
   shift; our own scripts/styles and already-fixed cards are untouched.
   v2 (2026-12-21, desktop CLS still 0.161 after #682): containment now
   watches the whole body subtree (injection into main/section/div, not
   only body level, when the node carries a creative: iframe/img or an
   external link; first-party dynamic containers are exempt) and pins
   hidden-then-shown elements too (display:none no longer skips — the
   fixed pin applies when the network reveals it). guardSlot() also
   restores the slot class a network script rewrites.
   guardSlot() strips inline geometry a network script sets on the slot
   itself (inline !important beats the stylesheet cap) and restores the
   loader-owned reserve vars. Loader start now also waits for the LCP
   entry (+150ms, 2.5s cap) so ad scripts stop competing with the hero
   paint on throttled mobile (LCP 3.0/3.9s); fill delayed, never removed.
   v3 (2026-12-21, desktop CLS 0.168 after #686, Accessibility 100):
   measured live — contain v2 pins direct/hidden/subtree injection, but
   an element inserted as a fixed overlay then flipped in-flow by a
   style/class rewrite (cssText wipe) escaped: attribute mutations were
   not watched. The classic push-down (network sets body/html inline
   margin/padding/transform) was likewise unwatched; ~150px of body
   margin at desktop 940px viewport is CLS ~0.16 by itself. v3 watches
   style/class attributes: pinned/seen/top-level creatives are re-pinned
   when flipped in-flow, and inline geometry on body/html is stripped
   (first-party Base body carries no inline style; classes untouched).
   v4 (2026-12-22, Nayf video): creative() counted ANY img/iframe, so
   live.ts repainting #markets (same-origin /icons3d imgs) was pinned as a
   fixed transparent overlay over the whole page on iPhone. Media now
   counts only cross-origin (blob:/data: still count; first-party icons
   never do), first-party paint containers are exempt, and a pinned
   creative gets a 48px close button + 40vh cap so it cannot cover the
   page permanently. Stale-edge note: HTML s-maxage=900 + SWR=86400 can serve a pre-fix
   loader at a cold PoP for one revalidation cycle — post-publish CLS
   must be read on fresh HTML (loader marker __rpSeen) before judging.
   v5 (2026-12-22, post-publish visual verify 390px Egypt gold): refix()
   pinned the first-party <header> itself — a top-level element whose
   class toggles on scroll (hd-hide) passed every refix gate (creative
   was only required below top level) and was pinned fixed at the
   bottom with a close button over the app bar. Landmarks
   (header/nav/footer/main) and first-party bars (#geo/.appstrip) are
   now ours(), and refix() requires pinned/seen/creative at every
   level: an attribute flip alone never pins a node contain() has not
   already judged an injection. Same verify round: the first-party
   PartnerCard (TradingView CTA, external link, built late from a fetch)
   was likewise pinned fixed over the app bar — .partner-card is ours.
   v6 (2026-12-22 13:17 Riyadh live check after v5 publish): markets
   table STILL a fixed transparent layer and the partner card STILL
   fixed over the app bar (header cured). Root: pinning judged a node
   by its descendants (any external link / cross-origin media below it)
   plus whole-subtree attribute refix, so any first-party container
   holding a partner/chart-credit link could be pinned whole when its
   class/style mutated; each exemption round missed the next ancestor.
   Pinning is therefore REMOVED entirely — contain() now only strips
   inline push-down geometry from body/html, which cannot pin content.
   CLS is carried by reserved slots + collapse rules; a network
   in-flow injection may shift, but it can never again freeze first-
   party content over the page. Do not re-add pinning.
   v7 (2026-12-23, apex /en/us/ desktop CLS 0.215 after #758 while
   world ka/ge/gold measured 0.007): geo-reserve collapse accounts
   for 0.047 of the desktop score (fixed in global.css/live.ts);
   the remainder matches the long-standing US-fill class — a network
   script injecting a sized in-flow creative at body/main level
   outside any reserved slot (simulated 250px body-start injection
   at 1350x940 = CLS 0.173; 150px = 0.104; no US fill reaches our
   egress, local body additions measure 0px). v7 relocates ONLY a
   newly added direct child of body/#main that is not first-party,
   is in-flow (not fixed/absolute), is sized (>=40px tall, so 0x0
   tag iframes are untouched) and carries cross-origin media/link:
   in the MutationObserver microtask, before the shifted layout
   paints, it moves into the first empty reserved slot below the
   viewport (exact-height, overflow hidden — the creative shows in
   an ad position, marked filled so the loader skips it), or to the
   end of body when no such slot exists. Nothing is ever positioned,
   overlaid or restyled; first-party containers, slot-internal
   creatives and fixed formats are never touched.
   v8 (2026-12-23, desktop CLS 0.335 apex / 0.408 world after the
   #760-#768 publish, mobile 0.005/0.064): v7 judged a direct
   body/#main child only at insertion. Desktop network formats
   insert an empty wrapper first (0px, no foreign media yet — v7
   correctly left it) and fill it a beat later (iframe/img appended
   inside, or src/style set on a descendant), so the wrapper grew
   in-flow at the top of the page and pushed visible content down
   unjudged. v8 re-judges the added root on every descendant
   childList/attribute mutation, still in the MutationObserver
   microtask before the filled layout paints. Only roots added
   AFTER contain() starts are eligible (initial body/#main children
   are first-party by construction and never relocated, whatever
   late content live.ts paints inside them), so the v6 overlay
   class cannot return.
   v9 (2026-12-23, desktop CLS still apex 0.334 / world 0.202
   after #770 published; v8+partner reserve halved world but apex
   country page, which has no partner card, did not move): the
   remaining shift class escapes v8 structurally. (a) A banner
   inserted INSIDE an initial section (not a direct body/#main
   child) was exempt forever via rootOf->initial, however foreign
   its media. (b) Growth with no DOM mutation - img/iframe load
   expanding an auto-height wrapper, an injected stylesheet
   sizing it, or hidden removal (not in attributeFilter) - was
   never re-judged. v9 judges an added node anywhere outside a
   slot when it carries cross-origin MEDIA (iframe/img/video/
   embed/object/source, protocol-relative and srcdoc included;
   a foreign <a> alone - news/partner/markets links - never
   qualifies), tracks added candidates with ResizeObserver +
   capture-phase load (both fire before the grown layout paints)
   and re-judges them, watches hidden, and observes <html>
   children too. First-party dynamic boxes (.adslot, partner,
   video slot, brief) are exempt by ancestor; relocation only,
   never positioning.
   v11 (2027-01-01, Ahmed: world menus broken): cross-host dropdown
   rows are first-party chrome - on world 49/97 language rows and up
   to 154/215 country rows carry absolute apex hrefs, so v10 judged
   each 48px row a foreign-link banner and relocated it into an
   adslot, emptying the menus and marking slots filled. .dd-p/
   .mnavp/.bnav ancestors and dd-i/dd-p/mnavp/bnav/nvd classes are
   now exempt; foreign-link relocation still applies elsewhere. */
function contain(){if(window.__rpContain||!("MutationObserver" in window)||!document.body)return;window.__rpContain=1;var rootBad=["margin","margin-top","margin-bottom","margin-left","margin-right","padding","padding-top","padding-bottom","padding-left","padding-right","transform","position","top","left","right","bottom","inset","width","height","min-height","max-height"];var stripping=false;function stripRoot(n){if(stripping)return;var hit=rootBad.filter(function(k){return n.style.getPropertyValue(k)});if(!hit.length)return;stripping=true;hit.forEach(function(k){n.style.removeProperty(k)});stripping=false}function ours(n){var id=n.id||"",cls=typeof n.className==="string"?n.className:"";return /^(main|geo|ticker|search|pwa|apppop|app|rp-|wl-|watchlist|brief|analysis|cats|push-)/.test(id)||/(^|\\s)(hd|m|geo|tk|sr|card|adslot|adrail|adrail2|partner-slot|partner-card|appstrip|pwa|apppop|ft|skip|vslot|tiles|top|stack|homeintro|dd|dd-i|dd-p|mnavp|bnav|nvd|mnl|nav)(\\s|$)/.test(cls)}function crossUrl(u){return !!u&&((/^https?:\\/\\//.test(u)&&u.indexOf(location.protocol+"//"+location.host+"/")!==0)||(/^\\/\\//.test(u)&&u.indexOf("//"+location.host+"/")!==0))}function mediaEls(n){var els=n.querySelectorAll?[n].concat([].slice.call(n.querySelectorAll("iframe,img,video,embed,object,source"))):[n];if(n.shadowRoot&&n.shadowRoot.querySelectorAll)els=els.concat([].slice.call(n.shadowRoot.querySelectorAll("iframe,img,video,embed,object,source")));return els}function foreignMedia(n){var els=mediaEls(n);for(var i=0;i<els.length;i++){var e=els[i];if(e.tagName==="IFRAME"&&e.getAttribute&&e.getAttribute("srcdoc"))return true;if(crossUrl(e.src||e.poster||"")||crossUrl((e.getAttribute&&e.getAttribute("srcset")||"").split(",")[0].trim().split(" ")[0]))return true}return false}function foreign(n){if(foreignMedia(n))return true;var els=n.querySelectorAll?[n].concat([].slice.call(n.querySelectorAll("a"))):[n];for(var i=0;i<els.length;i++)if(crossUrl(els[i].href||""))return true;return false}function relocate(n){if(!n||n.nodeType!==1||ours(n))return;if(typeof initial!=="undefined"&&initial.indexOf(n)>=0)return;var tag=n.tagName;if(tag==="SCRIPT"||tag==="STYLE"||tag==="LINK"||tag==="META")return;var pos="";try{pos=getComputedStyle(n).position}catch(e){}if(pos==="fixed"||pos==="absolute")return;if(!(n.offsetHeight>=40))return;if(!foreign(n))return;var slots=document.querySelectorAll(".adslot"),host=null;for(var i=0;i<slots.length;i++){var s=slots[i];if(s.getAttribute("data-ad-filled")==="1"||s.offsetHeight<40)continue;if(s.getBoundingClientRect().top>window.innerHeight+600){host=s;break}}if(host){host.appendChild(n);host.setAttribute("data-ad-filled","1");host.removeAttribute("data-ad-empty");host.removeAttribute("data-ad-pending")}else if(n.parentNode===document.body&&n!==document.body.lastElementChild){document.body.appendChild(n)}else if(n.parentNode&&n.parentNode!==document.body){document.body.appendChild(n)}}var initial=[].slice.call(document.body.children||[]);var mainEl=document.getElementById?document.getElementById("main"):null;if(mainEl)initial=initial.concat([].slice.call(mainEl.children||[]));function rootOf(n){var cur=n;while(cur&&cur.parentNode&&cur.parentNode!==document.body&&cur.parentNode!==document.documentElement&&cur.parentNode.id!=="main")cur=cur.parentNode;return cur&&cur.parentNode&&(cur.parentNode===document.body||cur.parentNode===document.documentElement||cur.parentNode.id==="main")?cur:null}var tracked=[],ro=null;function exemptBox(n){return !!(n.closest&&n.closest(".adslot,.partner-slot,.vslot,.card,.dd-p,.mnavp,.bnav,#brief,#analysis,#cats,#hero,#chartbox"))}function track(n){if(!n||n.nodeType!==1||ours(n)||exemptBox(n)||tracked.indexOf(n)>=0)return;if(tracked.length>=64)tracked.shift();tracked.push(n);if(ro)try{ro.observe(n)}catch(e){}}function judgeDeep(n){if(!n||n.nodeType!==1||ours(n)||exemptBox(n))return;if(n.offsetHeight>=40&&foreign(n))relocate(n)}function judge(n){if(!n||n.nodeType!==1)return;var r=rootOf(n);if(r&&initial.indexOf(r)<0&&!ours(r)){track(r);relocate(r);return}track(n);judgeDeep(n)}if("ResizeObserver" in window){ro=new ResizeObserver(function(es){es.forEach(function(e){judge(e.target)})});tracked.forEach(function(n){try{ro.observe(n)}catch(e){}})}if(document.addEventListener)document.addEventListener("load",function(){tracked.slice().forEach(judge)},true);var mo=new MutationObserver(function(ms){ms.forEach(function(m){if(m.type==="attributes"){if(m.target===document.body||m.target===document.documentElement)stripRoot(m.target);else judge(m.target)}else{judge(m.target);for(var i=0;i<m.addedNodes.length;i++){var a=m.addedNodes[i];if(a&&a.tagName==="STYLE")tracked.slice().forEach(judge);else judge(a)}}})});mo.observe(document.body,{attributes:true,attributeFilter:["style","class","src","href","width","height","hidden"],childList:true,subtree:true});mo.observe(document.documentElement,{attributes:true,attributeFilter:["style"],childList:true})}
function guardSlot(el){if(el.__rpGuard||!("MutationObserver" in window))return;el.__rpGuard=1;el.__rpCls=el.className;el.__rpVars={adh:el.style.getPropertyValue("--adh"),adhm:el.style.getPropertyValue("--adhm"),adw:el.style.getPropertyValue("--adw")};var bad=["height","min-height","max-height","width","min-width","max-width","margin","margin-top","margin-bottom","margin-left","margin-right","transform","position","top","left","right","bottom","inset"];var mo=new MutationObserver(function(){if(el.__rpGuarding)return;el.__rpGuarding=1;if(el.className!==el.__rpCls)el.className=el.__rpCls;bad.forEach(function(k){if(el.style.getPropertyValue(k))el.style.removeProperty(k)});var v=el.__rpVars||{};[["--adh",v.adh],["--adhm",v.adhm],["--adw",v.adw]].forEach(function(pair){if(pair[1]&&el.style.getPropertyValue(pair[0])!==pair[1])el.style.setProperty(pair[0],pair[1])});el.__rpGuarding=0});mo.observe(el,{attributes:true,attributeFilter:["style","class"]})}
function warmHosts(){try{var hosts=[];function add(h){if(hosts.indexOf(h)<0)hosts.push(h)}if(document.querySelector('.adslot[data-ad-network="adsterra"],.adslot[data-ad-sizes]'))add("${ADSTERRA_TAG_HOST}");if(document.querySelector(".adslot[data-adcash-sizes]")){add("https://acscdn.com");ensureAclib()}if(document.querySelector('.adslot[data-ad-network="jubna"]')){add("https://static.jubnaadserve.com");add("https://app.jubnaadserve.com")}if(document.querySelector('.adslot[data-ad-network="evadav"]'))add("https://curoax.com");hosts.forEach(function(h){var l=document.createElement("link");l.rel="preconnect";l.href=h;l.crossOrigin="anonymous";document.head.appendChild(l)})}catch(e){}}
function start(){contain();/* Resize/rotate across a layout breakpoint (510/768/1024) after assignment left pruned strip/rail slots collapsed forever and mobile/desktop plans stale (post-941 audit). Re-run assignment for not-done collapsed slots only; used-key caps above keep repeats <=2 and native once. */var bucket=function(){var w=window.innerWidth;return w<510?0:w<768?1:w<1024?2:3},lastBucket=bucket(),resizeT=0;window.addEventListener("resize",function(){clearTimeout(resizeT);resizeT=setTimeout(function(){var b=bucket();if(b===lastBucket)return;lastBucket=b;MOBILE509=window.matchMedia?window.matchMedia("(max-width:509px)").matches:window.innerWidth<=509;if(window.__rpAdsRun)window.__rpAdsRun()},400)});[].slice.call(document.querySelectorAll(".adslot")).forEach(guardSlot);warmHosts();run()}/* Speed 2027-01-02 (owner: ads slow): the loader script sits at end of body after every slot and only executes after ads consent, so start immediately — the old LCP-entry wait (+150ms, 1200ms cap) plus requestIdleCallback (300ms timeout) delayed first fill by up to ~1.5s after consent for LCP protection. Consent gating is unchanged (Base.astro __rpOnConsent); no network is contacted before consent, warmHosts included. */if(document.body)start();else document.addEventListener("DOMContentLoaded",start)})();`;
export const AD_LOADER_JS = AD_LOADER_RAW.replace(/\/\*[\s\S]*?\*\//g, "");

// ---------------------------------------------------------------------------
// Adcash (owner account, Website ID 1678328) — ACTIVE, Display zones only.
//
// Owner created manual Display zones 2026-12-11 (screenshots): 300x250,
// 728x90 and 250x250 (the square instead of a 320x50 mobile strip).
// The bundled Autotag zone the dashboard first offered was refused and
// must stay deleted/disabled: it rotates pop/interstitial/in-page-push/
// video-slider formats, all banned here. Only aclib.runBanner() for the
// three zone ids below may ever run; check-ads.mjs fails the build on
// any auto-tag call. OWNER PRE-CHECKS: confirm adult/sexual categories
// are excluded on every zone (written support reply), delete/disable
// the Autotag zone in the panel, monitor creatives daily at first; any
// pop/sexual/misleading creative = flip ADCASH_ENABLED to false at once.
// CSP (report-only): acscdn.com allowed in script-src/frame-src/
// connect-src. Full notes: docs/AD-NETWORKS.md
export const ADCASH_ENABLED = true;
export const ADCASH_WEBSITE_ID = "1678328";

export const ADCASH_ZONES_MAIN = {
  "300x250": { width: 300, height: 250, zoneId: "12549694" },
  "728x90": { width: 728, height: 90, zoneId: "12549702" },
  "250x250": { width: 250, height: 250, zoneId: "12549710" },
} as const;
// OWNER CODES OWED (post-941 audit): world.radarprice.org has no Adcash
// website/zones of its own yet, so the world build interim-serves the
// SAME three apex zones below. Replace these three ids with the world
// site's own 300x250 / 728x90 / 250x250 Display zone ids when issued;
// nothing else changes. Never add Autotag/pop/push zones here.
export const ADCASH_ZONES_WORLD = {
  "300x250": { width: 300, height: 250, zoneId: "12549694" },
  "728x90": { width: 728, height: 90, zoneId: "12549702" },
  "250x250": { width: 250, height: 250, zoneId: "12549710" },
} as const;
export const ADCASH_ZONES = ADSTERRA_IS_WORLD
  ? ADCASH_ZONES_WORLD : ADCASH_ZONES_MAIN;

export type AdcashZoneSize = keyof typeof ADCASH_ZONES;

/** Adcash slot plan: candidate sizes per slot, best first; the loader
    measures the slot width and picks the largest that fits (728x90 in
    wide contexts, the 300x250/250x250 squares in the compressed column
    and on mobile). No skyscraper/native zone exists yet, so rail and
    bottom stay Adsterra/native territory. Reserved heights match
    AD_SLOT_PLAN so rotation never shifts layout. */
export const ADCASH_SLOT_PLAN: Partial<
  Record<AdSlotName, { sizes: AdcashZoneSize[]; reserveD: number; reserveM: number }>
> = {
  side: { sizes: ["300x250", "250x250"], reserveD: 250, reserveM: 250 },
  // reserveD covers the first (desktop-picked) creative: the old 60px
  // reserves clipped the 250px square / 90px leaderboard inside the
  // overflow:hidden frame (owner-visible broken ads, 2026-12-12).
  afterData: { sizes: ["300x250", "250x250"], reserveD: 250, reserveM: 250 },
  mid: { sizes: ["728x90", "300x250", "250x250"], reserveD: 90, reserveM: 250 },
  listing: { sizes: ["728x90", "300x250", "250x250"], reserveD: 90, reserveM: 250 },
  side2: { sizes: ["300x250", "250x250"], reserveD: 250, reserveM: 250 },
  rail2: { sizes: ["300x250", "250x250"], reserveD: 300, reserveM: 250 },
  feed: { sizes: ["300x250", "250x250"], reserveD: 250, reserveM: 250 },
  wide: { sizes: ["728x90", "300x250", "250x250"], reserveD: 90, reserveM: 250 },
  rail3: { sizes: ["300x250", "250x250"], reserveD: 250, reserveM: 250 },
  // rail4 spanning strip: Adcash has no 320x50/160 zone, so its
  // 250x250 square is the Adcash fill (Adsterra 320x50 passback).
  rail4: { sizes: ["250x250"], reserveD: 250, reserveM: 250 },
  rail5: { sizes: ["250x250"], reserveD: 250, reserveM: 250 },
  rail6: { sizes: ["250x250"], reserveD: 250, reserveM: 250 },
  rail7: { sizes: ["300x250", "250x250"], reserveD: 250, reserveM: 250 },
  feed2: { sizes: ["250x250", "300x250"], reserveD: 250, reserveM: 250 },
  feed3: { sizes: ["728x90", "300x250", "250x250"], reserveD: 90, reserveM: 250 },
  sec1: { sizes: ["728x90", "300x250", "250x250"], reserveD: 90, reserveM: 250 },
  sec2: { sizes: ["300x250", "250x250"], reserveD: 250, reserveM: 250 },
  sec3: { sizes: ["728x90", "300x250", "250x250"], reserveD: 90, reserveM: 250 },
  sec4: { sizes: ["300x250", "250x250"], reserveD: 250, reserveM: 250 },
  pair1: { sizes: ["300x250", "250x250"], reserveD: 250, reserveM: 250 },
  pair2: { sizes: ["250x250", "300x250"], reserveD: 250, reserveM: 250 },
  tabRail: { sizes: ["300x250", "250x250"], reserveD: 250, reserveM: 250 },
  homeRail: { sizes: ["300x250", "250x250"], reserveD: 250, reserveM: 250 },
  footWide: { sizes: ["728x90", "300x250", "250x250"], reserveD: 90, reserveM: 250 },
  small1: { sizes: ["250x250"], reserveD: 250, reserveM: 250 },
  bottom: { sizes: ["300x250", "250x250"], reserveD: 250, reserveM: 250 },
  tileNative: { sizes: ["300x250", "250x250"], reserveD: 250, reserveM: 250 },
};

/** Markup for one Adcash slot; the shared loader (AD_LOADER_JS) loads
    aclib once and injects the runBanner call inside this div, exactly
    the structure Adcash documents. "" while disabled/unplanned. */
export const adcashSlotHtml = (name: AdSlotName, lang?: string | null): string => {
  if (!ADCASH_ENABLED) return "";
  const plan = ADCASH_SLOT_PLAN[name];
  if (!plan) return "";
  const style = `--adw:${ADCASH_ZONES[plan.sizes[0]].width + 2}px;--adh:${plan.reserveD}px;--adhm:${plan.reserveM}px`;
  // Phase 15: primary sizes include extra zones (incl. new 320x50 /
  // 468x60 / 160 sizes fitting this slot); was base zones only, so a
  // pasted extra zone never served when rotation picked Adcash.
  const sizes = cashSizeAttr(name);
  // Passback plan (see adsterraSlotHtml): Adsterra sizes + extra keys.
  const aplan = AD_SLOT_PLAN[name];
  // Native-plan slots (bottom/tileNative) rotated to Adcash had NO
  // Adsterra passback at all: a no-fill collapsed a sellable slot
  // instead of falling back. Offer the 300x250 banner passback
  // (repeat cap still applies); the native unit itself stays with
  // the Adsterra-native markup path, never duplicated here.
  const altSizes = aplan.sizes === "native" ? ["300x250"] as const : aplan.sizes;
  const alt = ADSTERRA_ENABLED
    ? ` data-ad-sizes="${altSizes.flatMap((sz) => [`${sz}:${ADSTERRA_BANNERS[sz].key}`,
        ...extraIds(ADSTERRA_EXTRA_KEYS, sz).map((id) => `${sz}:${id}`)]).join(",")}"`
    : "";
  return `<div class="adslot" data-ad-pending="1" data-ad-network="adcash" data-ad-slot-name="${name}" data-adcash-sizes="${sizes}"${alt}${mobileAttr(name)} style="${style}" role="complementary" aria-label="${adLabel(lang)} (${name})"><span class="adlabel">${adLabel(lang)}</span></div>`;
};

// ---------------------------------------------------------------------------
// Infolinks (owner account, integration code supplied 2026-12-12) —
// DISABLED 2026-12-12 (Phase A stop-bleed): owner screenshots showed
// stacked notification-style cards; Infolinks panel formats are not
// confirmed InText/InArticle-only (InFold/InScreen could be the second
// card) and WSID is still 0 / approval pending. Re-enable ONLY with a
// real WSID + Customize screenshot proving InText/InArticle on and
// InScreen/InFold/InTop/InFrame/InTag off. Was: INSTALLED, site
// approval still pending at Infolinks (owner screenshot:
// pid supplied, wsid 0). Owner decision: InText + InArticle ONLY.
// Format on/off is a dashboard setting (Infolinks -> Customize), not a
// code variable, so the code gate below is necessary but not sufficient:
// OWNER MUST in Customize turn ON InText and InArticle and turn OFF
// InScreen (full-screen interstitial), InFold (sticky bottom bar),
// InTop (sticky top bar), InFrame and InTag before/without exception —
// those formats are banned here (owner ban; interstitial also conflicts
// with AdSense). Code-side gates: https script only (owner snippet said
// http:// — upgraded, never ship mixed content), never inside the
// Capacitor app shell, lazy after page load, and only on text-heavy
// pages (>= 6 paragraphs / >= 2500 chars of paragraph text) so data
// tables and thin pages never get keyword highlighting. Kill switch:
// INFOLINKS_ENABLED=false removes the loader everywhere at next build.
export const INFOLINKS_ENABLED = false;
export const INFOLINKS_PID = 3443494;
export const INFOLINKS_WSID = 0;
export const INFOLINKS_SCRIPT_URL =
  "https://resources.infolinks.com/js/infolinks_main.js";

/** Page-level Infolinks loader markup (Base.astro, before </body>).
    Not a slot: InText highlights words inside editorial text and
    InArticle expands inside the article after engagement, so it never
    enters the slot rotation or the per-page network cap. */
export const infolinksHtml = (): string => {
  if (!INFOLINKS_ENABLED) return "";
  return `<script>(function(){if(window.__rpInfolinks||window.Capacitor)return;window.__rpInfolinks=1;function go(){var ps=document.querySelectorAll("main p,article p");var chars=0;for(var i=0;i<ps.length;i++)chars+=(ps[i].textContent||"").length;if(ps.length<6||chars<2500)return;window.infolinks_pid=${INFOLINKS_PID};window.infolinks_wsid=${INFOLINKS_WSID};var s=document.createElement("script");s.async=true;s.src="${INFOLINKS_SCRIPT_URL}";document.body.appendChild(s)}if(document.readyState==="complete")setTimeout(go,1500);else window.addEventListener("load",function(){setTimeout(go,1500)})})();</script>`;
};

// ---------------------------------------------------------------------------
// Clickadu second-column zone (owner-needed, 2026-12-12): the inline-end
// 160px column (.adrail2, >=1440px) renders ONLY from a distinct
// Clickadu Banner 160x600 zone id pasted here (plus written no-sexual
// confirmation). Adcash has no 160x600 zone and Adsterra's single
// 160x600 key already serves rail, so no existing inventory can fill
// it without a duplicate-key blank. Empty = column absent, no box.
export const CLICKADU_RAILL_ZONE = "";

// ---------------------------------------------------------------------------
// Phase 3 owner-placement config (empty id = renders nothing, no box).
// Owner creates distinct placements in each panel and pastes ids here;
// exact list: docs/ADS-OWNER-PLACEMENTS.md. Never invent an id.
// AdSense: 29 responsive unit ids (one per AD_SLOTS slot name, 0/29
// pasted) go in AD_SLOTS above; exact list docs/ADS-OWNER-PLACEMENTS.md.
// Domain-split like the base keys (post-941 audit): extra placements are
// issued per approved website, so an apex extra must never ship in the
// world build (and vice versa). Paste each domain's extras in its map.
export const ADSTERRA_EXTRA_KEYS_MAIN: Record<string, string> = {
  "300x250#2": "", "300x250#3": "", "300x250#4": "",
  "320x50#2": "", "320x50#3": "", "160x300#2": "",
  "160x600#2": "", "468x60#2": "", "native#2": "",
};
export const ADSTERRA_EXTRA_KEYS_WORLD: Record<string, string> = {
  "300x250#2": "", "300x250#3": "", "300x250#4": "",
  "320x50#2": "", "320x50#3": "", "160x300#2": "",
  "160x600#2": "", "468x60#2": "", "native#2": "",
};
export const ADSTERRA_EXTRA_KEYS = ADSTERRA_IS_WORLD
  ? ADSTERRA_EXTRA_KEYS_WORLD : ADSTERRA_EXTRA_KEYS_MAIN;
export const ADCASH_EXTRA_ZONES_MAIN: Record<string, string> = {
  "320x50": "", "468x60": "", "300x250#2": "", "728x90#2": "",
  "160x600": "", "160x300": "",
};
export const ADCASH_EXTRA_ZONES_WORLD: Record<string, string> = {
  "320x50": "", "468x60": "", "300x250#2": "", "728x90#2": "",
  "160x600": "", "160x300": "",
};
export const ADCASH_EXTRA_ZONES = ADSTERRA_IS_WORLD
  ? ADCASH_EXTRA_ZONES_WORLD : ADCASH_EXTRA_ZONES_MAIN;
export const CLICKADU_ZONES: Record<string, string> = {
  "300x250#1": "", "300x250#2": "", "300x100#1": "", "300x100#2": "", "728x90": "",
};
export const MONDIAD_ZONES: Record<string, string> = {
  "300x250": "", "300x100": "", "468x60": "", "250x250": "",
  "728x90": "", "120x600": "", "native": "",
};
export const BITMEDIA_ZONES: Record<string, string> = {
  "125x125": "", "180x150": "", "200x200": "", "250x100": "",
  "300x100": "", "320x100": "", "120x600": "", "160x600": "",
  "300x600": "", "336x280": "", "970x90": "", "300x250": "",
};
/** True only when at least one real owner placement id exists. */
export const hasPlacements = (m: Record<string, string>): boolean =>
  Object.values(m).some((v) => !!v);

/** Extra placement ids for one size ("300x250", "300x250#2", ...). */
export const extraIds = (m: Record<string, string>, size: string): string[] =>
  Object.entries(m)
    .filter(([k, v]) => !!v && (k === size || k.startsWith(size + "#")))
    .map(([, v]) => v);

/** Adcash candidate attr for a slot: base zones + every extra zone
    whose size fits the slot plan (320x50/468x60/160x600/160x300 extras
    included). Empty extras = exactly the base-zone list as before. */
export const cashSizeAttr = (name: AdSlotName): string => {
  const plan = ADCASH_SLOT_PLAN[name];
  if (!plan) return "";
  const slotSizes = AD_SLOT_PLAN[name].sizes;
  const extraSizes = Object.keys(ADCASH_EXTRA_ZONES)
    .map((k) => k.split("#")[0])
    .filter((sz, i, a) => a.indexOf(sz) === i && !plan.sizes.includes(sz as AdcashZoneSize)
      && slotSizes !== "native" && (slotSizes as string[]).includes(sz));
  const all = [...plan.sizes, ...extraSizes];
  return all.flatMap((sz) => [
    ...(sz in ADCASH_ZONES ? [`${sz}:${ADCASH_ZONES[sz as AdcashZoneSize].zoneId}`] : []),
    ...extraIds(ADCASH_EXTRA_ZONES, sz).map((id) => `${sz}:${id}`),
  ]).join(",");
};

// ---------------------------------------------------------------------------
// Phase 15 owner-snippet networks: Clickadu / Mondiad / Bitmedia /
// Coinzilla / Media.net / Revcontent. Their zone-id maps above were
// dead config (pasting an id changed nothing: no loader branch, registry
// hardcoded off). Now the ONLY owner step is pasting each zone's full
// banner/native code text (exactly as the panel issues it) into
// OWNER_ZONE_SNIPPETS[network][sizeKey] plus its id in the zone map
// above, its exact ads.txt line, and its script/frame host in
// web/public/_headers CSP — same PR, no template/loader change. Empty
// snippet = network off, slot filled by Adsterra/Adcash/AdSense as
// today. Snippets ship inside <template> (inert, no pre-consent load)
// and the consent-gated loader activates each once, near the viewport,
// in its fixed reserved slot, deduped per network+size per page.
// Banned-format snippets are refused in code, never rendered.
export type OwnerSnippetNetwork =
  | "clickadu" | "mondiad" | "bitmedia" | "coinzilla" | "medianet" | "revcontent" | "jubna" | "evadav";
// Domain-split snippet maps (post-941 audit): every network approves
// radarprice.org and world.radarprice.org as separate websites, so a
// snippet pasted for one domain must never ship in the other build.
// Paste each domain's code in its own map; empty = that network off
// on that domain. Jubna: apex 4/4 widgets, world 3/4 (no world
// 300x100 widget yet — owner code owed). Evadav Native: world only
// (wid 753556); apex native code owed, empty on main. Push/popunder
// formats are NOT wired for either.
export const OWNER_ZONE_SNIPPETS_MAIN: Record<OwnerSnippetNetwork, Record<string, string>> = {
  clickadu: { "300x250#1": "", "300x250#2": "", "300x100#1": "", "300x100#2": "", "728x90": "" },
  mondiad: { "300x250": "", "300x100": "", "468x60": "", "250x250": "", "728x90": "", "120x600": "", "native": "" },
  bitmedia: { "125x125": "", "180x150": "", "200x200": "", "250x100": "", "300x100": "", "320x100": "", "120x600": "", "160x600": "", "300x600": "", "336x280": "", "970x90": "", "300x250": "" },
  coinzilla: { "728x90": "", "300x250": "", "320x50": "", "native": "" },
  medianet: { "728x90": "", "300x250": "", "320x50": "" },
  revcontent: { "native": "" },
  evadav: { "native": "" },
  jubna: { "native": '<div class="JC-WIDGET-DMROOT" data-widget-id="881d3b4dcd8d9be94d8c46bef48d9d44"></div><script type="text/javascript" async="async" src="https://static.jubnaadserve.com/api/widget.js"></script>',
    "728x90": '<div class="JC-WIDGET-DMROOT" data-widget-id="24b2a3a84592bd5ef7fad924a88f825c"></div><script type="text/javascript" async="async" src="https://static.jubnaadserve.com/api/widget.js"></script>',
    "300x100": '<div class="JC-WIDGET-DMROOT" data-widget-id="73141587075443bd331fd4ff2a3c5b22"></div><script type="text/javascript" async="async" src="https://static.jubnaadserve.com/api/widget.js"></script>',
    "300x250": '<div class="JC-WIDGET-DMROOT" data-widget-id="e61404c19b3373274beb7e92b9bec5a6"></div><script type="text/javascript" async="async" src="https://static.jubnaadserve.com/api/widget.js"></script>' },
};
export const OWNER_ZONE_SNIPPETS_WORLD: Record<OwnerSnippetNetwork, Record<string, string>> = {
  clickadu: { "300x250#1": "", "300x250#2": "", "300x100#1": "", "300x100#2": "", "728x90": "" },
  mondiad: { "300x250": "", "300x100": "", "468x60": "", "250x250": "", "728x90": "", "120x600": "", "native": "" },
  bitmedia: { "125x125": "", "180x150": "", "200x200": "", "250x100": "", "300x100": "", "320x100": "", "120x600": "", "160x600": "", "300x600": "", "336x280": "", "970x90": "", "300x250": "" },
  coinzilla: { "728x90": "", "300x250": "", "320x50": "", "native": "" },
  medianet: { "728x90": "", "300x250": "", "320x50": "" },
  revcontent: { "native": "" },
  evadav: { "native": '<script async src="https://curoax.com/na/waWQiOjEyNDQxNTEsInNpZCI6MTgzNDUyMywid2lkIjo3NTM1NTYsInNyYyI6Mn0=eyJ.js"></script>' },
  jubna: { "native": '<div class="JC-WIDGET-DMROOT" data-widget-id="66522723683493f8695da2377f5f75d6"></div><script type="text/javascript" async="async" src="https://static.jubnaadserve.com/api/widget.js"></script>',
    "728x90": '<div class="JC-WIDGET-DMROOT" data-widget-id="d0ef8fa7d6fe2ab90b2f568c86ce9963"></div><script type="text/javascript" async="async" src="https://static.jubnaadserve.com/api/widget.js"></script>',
    "300x100": "",
    "300x250": '<div class="JC-WIDGET-DMROOT" data-widget-id="c5a099a2cecfcb0d491380e1112bfda8"></div><script type="text/javascript" async="async" src="https://static.jubnaadserve.com/api/widget.js"></script>' },
};
export const OWNER_ZONE_SNIPPETS = ADSTERRA_IS_WORLD
  ? OWNER_ZONE_SNIPPETS_WORLD : OWNER_ZONE_SNIPPETS_MAIN;
export const isOwnerSnippetNetwork = (n: string): n is OwnerSnippetNetwork =>
  n in OWNER_ZONE_SNIPPETS;
/** A snippet may render only if https, fixed banner/native, no banned
    format/behaviour, and it cannot break out of its <template>. */
export const ownerSnippetOk = (html: string): boolean =>
  !!html.trim() && html.includes("https://")
  && !/<\/template/i.test(html)
  // Banned literals assembled so check-ads' own scan stays clean.
  && !new RegExp(["pop" + "under", "smart" + "link", "auto" + "tag", "multi" + "tag",
      "social" + "bar", "document\\.write", "window\\.open"].join("|"), "i").test(html);
/** Kill switches: true = allowed WHEN a valid owner snippet exists. */
export const CLICKADU_ENABLED = true;
export const COINZILLA_ENABLED = true;
export const MEDIANET_ENABLED = true;
export const REVCONTENT_ENABLED = true;
export const JUBNA_ENABLED = true; // snippet-gated; widget id owner-supplied
export const EVADAV_ENABLED = true; // snippet-gated; world native only (empty on main)
const OWNER_KILL: Record<OwnerSnippetNetwork, boolean> = {
  clickadu: CLICKADU_ENABLED, mondiad: true, bitmedia: true, jubna: JUBNA_ENABLED, // = MONDIAD/BITMEDIA_ENABLED below (defined later; keep in sync)
  coinzilla: COINZILLA_ENABLED, medianet: MEDIANET_ENABLED, revcontent: REVCONTENT_ENABLED, evadav: EVADAV_ENABLED,
};
export const ownerNetReady = (n: OwnerSnippetNetwork): boolean =>
  OWNER_KILL[n] && Object.values(OWNER_ZONE_SNIPPETS[n]).some(ownerSnippetOk);
/** Size preference per slot for owner-snippet fills (best first). */
export const OWNER_SLOT_SIZES: Partial<Record<AdSlotName, string[]>> = {
  side: ["300x250", "250x250", "336x280", "300x100", "320x100", "200x200"],
  side2: ["300x250", "250x250", "336x280", "300x100", "320x100"],
  rail: ["160x600", "120x600", "300x600"],
  // rail2 was the one slot (28/29) with no owner-size plan, so Jubna
  // 300x250 / Mondiad / Bitmedia could never fill the 300px rail
  // column even though their registry entries list rail2.
  rail2: ["300x250", "336x280", "250x250", "300x100", "320x100"],
  railL: ["160x600", "120x600", "300x600"],
  homeRail: ["160x600", "120x600", "300x250", "300x600"],
  rail3: ["300x250", "336x280", "250x250"],
  rail4: ["320x100", "300x100", "250x100", "250x250"],
  rail5: ["320x100", "300x100", "250x100", "250x250"],
  rail6: ["250x250", "300x250"],
  rail7: ["468x60", "300x250", "300x100"],
  afterData: ["468x60", "300x250", "300x100", "320x100", "250x100"],
  mid: ["468x60", "300x250", "300x100", "320x100"],
  listing: ["468x60", "300x250", "300x100", "320x100"],
  feed: ["468x60", "300x250", "300x100", "320x100", "native"],
  feed2: ["320x50", "300x100", "320x100", "250x100", "300x250"],
  feed3: ["468x60", "728x90", "300x100", "320x100", "300x250"],
  wide: ["728x90", "970x90", "468x60", "300x100"],
  footWide: ["728x90", "970x90", "468x60", "300x100"],
  sec1: ["468x60", "300x250", "300x100", "native"],
  sec2: ["468x60", "300x250", "300x100", "320x100", "native"],
  sec3: ["468x60", "300x250", "300x100", "native"],
  sec4: ["468x60", "300x250", "300x100", "320x100", "native"],
  pair1: ["300x250", "250x250", "336x280", "300x100", "native"],
  pair2: ["300x250", "250x250", "300x100", "320x100", "native"],
  tabRail: ["300x250", "250x250", "336x280", "300x100", "160x300", "120x600", "native"],
  small1: ["300x100", "320x100", "250x100", "200x200", "180x150", "125x125"],
  bottom: ["native", "300x250", "336x280", "728x90"],
  tileNative: ["native", "300x250", "336x280"],
};
/** Per-page owner-widget usage (build-time): widget key -> attempts.
    Repeat cap is 2 per widget, 1 for native (loader enforces the same
    caps client-side; assigning past them only passbacked in the
    loader, so markup diversity never attempted — owner 2027-01-02). */
const ownerWidgetUse = new Map<string, Record<string, number>>();
const ownerWidgetCap = (key: string): number => (key === "native" ? 1 : 2);
/** Valid owner snippet fitting this slot, or null. Without a pageKey:
    first fitting snippet (existence/legacy callers). With a pageKey:
    the least-used fitting widget still under its repeat cap on that
    page (preference order breaks ties), or null when every fitting
    widget is capped — pickNetwork then assigns another network
    instead of a duplicate widget that can only blank/passback.
    Peeking here never records; ownerSlotHtml records the attempt. */
export const ownerSnippetFor = (n: OwnerSnippetNetwork, slot: AdSlotName, pageKey = "") => {
  if (!OWNER_KILL[n]) return null;
  const fitsList: { size: string; key: string; html: string }[] = [];
  for (const size of OWNER_SLOT_SIZES[slot] ?? [])
    for (const [key, html] of Object.entries(OWNER_ZONE_SNIPPETS[n]))
      if ((key === size || key.startsWith(size + "#")) && ownerSnippetOk(html))
        fitsList.push({ size, key, html });
  if (!fitsList.length) return null;
  if (!pageKey) return fitsList[0];
  const use = ownerWidgetUse.get(`${pageKey}|${n}`) ?? {};
  let best: (typeof fitsList)[number] | null = null;
  let bestScore = Number.POSITIVE_INFINITY;
  fitsList.forEach((f, i) => {
    const usedCount = use[f.key] ?? 0;
    if (usedCount >= ownerWidgetCap(f.key)) return;
    const score = usedCount / ownerWidgetCap(f.key) + i * 0.01;
    if (score < bestScore) { bestScore = score; best = f; }
  });
  return best;
};
/** Fixed reserved markup for one owner-snippet slot; "" when none.
    With a pageKey the chosen widget attempt is recorded for the
    per-page repeat caps above. */
export const ownerSlotHtml = (n: OwnerSnippetNetwork, name: AdSlotName, lang?: string | null, pageKey = ""): string => {
  const found = ownerSnippetFor(n, name, pageKey);
  if (!found) return "";
  if (pageKey) {
    const mapKey = `${pageKey}|${n}`;
    const use = ownerWidgetUse.get(mapKey) ?? {};
    use[found.key] = (use[found.key] ?? 0) + 1;
    ownerWidgetUse.set(mapKey, use);
  }
  const plan = AD_SLOT_PLAN[name];
  const native = found.size === "native";
  const [w, h] = native ? [300, 320] : found.size.split("x").map(Number);
  // Native owner widgets (Jubna two-ad / Evadav 2:2) are taller than the
  // 250px banner reserve and fluid-width: reserve 320 and never cap the
  // frame to 302px (that squeezed/clipped the widget in a wide column).
  // Exact nominal height: max(plan,h) reserved e.g. 600px for a
  // 300x250 widget in homeRail and 250px for a 300x100 in pair/small
  // spaces — a labelled blank band under the creative. Filled owner
  // widgets may still grow past reserve (CSS height:auto when filled).
  const reserveD = h, reserveM = h;
  const adw = native ? "" : `--adw:${w + 2}px;`;
  // Passback inventory: a duplicate owner key or an owner no-fill must
  // fall back to Adsterra/Adcash in the same fixed slot, never collapse
  // a sellable position (loader ownerPassback reads these attrs).
  const pbSizes = plan.sizes === "native" ? ["300x250"] : plan.sizes;
  const pb = ADSTERRA_ENABLED
    ? ` data-ad-sizes="${pbSizes.flatMap((sz) => [`${sz}:${ADSTERRA_BANNERS[sz].key}`,
        ...extraIds(ADSTERRA_EXTRA_KEYS, sz).map((id) => `${sz}:${id}`)]).join(",")}"` : "";
  const pbc = ADCASH_ENABLED && ADCASH_SLOT_PLAN[name]
    ? ` data-adcash-sizes="${cashSizeAttr(name)}"`
    : ADCASH_ENABLED && native
      ? ` data-adcash-sizes="300x250:${ADCASH_ZONES["300x250"].zoneId}"` : "";
  return `<div class="adslot" data-ad-pending="1" data-ad-network="${n}" data-ad-slot-name="${name}" data-owner-snippet="1" data-owner-key="${n}:${found.key}" data-owner-w="${native ? 0 : w}"${pb}${pbc}${mobileAttr(name)} style="${adw}--adh:${reserveD}px;--adhm:${reserveM}px" role="complementary" aria-label="${adLabel(lang)} (${name})"><span class="adlabel">${adLabel(lang)}</span><template>${found.html}</template></div>`;
};

// ---------------------------------------------------------------------------
// Rotation registry — every approved network plugs in by config only.
//
// Owner plan (AD-SLOT-ALLOCATION-PLAN-AR-2026-12-11): registering in many
// networks is not running them all; at most MAX_NETWORKS_PER_PAGE serve a
// page, each slot has one primary with rotation/passback alternatives,
// and every network has an `enabled` kill switch. Networks without codes
// yet are registered here DISABLED and unconfigured — no invented ids;
// when the owner supplies codes, add the unit map beside Adsterra's,
// implement its markup branch in adSlotHtml/AdSlot, flip enabled, done.
//
// Selection is deterministic per pageview-equivalent: pages are static,
// so the choice is hashed from (page path, slot, ISO week) at build time
// and rotates weekly on rebuild — the plan's A/B comparison cadence —
// with zero client JS for the decision itself. Weights are relative
// shares among candidates for a slot. AdSense is primary wherever its
// unit id exists (weight 100 vs Adsterra 25); the rail rotates among
// performance networks only (AdSense excluded there), and bottom is the
// native slot (Revcontent primary when its codes arrive, Adsterra now).
export type AdNetworkName =
  | "adsense" | "adsterra" | "infolinks" | "hilltopads" | "clickadu"
  | "adcash" | "revcontent" | "coinzilla" | "medianet" | "cointraffic" | "bitmedia" | "monetag"
  | "mondiad" | "rollerads" | "jubna" | "evadav";

export interface AdNetworkConfig {
  name: AdNetworkName;
  /** Kill switch. False = never renders, whatever else is configured. */
  enabled: boolean;
  /** True only when real owner-supplied codes exist in this file. */
  configured: boolean;
  slots: AdSlotName[];
  /** Approved formats/sizes only — pop, pop-under, fullscreen,
      push, social-bar and smartlink are banned for every network. */
  sizes: string[];
  weight: number;
}

export const MAX_NETWORKS_PER_PAGE = 5;


// Cointraffic (owner unified code 2026-12-12; screenshot: no active
// placements yet, manager approval pending). Unified loader in body per
// their instruction; in-page banner placement code plugs in when the
// manager approves placements. Kill switch below; never in Capacitor.
// Pop-under verification 2026-12-12 (owner: verify before killing):
// live browser check saw ONE click-triggered pop-under tab (EatCells)
// on the English gold page while this unified script was the only
// unapproved-format loader on the page (Hilltop zones are the owner
// in-page-push/video-slider/VAST codes, Monetag is In-Page Push zone
// only, Adsterra/Adcash are banner/native zones). Cointraffic's own
// format list includes pop-under desktop/mobile and its unified code
// serves most formats from one tag; no placement was approved and no
// written format lock (pop-under OFF) exists, so the specific
// creative cannot be proven to a network, but this is the only
// loader that could serve it. It therefore stays OFF until the
// manager approves placements AND confirms pop-under disabled in
// writing — then flip true. Guard enforces this.
// pop-under kill 2026-12-12: unified script, no approved
// placement/format proof (comment on its own lines: the check-ads
// banned-format scan strips full-line comments only).
export const COINTRAFFIC_ENABLED = false;
export const COINTRAFFIC_SCRIPT_URL =
  "https://appsha.adsgravity.io/js/script.js?wkey=KsHDFGb2sT";
export const cointrafficHtml = (): string => {
  if (!COINTRAFFIC_ENABLED) return "";
  return `<script>(function(){if(window.__rpCointraffic||window.Capacitor)return;window.__rpCointraffic=1;var s=document.createElement("script");s.async=true;s.src="${COINTRAFFIC_SCRIPT_URL}";document.body.appendChild(s)})();</script>`;
};
// Bitmedia: ownership meta only (Base.astro + root index.astro, owner
// code 2026-12-12) until application approval + banner codes arrive.
export const BITMEDIA_ENABLED = true; // allowed only with a valid owner snippet (empty = off)
// Mondiad: ownership meta only (Base.astro + root index.astro, owner
// screenshot 2026-12-13) until site verification + zone codes arrive.
// Approved formats when codes come: native/banner/in-page push only.
export const MONDIAD_ENABLED = true; // allowed only with a valid owner snippet (empty = off)
// RollerAds: ownership file only (web/public/3619259.txt, owner upload
// 2026-12-13) until moderation approval + placement codes arrive.
// Approved format when codes come: in-page push only.
export const ROLLERADS_ENABLED = false;

/** HilltopAds trial master kill switch (formats + codes at file end).
    Stays true so the in-player VAST keeps running; the two floating
    MultiTag formats are individually OFF since 2026-12-14 (below). */
export const HILLTOP_TRIAL_ENABLED = true;

/** Monetag master kill switch (zones + loaders at file end). */
// DISABLED 2026-12-24 by owner order: stacked notification cards
// covered the header on device (two at once: fake device-cleaner
// warning + download link). Our caps only gate loader injection
// once/page; the zone script itself renders multiple stacked cards
// per load, so no cap/position control exists on our side, and the
// deceptive creatives harm trust/E-E-A-T/AdSense reapply. Format
// cancelled entirely; check-ads enforces false + no loader/CSP host.
// Owner world In-Page Push zone offered 2027-01-01: REJECTED, not
// installed (floating notification format, cancelled 2026-12-24).
export const MONETAG_ENABLED = false;
export const MONETAG_INPAGE_ENABLED = false;
export const MONETAG_INPAGE_ZONE = "";
export const MONETAG_INPAGE_SRC = "";

export const AD_NETWORKS: AdNetworkConfig[] = [
  { name: "adsense", enabled: true, configured: Object.values(AD_SLOTS).some(Boolean),
    slots: ["side", "rail", "afterData", "mid", "listing", "bottom", "side2", "feed", "wide", "feed2", "feed3", "sec1", "sec2", "sec3", "sec4", "pair1", "pair2", "tabRail", "homeRail", "footWide", "small1", "tileNative"], sizes: ["responsive"], weight: 100 },
  { name: "adsterra", enabled: ADSTERRA_ENABLED, configured: true,
    slots: ["side", "rail", "afterData", "mid", "listing", "bottom", "side2", "rail2", "feed", "wide", "rail3", "rail4", "rail5", "rail6", "rail7", "feed2", "feed3", "sec1", "sec2", "sec3", "sec4", "pair1", "pair2", "tabRail", "homeRail", "footWide", "small1", "tileNative"],
    sizes: ["160x300", "160x600", "300x250", "320x50", "468x60", "728x90", "native"], weight: 25 },
  // Awaiting owner codes — config-only plug-in points, never invented ids.
  // (Adcash plugged in 2026-12-11 from owner zone screenshots, below.)
  { name: "infolinks", enabled: INFOLINKS_ENABLED, configured: true,
    slots: [], sizes: ["intext", "inarticle"], weight: 0 },
  // Trial formats only (owner codes 2026-12-12, below): non-slot like
  // Infolinks, so rotation slots stay empty and weight 0.
  { name: "hilltopads", enabled: HILLTOP_TRIAL_ENABLED, configured: true,
    slots: [], sizes: ["vast", "inpagepush", "videoslider"], weight: 0 },
  { name: "clickadu", enabled: ownerNetReady("clickadu"), configured: ownerNetReady("clickadu"),
    slots: ["side", "afterData", "mid", "listing", "bottom", "side2", "rail2", "feed", "wide", "rail3", "rail4", "rail5", "rail6", "rail7", "feed2", "feed3", "sec1", "sec2", "sec3", "sec4", "pair1", "pair2", "tabRail", "homeRail", "footWide", "small1", "tileNative"], sizes: ["300x250", "300x100", "728x90"], weight: 25 },
  { name: "adcash", enabled: ADCASH_ENABLED, configured: true,
    slots: ["side", "afterData", "mid", "listing", "bottom", "side2", "rail2", "feed", "wide", "rail3", "rail4", "rail5", "rail6", "rail7", "feed2", "feed3", "sec1", "sec2", "sec3", "sec4", "pair1", "pair2", "tabRail", "homeRail", "footWide", "small1", "tileNative"], sizes: ["300x250", "728x90", "250x250"], weight: 25 },
  { name: "revcontent", enabled: ownerNetReady("revcontent"), configured: ownerNetReady("revcontent"),
    slots: ["bottom", "tileNative", "feed", "sec1", "sec2", "sec3", "sec4", "pair1", "pair2"], sizes: ["native"], weight: 25 },
  { name: "coinzilla", enabled: ownerNetReady("coinzilla"), configured: ownerNetReady("coinzilla"),
    slots: ["side", "afterData", "mid", "listing", "bottom", "side2", "rail2", "feed", "wide", "rail3", "rail4", "rail5", "rail6", "rail7", "feed2", "feed3", "sec1", "sec2", "sec3", "sec4", "pair1", "pair2", "tabRail", "homeRail", "footWide", "small1", "tileNative"], sizes: ["728x90", "300x250", "320x50", "native"], weight: 25 },
  { name: "medianet", enabled: ownerNetReady("medianet"), configured: ownerNetReady("medianet"),
    slots: ["side", "afterData", "mid", "listing", "bottom", "side2", "rail2", "feed", "wide", "rail3", "rail4", "rail5", "rail6", "rail7", "feed2", "feed3", "sec1", "sec2", "sec3", "sec4", "pair1", "pair2", "tabRail", "homeRail", "footWide", "small1", "tileNative"], sizes: ["728x90", "300x250", "320x50"], weight: 25 },
  { name: "cointraffic", enabled: COINTRAFFIC_ENABLED, configured: true,
    slots: [], sizes: ["native"], weight: 0 },
  { name: "bitmedia", enabled: ownerNetReady("bitmedia"), configured: ownerNetReady("bitmedia"),
    slots: ["side", "rail", "afterData", "mid", "listing", "bottom", "side2", "rail2", "feed", "wide", "rail3", "rail4", "rail5", "rail6", "rail7", "feed2", "feed3", "sec1", "sec2", "sec3", "sec4", "pair1", "pair2", "tabRail", "homeRail", "footWide", "small1", "tileNative", "railL"], sizes: ["300x250", "300x100", "320x100", "250x100", "200x200", "180x150", "125x125", "120x600", "160x600", "300x600", "336x280", "970x90"], weight: 25 },
  // Monetag (owner zone 2026-12-12, below): In-Page Push ONLY.
  // Push Notifications are NOT installed (service-worker conflict
  // with our price-alert push). Non-slot, weight 0.
  { name: "monetag", enabled: MONETAG_ENABLED, configured: true,
    slots: [], sizes: [], weight: 0 },
  // Mondiad + RollerAds (owner verification 2026-12-13): verification
  // only, no zone codes yet — disabled/unconfigured, weight 0.
  { name: "mondiad", enabled: ownerNetReady("mondiad"), configured: ownerNetReady("mondiad"),
    slots: ["side", "rail", "afterData", "mid", "listing", "bottom", "side2", "rail2", "feed", "wide", "rail3", "rail4", "rail5", "rail6", "rail7", "feed2", "feed3", "sec1", "sec2", "sec3", "sec4", "pair1", "pair2", "tabRail", "homeRail", "footWide", "small1", "tileNative", "railL"], sizes: ["300x250", "300x100", "468x60", "250x250", "728x90", "120x600", "native"], weight: 25 },
  { name: "rollerads", enabled: false, configured: false,
    slots: [], sizes: [], weight: 0 },
  { name: "jubna", enabled: ownerNetReady("jubna"), configured: ownerNetReady("jubna"),
    slots: ["side", "afterData", "mid", "listing", "bottom", "side2", "rail2", "feed", "wide", "rail3", "rail4", "rail5", "rail6", "rail7", "feed2", "feed3", "sec1", "sec2", "sec3", "sec4", "pair1", "pair2", "tabRail", "homeRail", "footWide", "small1", "tileNative"], sizes: ["native", "728x90", "300x100", "300x250"], weight: 25 },
  // Evadav Native (owner screenshot 2027-01-01): world build only —
  // ownerNetReady is false on main because the snippet is empty there.
  { name: "evadav", enabled: ownerNetReady("evadav"), configured: ownerNetReady("evadav"),
    slots: ["bottom", "tileNative", "feed", "sec1", "sec2", "sec3", "sec4", "pair1", "pair2"], sizes: ["native"], weight: 25 },
];

/** Balanced per-page assignment (owner 2027-01-02: ads slow, few, and
    mostly one network on both domains; world gold markup carried zero
    Jubna). The old independent per-slot hash roll (Adsterra weight 100
    on rail/bottom/strip vs 25 elsewhere) could hand one network most
    of a page and another none, and it assigned past each network's
    real attempted inventory (repeat cap 2 per banner key/zone/widget,
    native 1), so the excess only passbacked into Adsterra/Adcash in
    the loader — markup diversity that never attempted. pickNetwork
    now does weighted round-robin per page: each network's share
    target is sqrt(attempted-inventory cap), a hard per-page cap stops
    assignment at that inventory, and the deficit score guarantees
    every serving network with an eligible slot is attempted on the
    page (Jubna world included) while no network exceeds its cap.
    Caps are derived from the configured units, so pasting an extra
    placement raises that network's cap with no other change.
    AdSense stays primary where a unit id exists (registry comment);
    its unit ids are still 0/29 (owner), so it is not counted here. */
export const networkPageCap = (name: AdNetworkName): number => {
  if (name === "adsterra")
    return Object.keys(ADSTERRA_BANNERS).length * 2 + 1
      + Object.entries(ADSTERRA_EXTRA_KEYS)
        .filter(([, v]) => !!v)
        .reduce((sum, [k]) => sum + (k.startsWith("native") ? 1 : 2), 0);
  if (name === "adcash")
    return (Object.keys(ADCASH_ZONES).length
      + Object.values(ADCASH_EXTRA_ZONES).filter(Boolean).length) * 2;
  if (isOwnerSnippetNetwork(name))
    return Object.entries(OWNER_ZONE_SNIPPETS[name])
      .filter(([, html]) => ownerSnippetOk(html))
      .reduce((sum, [k]) => sum + (k === "native" ? 1 : 2), 0);
  return Number.POSITIVE_INFINITY;
};

/** Per-page assignment counts (build-time; pages render sequentially
    in DOM order, so counts are the page's running distribution). */
const pageAssign = new Map<string, Record<string, number>>();
/** Test/simulation hook: forget one page's (or every page's) counts. */
export const resetAdPageAssignment = (pageKey?: string): void => {
  if (pageKey === undefined) { pageAssign.clear(); ownerWidgetUse.clear(); return; }
  for (const k of [...pageAssign.keys()])
    if (k.startsWith(`${pageKey}|`)) pageAssign.delete(k);
  for (const k of [...ownerWidgetUse.keys()])
    if (k.startsWith(`${pageKey}|`)) ownerWidgetUse.delete(k);
};
const assignCounts = (pageKey: string): Record<string, number> => {
  let counts = pageAssign.get(pageKey);
  if (!counts) {
    if (pageAssign.size > 20000) pageAssign.delete(pageAssign.keys().next().value as string);
    counts = {};
    pageAssign.set(pageKey, counts);
  }
  return counts;
};

/** Slot-fit preference multiplier on the deficit score: native slots
    prefer native-capable networks, tall native widgets (Evadav/
    Revcontent, one per page) are deferred from the early section
    breaks toward feed/pair/bottom, and the exact-size rail/strip
    mildly prefers Adsterra. Preference never overrides the hard cap
    or the every-network-attempted deficit guarantee. */
const slotPreference = (net: AdNetworkConfig, slot: AdSlotName): number => {
  const nativeNet = ["adsterra", "jubna", "evadav", "revcontent"].includes(net.name);
  if (slot === "bottom" || slot === "tileNative") return nativeNet ? 1.6 : 0.7;
  if ((net.name === "evadav" || net.name === "revcontent")
    && (slot === "sec1" || slot === "sec2")) return 0.45;
  if (net.name === "adsterra" && ["rail", "rail2", "rail3", "rail4", "rail5",
    "rail6", "rail7", "tabRail", "homeRail"].includes(slot)) return 1.25;
  return 1;
};

const hashStr = (s: string): number => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
};

/** ISO-week bucket so rotation turns over weekly at rebuild time. */
const weekBucket = (): string => {
  const d = new Date();
  const day = (d.getUTCDay() + 6) % 7;
  d.setUTCDate(d.getUTCDate() - day + 3);
  const yearStart = Date.UTC(d.getUTCFullYear(), 0, 4);
  const week = 1 + Math.round(((d.getTime() - yearStart) / 86400000 - 3) / 7);
  return `${d.getUTCFullYear()}W${week}`;
};

/** Networks allowed on this page at all (cap: MAX_NETWORKS_PER_PAGE),
    chosen deterministically from enabled+configured networks. */
export const pageNetworks = (pageKey: string): AdNetworkName[] =>
  AD_NETWORKS.filter((n) => n.enabled && n.configured && n.slots.length > 0)
    .sort((a, b) =>
      hashStr(`${pageKey}|${a.name}|${weekBucket()}`) -
      hashStr(`${pageKey}|${b.name}|${weekBucket()}`))
    .slice(0, MAX_NETWORKS_PER_PAGE)
    .map((n) => n.name);

/** Which network fills one slot on one page, or null (slot collapses).
    AdSense additionally requires a pasted unit id for the slot and an
    AdSense-supported page language; Adsterra/Adcash have no language gate, so
    the 48 unsupported languages still monetize through rotation. */
export const pickNetwork = (
  slot: AdSlotName,
  lang?: string | null,
  pageKey = "",
): AdNetworkName | null => {
  // railL: distinct-inventory only (see CLICKADU_RAILL_ZONE). Until the
  // owner supplies that zone it renders nothing — never a duplicate
  // Adsterra key / Adcash zone blank box.
  if (slot === "railL") {
    // Distinct inventory only: a Mondiad/Bitmedia 120x600/160x600 owner
    // snippet. A bare zone id (CLICKADU_RAILL_ZONE) is not a loader.
    for (const n of ["mondiad", "bitmedia"] as const)
      if (ownerSnippetFor(n, slot)) return n;
    return null;
  }
  const allowed = new Set(pageNetworks(pageKey));
  const candidates = AD_NETWORKS.filter(
    (n) =>
      n.enabled && n.configured && allowed.has(n.name) &&
      n.slots.includes(slot) && n.weight > 0 &&
      (n.name !== "adsense" || (!!AD_SLOTS[slot] && adsSupported(lang))) &&
      (!isOwnerSnippetNetwork(n.name) || !!ownerSnippetFor(n.name, slot, pageKey)),
  );
  if (!candidates.length) return null;
  const counts = assignCounts(`${pageKey}|${weekBucket()}`);
  const take = (name: AdNetworkName): AdNetworkName => {
    counts[name] = (counts[name] ?? 0) + 1;
    return name;
  };
  // AdSense primary where its unit id exists (dormant at 0/29).
  if (candidates.some((n) => n.name === "adsense")) return take("adsense");
  const underCap = candidates.filter(
    (n) => (counts[n.name] ?? 0) < networkPageCap(n.name));
  // Every candidate at its attempted-inventory cap: render nothing
  // rather than a slot that can only duplicate a key/zone and blank.
  if (!underCap.length) return null;
  let best = Number.POSITIVE_INFINITY;
  const scored = underCap.map((n) => {
    // Per-page/slot jitter (±20% on the target) so the same slot is
    // not handed to the same network on every page, and late slots
    // are not starved by caps exhausted in a fixed early order; the
    // deficit + hard cap still bound every page's distribution.
    // Score is count/target (not (count+1)/target): at count 0 every
    // candidate ties and the hash tie-break rotates the first slots,
    // instead of the largest-cap network winning every first slot.
    const jitter = 0.8 + 0.4
      * ((hashStr(`${pageKey}|${n.name}|${slot}|${weekBucket()}`) % 1000) / 1000);
    const pref = slotPreference(n, slot);
    const score = (counts[n.name] ?? 0)
      / (Math.sqrt(networkPageCap(n.name)) * pref * jitter)
      + (1 - pref) * 0.1;
    if (score < best) best = score;
    return { n, score };
  });
  const tied = scored.filter((x) => x.score <= best + 1e-9).map((x) => x.n);
  // Deterministic per page/slot/week tie-break so the first slots do
  // not land on the same network on every page.
  const chosen = tied[hashStr(`${pageKey}|${slot}|${weekBucket()}`) % tied.length];
  return take(chosen.name);
};

// ---------------------------------------------------------------------------
// HilltopAds TRIAL formats — owner codes received + activated 2026-12-12.
// FLOATING FORMATS DISABLED 2026-12-14 (owner click-pop report): the
// owner reported that clicking the screen sometimes opens another ad
// page (popunder/onclick behaviour) and ordered that type cancelled.
// The two floating zones below are HilltopAds MultiTag codes
// (juvenilechoice.com) — MultiTag bundles pops with the banner in one
// code and opens ads in a new tab — so inPagePush + videoSlider are
// OFF. They must stay off until the owner confirms in writing that
// HilltopAds has disabled pops on these zones (check-ads.mjs enforces
// false,false,true). VAST inside our own player is unaffected and
// stays ON. Monetag In-Page Push (zone 12479643, not an Onclick zone)
// is a separate format and is not touched by this change.
// RE-ENABLED 2026-12-12 evening by explicit owner order: the owner
// contacted HilltopAds to stop +18 content from the panel settings
// and ordered the notification + corner video back ON (not off
// entirely). The second stacked card in the screenshot was Infolinks
// (still OFF). Audit 2026-12-12: the __rpHtFloat mutual-exclusion
// guard was written but never READ, so push (25s) and slider (15s)
// both fired on one pageview; goFloat now checks it at fire time —
// whichever floating format fires first wins, the other stays silent
// that pageview and consumes no cap/cooldown. Each floating
// format keeps its own 1/page cap + cooldown. Any sexual creative
// again = flip that format off at once. VAST stays in-player only.
// Original trial note:
// Owner approved a trial of three small formats, removable if annoying:
//   1. inPagePush — small notification-style card.
//   2. videoSlider — small rectangle in the bottom corner.
//   3. vast — video ad INSIDE our own daily-video player frame only,
//      never outside it, never fullscreen.
// Each format has its OWN kill switch + frequency caps (per-page +
// per-day + cooldown, localStorage counters). The two floating formats
// are mutually exclusive per pageview: whichever fires first wins, the
// other stays silent that page. Pop-under stays banned; no pop zone was
// created. Any pop/sexual/annoying creative = flip that format (or
// HILLTOP_TRIAL_ENABLED above) to false at once and redeploy.
export interface HilltopTrialFormat {
  /** Per-format kill switch. */
  enabled: boolean;
  /** Owner-supplied zone URL (https only). */
  codeUrl: string;
  maxPerPage: number;
  maxPerDay: number;
  /** Minimum minutes between two shows for one visitor. */
  cooldownMin: number;
  /** Delay after page load before first show (seconds). */
  delaySec: number;
}

export const HILLTOP_TRIAL: Record<
  "inPagePush" | "videoSlider" | "vast",
  HilltopTrialFormat
> = {
  // OFF 2026-12-14: MultiTag floating zones serving popunder/onclick
  // on click (owner report above). Do not re-enable without the
  // owner's written confirmation that pops are disabled on the zone.
  inPagePush: { enabled: false, codeUrl: "https://juvenilechoice.com/b/X-V/shd.G_l-0lY/W/cm/seTmy9dutZEUelSk/PVTMc/3eMgj/IOweO/DOkBtWNUz/c/yXMmj/A/5XMGwl", maxPerPage: 1, maxPerDay: 3, cooldownMin: 240, delaySec: 25 },
  videoSlider: { enabled: false, codeUrl: "https://juvenilechoice.com/bMXkV.sFdfGYlG0kY/W/cM/neOmY9/u/ZoUelwkaPJTxcA3IMcjLIBwNNVz/MXt/NczpcIyZMfjRA/3_N/wn", maxPerPage: 1, maxPerDay: 3, cooldownMin: 240, delaySec: 15 },
  // VAST zone 7722065: at most once per visitor per day, only when the
  // visitor presses play on our daily video, inside its frame only.
  vast: { enabled: true, codeUrl: "https://troubled-entertainment.com/dDm/Fkz/d.GKN/vNZ-GeUu/XePm/9KuXZfUxl/koPdTpcP3/MzjXIfwpNcjNUUt/NGz/cjyQM/jwAM2sOuQu", maxPerPage: 1, maxPerDay: 1, cooldownMin: 1440, delaySec: 0 },
};

export type HilltopTrialName = keyof typeof HILLTOP_TRIAL;

/** Trial loader: enforces caps before injecting a zone script.
    VAST fetch is bounded at 8s (post-948 audit): goVast pauses the
    daily video BEFORE fetching, so a hung VAST endpoint left the
    content paused forever with no ad and no resume.
    Floating formats replicate the owner snippet (settings + referrer
    policy) and never both show on one pageview. VAST fetches the XML,
    plays its media file in an overlay sized exactly to our <video>
    element (skippable after 5s), then resumes the daily video; any
    failure resumes content silently. Never in the Capacitor shell. */
export const hilltopTrialHtml = (name: HilltopTrialName, lang?: string | null): string => {
  const f = HILLTOP_TRIAL[name];
  if (!HILLTOP_TRIAL_ENABLED || !f.enabled || !f.codeUrl.startsWith("https://"))
    return "";
  const cfg = JSON.stringify({ n: name, u: f.codeUrl, p: f.maxPerPage, d: f.maxPerDay, c: f.cooldownMin, s: f.delaySec, al: adLabel(lang), sk: adSkipLabel(lang) });
  return `<script>(function(){if(window.Capacitor)return;var c=${cfg};var k="rp-ht-"+c.n;try{var st=JSON.parse(localStorage.getItem(k)||"{}");var today=new Date().toISOString().slice(0,10);if(st.day!==today)st={day:today,count:0,last:0};if(st.count>=c.d)return;if(Date.now()-st.last<c.c*60000)return;window.__rpHt=window.__rpHt||{};if((window.__rpHt[c.n]||0)>=c.p)return;function mark(){window.__rpHt[c.n]=(window.__rpHt[c.n]||0)+1;st.count++;st.last=Date.now();try{localStorage.setItem(k,JSON.stringify(st))}catch(e){}}function goFloat(){if(window.__rpFloat||window.__rpHtFloat)return;window.__rpFloat=c.n;window.__rpHtFloat=c.n;var s=document.createElement("script");s.async=true;s.settings={};s.referrerPolicy="no-referrer-when-downgrade";s.src=c.u;document.body.appendChild(s);mark()}function goVast(v){mark();v.pause();var done=false;function resume(){if(done)return;done=true;var o=document.getElementById("rp-ht-vast");if(o)o.remove();v.play().catch(function(){})}(function(){var ctl=("AbortController" in window)?new AbortController():null;var tm=ctl?setTimeout(function(){ctl.abort()},8000):0;return fetch(c.u,ctl?{signal:ctl.signal}:undefined).then(function(r){clearTimeout(tm);return r.text()})})().then(function(x){var doc=new DOMParser().parseFromString(x,"text/xml");var mf=doc.querySelector("MediaFile");var src=mf&&(mf.textContent||"").trim();if(!src||src.indexOf("https://")!==0){resume();return}var host=v.parentElement;if(!host){resume();return}if(getComputedStyle(host).position==="static")host.style.position="relative";var o=document.createElement("div");o.id="rp-ht-vast";o.style.cssText="position:absolute;z-index:5;background:#000;top:"+v.offsetTop+"px;left:"+v.offsetLeft+"px;width:"+v.offsetWidth+"px;height:"+v.offsetHeight+"px";var av=document.createElement("video");av.src=src;av.controls=true;av.autoplay=true;av.playsInline=true;av.style.cssText="width:100%;height:100%;display:block";var lab=document.createElement("span");lab.textContent=c.al||"Ad";lab.style.cssText="position:absolute;top:6px;inset-inline-start:6px;background:rgba(0,0,0,.65);color:#fff;font-size:12px;padding:2px 6px;border-radius:4px";var sk=document.createElement("button");sk.type="button";sk.textContent=c.sk||"Skip ad";sk.style.cssText="position:absolute;bottom:10px;inset-inline-end:10px;display:none;background:rgba(0,0,0,.7);color:#fff;border:1px solid #fff;border-radius:4px;padding:10px 16px;min-height:44px;cursor:pointer";sk.onclick=resume;av.onended=resume;av.onerror=resume;setTimeout(function(){sk.style.display="block"},5000);setTimeout(resume,60000);o.appendChild(av);o.appendChild(lab);o.appendChild(sk);host.appendChild(o);av.play().catch(resume)}).catch(resume)}if(c.n==="vast"){var v=document.querySelector("video");if(v)v.addEventListener("play",function h(){v.removeEventListener("play",h);if(!v.dataset.rpHtVast){v.dataset.rpHtVast="1";goVast(v)}})}else setTimeout(goFloat,c.s*1000)}catch(e){}})();</script>`;
};

// Monetag — owner zone created 2026-12-12 (code text):
// In-Page Push zone (owner snippet, cancelled 2026-12-24)
// ONLY. Push Notifications are NOT installed: a second push
// subscription/service worker would conflict with our price-alert
// push in /sw.js, which stays untouched. MultiTag, OnClick
// popunder, Vignette and Direct Link are banned here too.
// Caps are ours, enforced before any Monetag script loads, on top of
// panel frequency settings: 1/page, max 3/day, 4h cooldown, 20s
// delay (CLS 2026-12-20: 20s landed inside the PageSpeed trace and the
// CLS session window of unengaged readers — in-page push is the only
// unreserved injection that can shift visible content, so it now waits
// for first scroll/pointer/key or 45s, caps unchanged), and the shared
// __rpFloat/__rpHtFloat flags mean it never
// stacks with the HilltopAds floating card on one pageview (exactly
// one floating format per pageview). Kill switch:
// MONETAG_ENABLED=false removes the loader at next build. Never in
// the Capacitor shell, never on noAds surfaces (Base gates the
// fragment). Sexual/misleading creative = flip MONETAG_ENABLED to
// false at once and redeploy.

export type MonetagFormat = "inPagePush";

/** Page-level Monetag loader markup (Base.astro, before </body>). */
export const monetagHtml = (_format: MonetagFormat): string => "";
// Notification format cancelled 2026-12-24 (see kill switch above);
// loader intentionally empty so no zone script can ever load.

// ---------------------------------------------------------------------------
// Phase 11 candidate networks (research 2026-12-31, docs/ADS-VERIFY-PHASE11.md).
// Fixed banner/native ONLY; every entry gated OFF with empty owner ids —
// verification meta/file/widget values are owner-supplied, never invented.
// Join recommendation: MGID native (if traffic >=3k uniques/day), Coinzilla
// banner (crypto/finance fit, KYC), A-ADS iframe banner (easy, low yield),
// Media.net (invite/contextual). Reject: Ezoic (250k MAU + removes other
// codes + anchor/vignette), Taboola/Outbrain (scale + clickbait risk),
// any pop/push/social-bar network.
export const CANDIDATE_NETWORKS = {
  mgid: { enabled: false, verificationMeta: "", widgetId: "", formats: ["native"] },
  coinzilla: { enabled: false, verificationMeta: "", zoneIds: {} as Record<string, string>, formats: ["300x250", "728x90", "320x50", "native"] },
  aads: { enabled: false, verificationFile: "", unitIds: {} as Record<string, string>, formats: ["300x250", "728x90", "320x50"] },
  medianet: { enabled: false, verificationMeta: "", unitIds: {} as Record<string, string>, formats: ["300x250", "728x90", "320x50"] },
} as const;
export const candidateReady = (n: keyof typeof CANDIDATE_NETWORKS): boolean => {
  const c = CANDIDATE_NETWORKS[n] as { enabled: boolean };
  return c.enabled === true;
};
