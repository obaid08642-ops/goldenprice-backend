// node partners.test.mjs — partner config safety tests.
import assert from "node:assert";
import { defaultPartnerConfig, sanitizePartnerConfig, publicPartnerConfig, partnerPageType, PARTNER_REGISTRY } from "./partners.js";

// Ships with TradingView ON (owner affiliate link), everything else OFF.
const defPub = publicPartnerConfig(defaultPartnerConfig());
assert.equal(defPub.enabled, true);
assert.deepEqual(Object.keys(defPub.partners), ["tradingview"]);
assert.equal(defPub.partners.tradingview.link, "https://www.tradingview.com/?aff_id=1177360");
assert.equal(defPub.placements.tradable.primary, "tradingview");
assert.equal(defPub.placements.crypto.primary, "tradingview");
assert.ok(defPub.disclosure.ar.includes("رابط شريك"));

// Enabled partner without a link stays off and is reported.
let { config, errors } = sanitizePartnerConfig({ enabled: true, partners: { tradingview: { enabled: true, link: "" } } });
assert.equal(config.partners.tradingview.enabled, false);
assert.ok(errors.some((e) => e.includes("tradingview")));

// Non-https / junk links rejected.
({ config, errors } = sanitizePartnerConfig({ enabled: true, partners: { wise: { enabled: true, link: "http://wise.com/x" } } }));
assert.equal(config.partners.wise.enabled, false);
assert.ok(errors.some((e) => e.includes("wise")));

// Unknown partners and placements dropped.
({ config, errors } = sanitizePartnerConfig({ enabled: true, partners: { evilpop: { enabled: true, link: "https://x.example" } }, placements: { gold: { primary: "evilpop", secondary: "tradingview" } } }));
assert.equal(config.partners.evilpop, undefined);
assert.equal(config.placements.gold.primary, "bullionvault"); // default kept

// Happy path: real link + enable + master on => public view carries it,
// secondary identical to primary is cleared.
({ config } = sanitizePartnerConfig({
  enabled: true,
  partners: { tradingview: { enabled: true, link: "https://www.tradingview.com/?aff_id=REAL" }, bullionvault: { enabled: true, link: "https://www.bullionvaultaffiliate.com/OWNER/en" } },
  placements: { gold: { primary: "bullionvault", secondary: "bullionvault" } },
}));
const pub = publicPartnerConfig(config);
assert.equal(pub.enabled, true);
assert.equal(pub.placements.gold.primary, "bullionvault");
assert.equal(pub.placements.gold.secondary, "");
assert.equal(pub.placements.tradable.primary, "tradingview");
assert.ok(pub.disclosure.en.includes("Partner link") && pub.disclosure.ar.includes("رابط شريك"));

// Master switch off hides even configured partners.
config.enabled = false;
assert.equal(publicPartnerConfig(config).enabled, false);

// Page-type mapping.
assert.equal(partnerPageType({ sym: "GOLD", kind: "precious" }), "gold");
assert.equal(partnerPageType({ sym: "BTC", kind: "crypto" }), "crypto");
assert.equal(partnerPageType({ sym: "EURUSD", kind: "forex" }), "fx");
assert.equal(partnerPageType({ sym: "AAPL", kind: "stock" }), "stock");
assert.equal(partnerPageType({ sym: "WTI", kind: "energy" }), "tradable");

// Copy upgrade: every partner carries encouraging title/body/CTA in ar+en,
// the «اضغط هنا / Click here» call to action, and NO discount/profit claim
// (TradingView $15 next-plan benefit exists but Rule 1.10 bars advertising
// discounts without written authorisation — see partners.js header).
for (const p of PARTNER_REGISTRY) {
  for (const k of ["titleEn", "titleAr", "bodyEn", "bodyAr", "ctaEn", "ctaAr"]) assert.ok(p[k]?.trim(), `${p.id}.${k} missing`);
  assert.ok(p.ctaAr.includes("اضغط هنا"), `${p.id} ctaAr lacks اضغط هنا`);
  assert.ok(p.ctaEn.includes("Click here"), `${p.id} ctaEn lacks Click here`);
  const all = [p.titleEn, p.titleAr, p.bodyEn, p.bodyAr, p.ctaEn, p.ctaAr].join(" ");
  assert.ok(!/discount|\$15|خصم|guaranteed|مضمون|profit/i.test(all), `${p.id} copy carries a banned claim`);
}
// Owner 2026-12-11: TradingView headline drops «شريكنا / our partner»
// (disclosure below the card still says partner link); the live-charts
// body line stays. Plans sentence is neutral (monthly/annual plans and
// pricing on TradingView's website) — no discounts/offers wording, per
// TradingView partner Rule 1.10.
assert.equal(defPub.partners.tradingview.titleAr, "تداول مع TradingView");
assert.equal(defPub.partners.tradingview.titleEn, "Trade with TradingView");
assert.ok(!/شريكنا|our partner/i.test(defPub.partners.tradingview.titleAr + defPub.partners.tradingview.titleEn));
assert.ok(defPub.partners.tradingview.bodyAr.includes("رسوم بيانية مباشرة"));
assert.ok(defPub.partners.tradingview.bodyAr.includes("اطّلع على خطط TradingView الشهرية والسنوية وأسعارها الحالية على موقع TradingView."));
assert.ok(defPub.partners.tradingview.bodyEn.includes("See TradingView's current monthly and annual plans and pricing on its website."));
assert.ok(!/discount|offer|خصم|عرض خاص/i.test(defPub.partners.tradingview.bodyAr + defPub.partners.tradingview.bodyEn));
assert.ok(defPub.disclosure.ar.includes("رابط شريك"));
assert.ok(defPub.partners.tradingview.ctaAr.includes("اضغط هنا"));
// Crypto buttons are the same card: crypto primary TradingView carries the
// upgraded copy; enabling Ledger (crypto secondary) exposes its copy too.
({ config } = sanitizePartnerConfig({ enabled: true, partners: { tradingview: { enabled: true, link: "https://www.tradingview.com/?aff_id=REAL" }, ledger: { enabled: true, link: "https://shop.ledger.com/?r=REAL" } } }));
const pubCrypto = publicPartnerConfig(config);
assert.equal(pubCrypto.placements.crypto.primary, "tradingview");
assert.equal(pubCrypto.placements.crypto.secondary, "ledger");
assert.ok(pubCrypto.partners.ledger.titleAr.includes("شريكنا") && pubCrypto.partners.ledger.ctaEn.includes("Click here"));


// Promotion (owner 2027-01-02): TradingView is the top card under the
// chart. Default gold/fx/stock primaries (BullionVault/Wise/
// StockAnalysis) ship disabled with no link, so the TradingView
// secondary is promoted to primary and cleared from secondary (no
// duplicate lower button).
for (const pt of ["gold", "fx", "stock"]) {
  assert.equal(defPub.placements[pt].primary, "tradingview", `${pt} primary promoted`);
  assert.equal(defPub.placements[pt].secondary, "", `${pt} secondary cleared after promotion`);
}
// Stored live config shape (2027-01-02 /api/partners): primary unset,
// secondary tradingview -> promoted on gold/fx/stock.
({ config } = sanitizePartnerConfig({
  enabled: true,
  partners: { tradingview: { enabled: true, link: "https://www.tradingview.com/?aff_id=REAL" } },
  placements: {
    gold: { primary: "", secondary: "tradingview" },
    fx: { primary: "", secondary: "tradingview" },
    stock: { primary: "", secondary: "tradingview" },
    tradable: { primary: "tradingview", secondary: "" },
    crypto: { primary: "tradingview", secondary: "" },
  },
}));
const pubPromoted = publicPartnerConfig(config);
for (const pt of ["gold", "fx", "stock", "tradable", "crypto"]) {
  assert.equal(pubPromoted.placements[pt].primary, "tradingview", `${pt} primary`);
  assert.equal(pubPromoted.placements[pt].secondary, "", `${pt} no duplicate secondary`);
}
// Available primary keeps the top slot; secondary is NOT promoted.
({ config } = sanitizePartnerConfig({
  enabled: true,
  partners: {
    tradingview: { enabled: true, link: "https://www.tradingview.com/?aff_id=REAL" },
    bullionvault: { enabled: true, link: "https://www.bullionvaultaffiliate.com/OWNER/en" },
  },
  placements: { gold: { primary: "bullionvault", secondary: "tradingview" } },
}));
assert.equal(publicPartnerConfig(config).placements.gold.primary, "bullionvault");
assert.equal(publicPartnerConfig(config).placements.gold.secondary, "tradingview");
// Neither available -> both empty (no card, fallback ad slot shows).
({ config } = sanitizePartnerConfig({ enabled: true, partners: {}, placements: { gold: { primary: "bullionvault", secondary: "goldbroker" } } }));
assert.deepEqual(publicPartnerConfig(config).placements.gold, { primary: "", secondary: "" });
// Poisoned stored ids never promote through Object.prototype.
const poisoned = defaultPartnerConfig();
poisoned.placements.gold = { primary: "", secondary: "constructor" };
assert.deepEqual(publicPartnerConfig(poisoned).placements.gold, { primary: "", secondary: "" });

console.log("partners.test.mjs OK");
