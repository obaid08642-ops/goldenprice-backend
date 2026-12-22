// Package 127: embed-badge hardening.
// - sanitizeBadgeConfig threw TypeError when variants was a string
//   (`v in "x"`), so a poisoned kv config crashed every badge route.
// - badgeEnabled accepted ANY variant string (junk/constructor), so an
//   unknown ?variant= hijacked the legacy card into a 400 instead of
//   falling through, and minted junk cache keys.
// - factor-estimate overflow: converted * huge finite factor rendered
//   "∞ EGP" (the one path without the finite/positive guard).
// - changePct NaN/Infinity rendered literally; snippet attributes
//   (sym/variant/cc/href) were interpolated unescaped.
import test from "node:test";
import assert from "node:assert/strict";
import {
  sanitizeBadgeConfig, badgeEnabled, buildBadgePayload,
  buildSnippet, renderBadgeHtml, renderBadgeSvg,
} from "../embed-badge.js";

const goldDeps = (over = {}) => ({
  asset: { sym: "GOLD", slug: "gold", name: "Gold" },
  item: { price: 2600, changePct: 1.5 },
  rates: { EGP: 50 },
  ...over,
});

test("sanitize: non-object variants never throws, defaults kept", () => {
  for (const variants of ["x", 7, true]) {
    const { config, errors } = sanitizeBadgeConfig({ enabled: true, variants });
    assert.equal(config.enabled, true);
    assert.deepEqual(config.variants, { "gold-gram": true, fuel: true, spot: true });
    assert.ok(errors.length >= 1, `variants=${String(variants)} must report an error`);
  }
  const ok = sanitizeBadgeConfig({ enabled: true, variants: { fuel: false } });
  assert.equal(ok.config.variants.fuel, false);
  assert.equal(ok.config.variants.spot, true);
  assert.deepEqual(ok.errors, []);
});

test("badgeEnabled: only the three known variants can be enabled", () => {
  const cfg = { enabled: true, variants: { "gold-gram": true, fuel: false, spot: true } };
  assert.equal(badgeEnabled(cfg, "gold-gram"), true);
  assert.equal(badgeEnabled(cfg, "fuel"), false);
  assert.equal(badgeEnabled(cfg, "junk123"), false);
  assert.equal(badgeEnabled(cfg, "constructor"), false);
  assert.equal(badgeEnabled(cfg, ""), false);
  assert.equal(badgeEnabled({ enabled: false, variants: {} }, "spot"), false);
});

test("factor overflow falls back to the labelled converted price, never ∞", () => {
  const p = buildBadgePayload(
    { variant: "gold-gram", cc: "EG", lang: "en", karat: 24 },
    goldDeps({ localFactors: { EG: { goldGram: { factor: 1e308, date: "2026-12-10" } } } }),
  );
  assert.equal(p.basis, "converted");
  assert.ok(Number.isFinite(p.value) && p.value > 0);
  assert.ok(!p.valueText.includes("∞"));
  const sane = buildBadgePayload(
    { variant: "gold-gram", cc: "EG", lang: "en", karat: 24 },
    goldDeps({ localFactors: { EG: { goldGram: { factor: 1.035, date: "2026-12-10" } } } }),
  );
  assert.equal(sane.basis, "factor-estimate");
});

test("poisoned rates/prices cannot multiply into a fake positive price", () => {
  const neg = buildBadgePayload(
    { variant: "gold-gram", cc: "EG", lang: "en", karat: 24 },
    goldDeps({ item: { price: -2600 }, rates: { EGP: -50 } }),
  );
  assert.equal(neg.status, 503);
  const strRate = buildBadgePayload(
    { variant: "spot", cc: "EG", lang: "en" },
    { asset: { sym: "BTC", slug: "bitcoin", name: "Bitcoin", units: [{ key: "coin", f: 1 }] },
      item: { price: 100 }, rates: { EGP: "50" } },
  );
  assert.equal(strRate.status, 503);
});

test("board: negative gram row does not poison a valid published karat", () => {
  const p = buildBadgePayload(
    { variant: "gold-gram", cc: "EG", lang: "en", karat: 21 },
    goldDeps({ goldPremium: { EG: { cur: "EGP", src: "board", date: "2026-12-20",
      grams: { "21": -5, "24": 4800 } } } }),
  );
  assert.equal(p.basis, "board");
  assert.equal(p.derived, true);
  assert.ok(Math.abs(p.value - 4200) < 1e-9);
});

test("changePct: non-finite is dropped, finite kept, render never prints NaN/∞", () => {
  for (const changePct of [NaN, Infinity, -Infinity, "1.5"]) {
    const p = buildBadgePayload(
      { variant: "gold-gram", cc: "EG", lang: "en", karat: 24 },
      goldDeps({ item: { price: 2600, changePct } }),
    );
    assert.equal(p.changePct, null, `changePct=${String(changePct)}`);
  }
  const html = renderBadgeHtml({ lang: "en", title: "t", valueText: "1 EGP", note: "n",
    href: "/", powered: "p", changePct: Infinity });
  assert.ok(!html.includes("Infinity") && !html.includes("NaN"));
  const svg = renderBadgeSvg({ lang: "en", title: "t", valueText: "1 EGP", note: "n",
    href: "/", powered: "p", changePct: NaN });
  assert.ok(!svg.includes("NaN"));
});

test("snippet: attribute values are escaped, normal snippet unchanged", () => {
  const evil = buildSnippet({ method: "script", sym: 'x"><script>alert(1)</script>',
    variant: 'spot" onx="y', cc: 'EG"><b>', lang: "en" });
  assert.ok(!evil.includes("<script>alert(1)</script>\""), evil);
  assert.ok(!evil.includes('onx="y"'), evil);
  const img = buildSnippet({ method: "img", sym: "GOLD", variant: "gold-gram", cc: "EG",
    lang: "ar", karat: 21, href: 'https://x/" onclick="evil()', title: "Gold" });
  assert.ok(!img.includes('onclick="evil()"'), img);
  const normal = buildSnippet({ method: "script", sym: "GOLD", variant: "gold-gram",
    cc: "EG", lang: "ar", karat: 21 });
  assert.equal(normal,
    '<div data-gp-widget="GOLD" data-variant="gold-gram" data-cc="EG" data-lang="ar" data-karat="21"></div>\n' +
    '<script async src="https://radarprice.org/widget.js"></script>');
});
