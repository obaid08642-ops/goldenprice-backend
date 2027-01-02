// Partner (affiliate) placements — owner-managed configuration.
//
// Design rules (monetisation reports 2026-12-10):
// - TradingView ships ON with the owner-supplied affiliate link
//   (2026-12-11); every other partner ships OFF with empty links.
//   Nothing else renders publicly until the owner enters a real
//   partner link AND enables the
//   placement in the admin dashboard. No fake IDs, no placeholder cards.
// - Density: at most ONE primary partner card (under the chart) plus ONE
//   small secondary button lower on the page, never adjacent to an
//   AdSense/Media.net AdSlot and never above the price hero. Google
//   policy allows affiliate links beside AdSense provided total ads do
//   not exceed content and placements do not mimic ad units; the
//   disclosure renders adjacent to every partner link.
// - Pop/push/vignette networks are owner-banned and have no registry
//   entry here by construction.
// - Copy honesty (verified 2026-12-11 on tradingview.com/partner-program
//   + /partner-rules, rules eff. 2026-10-30): a referred new user DOES get
//   a benefit — "Your audience gets a $15 discount on their next plan,
//   once they've bought their first" — but Rule 1.10 bars including
//   discounts/special offers in partner messages unless site-wide or
//   "specifically authorised by TradingView in writing", and Rule 1.4
//   bars exaggerated/misleading claims. So NO discount claim ships in
//   card copy until TradingView authorises it in writing; the card sells
//   the product, never a price cut, profit or guaranteed outcome.

export const PAGE_TYPES = ["tradable", "gold", "fx", "crypto", "stock"];

// Registry of programmes the owner decided to join. `pageTypes` is the
// default fit; the owner can reassign primary/secondary per page type in
// admin. `linkHint` tells the owner exactly what to paste.
export const PARTNER_REGISTRY = [
  { id: "tradingview", name: "TradingView", pageTypes: ["tradable", "gold", "fx", "crypto", "stock"], linkHint: "Partner link from tradingview.com/partner-program dashboard (URL with your partner ID)",
    titleEn: "Trade with TradingView", titleAr: "تداول مع TradingView",
    bodyEn: "Live charts and pro tools for every market — click through, create your account and follow the price like a trader. See TradingView's current monthly and annual plans and pricing on its website.",
    bodyAr: "رسوم بيانية مباشرة وأدوات احترافية لكل سوق — اضغط للانتقال، أنشئ حسابك وتابع السعر كالمتداولين. اطّلع على خطط TradingView الشهرية والسنوية وأسعارها الحالية على موقع TradingView.",
    ctaEn: "Click here — start with TradingView", ctaAr: "اضغط هنا — ابدأ مع TradingView" },
  { id: "bullionvault", name: "BullionVault", pageTypes: ["gold"], linkHint: "Referral link: https://www.bullionvaultaffiliate.com/YOURUSERNAME/en",
    titleEn: "Own real gold with our partner BullionVault", titleAr: "امتلك ذهبًا حقيقيًا مع شريكنا BullionVault",
    bodyEn: "Buy physical gold and store it in professional vaults — click through and open your account today.",
    bodyAr: "اشترِ ذهبًا فعليًا وخزّنه في خزائن احترافية — اضغط للانتقال وافتح حسابك اليوم.",
    ctaEn: "Click here — buy gold on BullionVault", ctaAr: "اضغط هنا — اشترِ الذهب عبر BullionVault" },
  { id: "goldbroker", name: "GoldBroker", pageTypes: ["gold"], linkHint: "Affiliate link from your GoldBroker partner account",
    titleEn: "Buy & store gold with our partner GoldBroker", titleAr: "اشترِ وخزّن الذهب مع شريكنا GoldBroker",
    bodyEn: "Physical gold bars and coins, stored securely for you — click through and get started today.",
    bodyAr: "سبائك وعملات ذهبية فعلية تُخزَّن بأمان لصالحك — اضغط للانتقال وابدأ اليوم.",
    ctaEn: "Click here — start with GoldBroker", ctaAr: "اضغط هنا — ابدأ مع GoldBroker" },
  { id: "kinesis", name: "Kinesis", pageTypes: ["gold", "crypto"], linkHint: "Referrer link from your verified Kinesis account",
    titleEn: "Gold-backed money with our partner Kinesis", titleAr: "نقود مدعومة بالذهب مع شريكنا Kinesis",
    bodyEn: "Hold and spend money backed by physical gold and silver — click through and open your account.",
    bodyAr: "احتفظ وأنفق نقودًا مدعومة بالذهب والفضة الفعليين — اضغط للانتقال وافتح حسابك.",
    ctaEn: "Click here — start with Kinesis", ctaAr: "اضغط هنا — ابدأ مع Kinesis" },
  { id: "wise", name: "Wise", pageTypes: ["fx"], linkHint: "Partnerize tracking link for Wise",
    titleEn: "Send money abroad with our partner Wise", titleAr: "حوّل أموالك للخارج مع شريكنا Wise",
    bodyEn: "International transfers at the real exchange rate — click through and see your rate before you send.",
    bodyAr: "تحويلات دولية بسعر الصرف الحقيقي — اضغط للانتقال وشاهد سعرك قبل أن ترسل.",
    ctaEn: "Click here — start with Wise", ctaAr: "اضغط هنا — ابدأ مع Wise" },
  { id: "ledger", name: "Ledger", pageTypes: ["crypto"], linkHint: "Ledger affiliate link (Impact or in-house)",
    titleEn: "Secure your crypto with our partner Ledger", titleAr: "أمّن عملاتك الرقمية مع شريكنا Ledger",
    bodyEn: "Keep your coins in your own hands with a hardware wallet — click through and choose yours today.",
    bodyAr: "احتفظ بعملاتك بين يديك بمحفظة أجهزة — اضغط للانتقال واختر محفظتك اليوم.",
    ctaEn: "Click here — shop Ledger wallets", ctaAr: "اضغط هنا — تسوّق محافظ Ledger" },
  { id: "trezor", name: "Trezor", pageTypes: ["crypto"], linkHint: "Trezor affiliate link",
    titleEn: "Secure your crypto with our partner Trezor", titleAr: "أمّن عملاتك الرقمية مع شريكنا Trezor",
    bodyEn: "Hold your own keys with a hardware wallet — click through and pick the model that fits you.",
    bodyAr: "احتفظ بمفاتيحك بنفسك بمحفظة أجهزة — اضغط للانتقال واختر الطراز المناسب لك.",
    ctaEn: "Click here — shop Trezor wallets", ctaAr: "اضغط هنا — تسوّق محافظ Trezor" },
  { id: "stockanalysis", name: "StockAnalysis.com", pageTypes: ["stock"], linkHint: "StockAnalysis affiliate link",
    titleEn: "Analyse stocks with our partner StockAnalysis.com", titleAr: "حلّل الأسهم مع شريكنا StockAnalysis.com",
    bodyEn: "Financials, forecasts and screening tools in one place — click through and dig into any stock.",
    bodyAr: "بيانات مالية وتوقعات وأدوات فرز في مكان واحد — اضغط للانتقال وتعمّق في أي سهم.",
    ctaEn: "Click here — start with StockAnalysis.com", ctaAr: "اضغط هنا — ابدأ مع StockAnalysis.com" },
  { id: "tipranks", name: "TipRanks", pageTypes: ["stock"], linkHint: "TipRanks affiliate link (Impact)",
    titleEn: "Analyst ratings with our partner TipRanks", titleAr: "تقييمات المحللين مع شريكنا TipRanks",
    bodyEn: "See what analysts rate and forecast before you decide — click through and check any stock.",
    bodyAr: "شاهد تقييمات المحللين وتوقعاتهم قبل أن تقرر — اضغط للانتقال وافحص أي سهم.",
    ctaEn: "Click here — start with TipRanks", ctaAr: "اضغط هنا — ابدأ مع TipRanks" },
];

export const DEFAULT_DISCLOSURE = {
  en: "Partner link — we may earn a commission if you sign up, at no extra cost to you.",
  ar: "رابط شريك — قد نحصل على عمولة إذا اشتركت، دون أي تكلفة إضافية عليك.",
};

// Default primary/secondary per page type (owner-editable in admin).
export const DEFAULT_PLACEMENTS = {
  tradable: { primary: "tradingview", secondary: "" },
  gold: { primary: "bullionvault", secondary: "tradingview" },
  fx: { primary: "wise", secondary: "tradingview" },
  crypto: { primary: "tradingview", secondary: "ledger" },
  stock: { primary: "stockanalysis", secondary: "tradingview" },
};

export const TRADINGVIEW_AFFILIATE_LINK = "https://www.tradingview.com/?aff_id=1177360";

export function defaultPartnerConfig() {
  return {
    enabled: true, // master switch ON: TradingView affiliate live (owner 2026-12-11)
    disclosure: { ...DEFAULT_DISCLOSURE },
    placements: structuredClone(DEFAULT_PLACEMENTS),
    partners: Object.fromEntries(
      PARTNER_REGISTRY.map((p) => [p.id, p.id === "tradingview"
        ? { enabled: true, link: TRADINGVIEW_AFFILIATE_LINK }
        : { enabled: false, link: "" }]),
    ),
  };
}

export const MAX_PARTNER_LINK = 2048;
const isHttpsUrl = (s) => {
  if (typeof s !== "string" || s.length > MAX_PARTNER_LINK) return false;
  try { return new URL(s).protocol === "https:"; } catch { return false; }
};
// Error strings echo owner-supplied ids; cap the echo so a sprayed config
// cannot make the admin response (or logs) carry megabyte "ids".
const echoId = (id) => String(id).slice(0, 64);

// Sanitise owner-supplied config. Unknown partners/page types are
// dropped; a partner can only be enabled with a real https link; a
// placement can only point at a registered partner. Returns
// { config, errors } — errors are human-readable for the admin UI.
export function sanitizePartnerConfig(input) {
  const errors = [];
  const cfg = defaultPartnerConfig();
  if (!input || typeof input !== "object") return { config: cfg, errors: ["config must be an object"] };
  cfg.enabled = input.enabled === true;
  const d = input.disclosure || {};
  for (const lang of ["en", "ar"]) {
    if (typeof d[lang] === "string" && d[lang].trim()) cfg.disclosure[lang] = d[lang].trim().slice(0, 300);
  }
  const known = new Set(PARTNER_REGISTRY.map((p) => p.id));
  for (const [id, v] of Object.entries(input.partners || {})) {
    if (!known.has(id)) { errors.push(`unknown partner: ${echoId(id)}`); continue; }
    const link = typeof v?.link === "string" ? v.link.trim() : "";
    if (link && !isHttpsUrl(link)) { errors.push(`${id}: link must be a valid https URL (max ${MAX_PARTNER_LINK} chars)`); continue; }
    cfg.partners[id] = { enabled: v?.enabled === true && !!link, link };
    if (v?.enabled === true && !link) errors.push(`${id}: enabled but no link — kept off`);
  }
  for (const pt of PAGE_TYPES) {
    const pl = input.placements?.[pt];
    if (!pl) continue;
    for (const slot of ["primary", "secondary"]) {
      const id = typeof pl[slot] === "string" ? pl[slot] : "";
      if (id && !known.has(id)) { errors.push(`${pt}.${slot}: unknown partner ${echoId(id)}`); continue; }
      cfg.placements[pt][slot] = id;
    }
    if (cfg.placements[pt].primary && cfg.placements[pt].primary === cfg.placements[pt].secondary) {
      cfg.placements[pt].secondary = "";
      errors.push(`${pt}: primary and secondary are the same partner — secondary cleared`);
    }
  }
  return { config: cfg, errors };
}

// Public view served to the site: only what may render. Master switch
// off, partner disabled, or empty link => absent. CTA copy comes from
// the registry (never owner-typed HTML).
export function publicPartnerConfig(cfg) {
  if (!cfg?.enabled) return { enabled: false, placements: {}, partners: {}, disclosure: cfg?.disclosure ?? DEFAULT_DISCLOSURE };
  const partners = {};
  for (const p of PARTNER_REGISTRY) {
    const v = cfg.partners?.[p.id];
    if (v?.enabled && isHttpsUrl(v.link)) {
      partners[p.id] = { name: p.name, link: v.link, titleEn: p.titleEn, titleAr: p.titleAr, bodyEn: p.bodyEn, bodyAr: p.bodyAr, ctaEn: p.ctaEn, ctaAr: p.ctaAr };
    }
  }
  const placements = {};
  for (const pt of PAGE_TYPES) {
    const pl = cfg.placements?.[pt] || {};
    // hasOwn, not truthiness: a poisoned stored config naming
    // "constructor"/"__proto__" would otherwise resolve through
    // Object.prototype and be served as a placement with no partner.
    const primary = Object.hasOwn(partners, pl.primary) ? pl.primary : "";
    const secondary = Object.hasOwn(partners, pl.secondary) ? pl.secondary : "";
    // Promotion (owner 2027-01-02: TradingView card at the top, under
    // the chart): when the configured primary partner is unavailable
    // (disabled, empty/invalid link, or unset — e.g. gold primary
    // BullionVault and fx primary Wise ship off with no link, and the
    // stored config had gold/fx/stock primary=""), the secondary is
    // promoted into the primary slot under the chart instead of
    // rendering only as the small lower button. The promoted partner
    // is cleared from secondary so it never renders twice. When the
    // primary IS available it keeps the top slot and the secondary
    // stays secondary, exactly as configured.
    placements[pt] = primary
      ? { primary, secondary: secondary !== primary ? secondary : "" }
      : { primary: secondary, secondary: "" };
  }
  return { enabled: Object.keys(partners).length > 0, placements, partners, disclosure: cfg.disclosure };
}

// Page-type classification shared by templates (kind from catalog.js).
export function partnerPageType(input = {}) {
  const { sym = "", kind = "" } = input && typeof input === "object" ? input : {};
  if (sym === "GOLD" || sym === "SILVER") return "gold";
  if (kind === "crypto") return "crypto";
  if (kind === "forex") return "fx";
  if (kind === "stock" || kind === "index") return "stock";
  return "tradable";
}
