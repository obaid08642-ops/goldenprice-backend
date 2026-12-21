import { test } from "node:test";
import assert from "node:assert/strict";
import { partnerPageType, sanitizePartnerConfig, publicPartnerConfig, MAX_PARTNER_LINK } from "../partners.js";

test("partnerPageType tolerates null/non-object input", () => {
  assert.equal(partnerPageType(null), "tradable");
  assert.equal(partnerPageType(undefined), "tradable");
  assert.equal(partnerPageType("GOLD"), "tradable");
  assert.equal(partnerPageType({ sym: "GOLD" }), "gold");
  assert.equal(partnerPageType({ kind: "crypto" }), "crypto");
});

test("oversize partner link is rejected, normal link kept", () => {
  const long = "https://example.com/" + "a".repeat(MAX_PARTNER_LINK);
  const r = sanitizePartnerConfig({ partners: { tradingview: { enabled: true, link: long } } });
  assert.equal(r.config.partners.tradingview.enabled, true); // default config retained
  assert.ok(r.config.partners.tradingview.link.length <= MAX_PARTNER_LINK);
  assert.ok(r.errors.some((e) => e.includes("max")));
  const ok = sanitizePartnerConfig({ partners: { tradingview: { enabled: true, link: "https://example.com/?aff=1" } } });
  assert.equal(ok.config.partners.tradingview.link, "https://example.com/?aff=1");
});

test("error messages cap echoed unknown ids", () => {
  const r = sanitizePartnerConfig({
    partners: { ["x".repeat(5000)]: { link: "" } },
    placements: { gold: { primary: "y".repeat(5000) } },
  });
  assert.ok(r.errors.length >= 2);
  for (const e of r.errors) assert.ok(e.length < 200, e.length);
});

test("public config drops oversize stored link", () => {
  const cfg = sanitizePartnerConfig({}).config;
  cfg.partners.tradingview = { enabled: true, link: "https://example.com/" + "a".repeat(MAX_PARTNER_LINK) };
  assert.equal(publicPartnerConfig(cfg).partners.tradingview, undefined);
});
