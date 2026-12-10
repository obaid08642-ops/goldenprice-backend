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

export const PAGE_TYPES = ["tradable", "gold", "fx", "crypto", "stock"];

// Registry of programmes the owner decided to join. `pageTypes` is the
// default fit; the owner can reassign primary/secondary per page type in
// admin. `linkHint` tells the owner exactly what to paste.
export const PARTNER_REGISTRY = [
  { id: "tradingview", name: "TradingView", pageTypes: ["tradable", "gold", "fx", "crypto", "stock"], linkHint: "Partner link from tradingview.com/partner-program dashboard (URL with your partner ID)", ctaEn: "Trade with TradingView", ctaAr: "تداول مع TradingView" },
  { id: "bullionvault", name: "BullionVault", pageTypes: ["gold"], linkHint: "Referral link: https://www.bullionvaultaffiliate.com/YOURUSERNAME/en", ctaEn: "Buy physical gold on BullionVault", ctaAr: "اشترِ ذهبًا فعليًا عبر BullionVault" },
  { id: "goldbroker", name: "GoldBroker", pageTypes: ["gold"], linkHint: "Affiliate link from your GoldBroker partner account", ctaEn: "Buy & store gold with GoldBroker", ctaAr: "اشترِ وخزّن الذهب مع GoldBroker" },
  { id: "kinesis", name: "Kinesis", pageTypes: ["gold", "crypto"], linkHint: "Referrer link from your verified Kinesis account", ctaEn: "Gold-backed money on Kinesis", ctaAr: "نقود مدعومة بالذهب على Kinesis" },
  { id: "wise", name: "Wise", pageTypes: ["fx"], linkHint: "Partnerize tracking link for Wise", ctaEn: "Send money abroad with Wise", ctaAr: "حوّل أموالك للخارج مع Wise" },
  { id: "ledger", name: "Ledger", pageTypes: ["crypto"], linkHint: "Ledger affiliate link (Impact or in-house)", ctaEn: "Secure your crypto with Ledger", ctaAr: "أمّن عملاتك الرقمية مع Ledger" },
  { id: "trezor", name: "Trezor", pageTypes: ["crypto"], linkHint: "Trezor affiliate link", ctaEn: "Secure your crypto with Trezor", ctaAr: "أمّن عملاتك الرقمية مع Trezor" },
  { id: "stockanalysis", name: "StockAnalysis.com", pageTypes: ["stock"], linkHint: "StockAnalysis affiliate link", ctaEn: "Stock analysis on StockAnalysis.com", ctaAr: "تحليل الأسهم على StockAnalysis.com" },
  { id: "tipranks", name: "TipRanks", pageTypes: ["stock"], linkHint: "TipRanks affiliate link (Impact)", ctaEn: "Analyst ratings on TipRanks", ctaAr: "تقييمات المحللين على TipRanks" },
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

const isHttpsUrl = (s) => {
  try { return new URL(String(s)).protocol === "https:"; } catch { return false; }
};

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
    if (!known.has(id)) { errors.push(`unknown partner: ${id}`); continue; }
    const link = typeof v?.link === "string" ? v.link.trim() : "";
    if (link && !isHttpsUrl(link)) { errors.push(`${id}: link must be a valid https URL`); continue; }
    cfg.partners[id] = { enabled: v?.enabled === true && !!link, link };
    if (v?.enabled === true && !link) errors.push(`${id}: enabled but no link — kept off`);
  }
  for (const pt of PAGE_TYPES) {
    const pl = input.placements?.[pt];
    if (!pl) continue;
    for (const slot of ["primary", "secondary"]) {
      const id = typeof pl[slot] === "string" ? pl[slot] : "";
      if (id && !known.has(id)) { errors.push(`${pt}.${slot}: unknown partner ${id}`); continue; }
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
      partners[p.id] = { name: p.name, link: v.link, ctaEn: p.ctaEn, ctaAr: p.ctaAr };
    }
  }
  const placements = {};
  for (const pt of PAGE_TYPES) {
    const pl = cfg.placements?.[pt] || {};
    placements[pt] = {
      primary: partners[pl.primary] ? pl.primary : "",
      secondary: partners[pl.secondary] && pl.secondary !== pl.primary ? pl.secondary : "",
    };
  }
  return { enabled: Object.keys(partners).length > 0, placements, partners, disclosure: cfg.disclosure };
}

// Page-type classification shared by templates (kind from catalog.js).
export function partnerPageType({ sym = "", kind = "" } = {}) {
  if (sym === "GOLD" || sym === "SILVER") return "gold";
  if (kind === "crypto") return "crypto";
  if (kind === "forex") return "fx";
  if (kind === "stock" || kind === "index") return "stock";
  return "tradable";
}
