import test from "node:test"; import assert from "node:assert"; import fs from "node:fs";
const css = fs.readFileSync("web/src/styles/global.css", "utf8");
const base = fs.readFileSync("web/src/layouts/Base.astro", "utf8");
const asset = fs.readFileSync("web/src/components/AssetPage.astro", "utf8");
const live = fs.readFileSync("web/src/scripts/live.ts", "utf8");

test("bottom nav: fixed height, single-line ellipsised labels, full label in title", () => {
  assert.match(css, /\.bnav\{height:calc\(56px \+ env\(safe-area-inset-bottom\)\)\}/);
  assert.match(css, /\.bnav-lab\{display:block;max-width:100%;white-space:nowrap;overflow:hidden;text-overflow:ellipsis/);
  assert.equal((base.match(/class="bnav-lab bnav-l"/g) || []).length, 5);
  for (const k of ["nav_all", "wl_title", "alerts_title", "cat_more"])
    assert.ok(base.includes(`title={t(lang, "${k}")}`), `bnav title ${k}`);
  assert.match(css, /\.bnav a\.on,\.bnav button\.on\{box-shadow:inset 0 3px 0 var\(--c1\)\}/);
});

test("bottom nav labels: short labels for all 97 langs via bnav-labels", () => {
  const labels = fs.readFileSync("web/src/lib/bnav-labels.ts", "utf8");
  assert.match(base, /bnavLabels\(lang\)\.home/);
  assert.ok(!base.includes('"الرئيسية" : "Home"'), "hardcoded Home fallback gone");
  assert.ok(labels.length > 1000);
});

test("desktop nav scroller: edge fade only where items are hidden, RTL mirrored", () => {
  assert.match(base, /hdNav\.dataset\.navFade/);
  assert.match(base, /addEventListener\("scroll", syncNavFade/);
  for (const v of ["end", "start", "both"]) {
    assert.ok(css.includes(`.hd-nav .nav[data-nav-fade="${v}"]{mask-image:`), `fade ${v}`);
    assert.ok(css.includes(`[dir="rtl"] .hd-nav .nav[data-nav-fade="${v}"]{mask-image:`), `rtl fade ${v}`);
  }
  assert.match(css, /\.hd-nav \.nav\{scroll-padding-inline:28px/);
});

test("share: intents behind Share button disclosure, noscript unhides", () => {
  assert.match(asset, /id="share-row" hidden/);
  assert.match(asset, /aria-expanded="false" aria-controls="share-row"/);
  assert.match(live, /shareRow\.hidden = !shareRow\.hidden/);
  assert.match(live, /shareBtn\.setAttribute\("aria-expanded"/);
  assert.match(base, /#share-row\{display:flex!important\}/);
  // native share path unchanged and still first
  assert.ok(live.indexOf("navigator.share({") < live.indexOf("shareRow.hidden"), "native share first");
});

test("header/search icons are inline SVG, no glyph/emoji icons left", () => {
  for (const glyph of ["☰", "▾", "◐", "🔍"]) {
    assert.ok(!base.includes(glyph), `Base glyph ${glyph}`);
    assert.ok(!asset.includes(glyph), `AssetPage glyph ${glyph}`);
  }
  assert.match(base, /id="mnav-btn"[^>]*><svg/);
  assert.match(base, /id="theme-btn"[^>]*><svg/);
  assert.equal((base.match(/class="dd-cv" aria-hidden="true"><svg/g) || []).length, 2);
  assert.match(asset, /class="sr-ic" aria-hidden="true"><svg/);
  assert.match(css, /\.hd \.ic svg\{width:20px;height:20px/);
  assert.match(css, /\[dir="rtl"\] \.nvd \.nvarr svg\{transform:scaleX\(-1\)\}/);
});
