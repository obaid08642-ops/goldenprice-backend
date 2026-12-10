// node partners.test.mjs — partner config safety tests.
import assert from "node:assert";
import { defaultPartnerConfig, sanitizePartnerConfig, publicPartnerConfig, partnerPageType } from "./partners.js";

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

console.log("partners.test.mjs OK");
