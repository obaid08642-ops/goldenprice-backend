// Deep UI/UX audit post-#941 (2027-01-02): remaining code-fixable defects
// after verifying #935-#941 already fixed share-row disclosure, short
// bnav labels 97/97, chart plain-wheel, mega-menu stuck state, dropdown
// current-row scroll and 97/215 payloads on both domains (HTTP-checked).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const read = (p) => readFileSync(new URL("../" + p, import.meta.url), "utf8");
const css = read("web/src/styles/global.css");
const base = read("web/src/layouts/Base.astro");
const asset = read("web/src/components/AssetPage.astro");
const live = read("web/src/scripts/live.ts");

test("desktop nav one nowrap scroller row, no third header row", () => {
  assert.ok(css.includes(".hd-nav .nav{flex-wrap:nowrap;overflow-x:auto;overflow-y:hidden}"));
  assert.ok(css.includes(".hd-nav .nav>*{flex:none}"));
  // fade cue still wired for the scroller it now actually measures
  assert.match(base, /hdNav\.dataset\.navFade/);
});

test("tablet 768-900: nav row only, no duplicate hamburger/empty column", () => {
  assert.match(css, /@media\(min-width:768px\) and \(max-width:900px\)\{\n  \.hd \.mnav\{display:none\}/);
  assert.ok(css.includes('grid-template-areas:"brand country lang theme"}'));
});

test("mega menu: aria state, category anchor, touch first-tap opens", () => {
  assert.match(base, /class="nvt" aria-haspopup="true" aria-expanded="false"/);
  // check-a11y: aria-expanded requires aria-controls naming the panel id
  assert.ok(base.includes('aria-controls={"nvd-" + k}'));
  assert.ok(base.includes('<div class="nvd" id={"nvd-" + k}>'));
  assert.match(base, /trigger\.setAttribute\("aria-expanded", "true"\)/);
  assert.match(base, /trigger\.setAttribute\("aria-expanded", "false"\)/);
  assert.ok(base.includes('class="nvi nvall" href={lh(url(lang, country.code)) + "#cat-" + k}'));
  assert.match(base, /matchMedia\("\(hover: none\)"\)\.matches && !wrap\.classList\.contains\("rp-open"\)/);
});

test("share: disclosure XOR clipboard, native drops disclosure attrs", () => {
  assert.match(live, /if \(navigator\.share\) \{ shareBtn\.removeAttribute\("aria-expanded"\)/);
  assert.match(live, /shareRow\.hidden = !shareRow\.hidden; shareBtn\.setAttribute\("aria-expanded", String\(!shareRow\.hidden\)\); return;/);
  assert.ok(!live.includes('span.textContent = "✓"'), "no check glyph flash");
});

test("glyph icons: close/check are inline SVG in header/footer/geo", () => {
  for (const glyph of ["×</button>", 'ck.textContent = "✓"']) {
    assert.ok(!base.includes(glyph), `Base ${glyph}`);
    assert.ok(!asset.includes(glyph), `AssetPage ${glyph}`);
  }
  assert.match(base, /id="pwa-x"[^>]*><svg/);
  assert.match(base, /id="apppop-x"[^>]*><svg/);
  assert.match(asset, /id="geo-x"[^>]*><svg/);
  assert.ok(css.includes(".dd-ck svg{width:16px"));
});

test("dropdown compact: 48px search, desktop panel capped 72dvh", () => {
  assert.ok(css.includes(".dd-si{min-height:48px}"));
  assert.ok(css.includes("@media(min-width:901px){.dd-p{max-height:min(72dvh,520px)}}"));
  // payload completeness source: full catalogue both builds
  assert.match(base, /const langOpts = ALL_LANGS\.map/);
  assert.match(base, /const countryOpts = COUNTRIES\.map/);
});

test("footer langs labelled; chart ranges SSR aria-pressed incl 1Y", () => {
  assert.ok(base.includes('<span class="ft-langs-h">{t(lang, "language")}</span>'));
  assert.ok(asset.includes('<button data-days="365" type="button" aria-pressed="false">'));
  assert.ok(asset.includes('<button data-days="365" class="on" type="button" aria-pressed="true">'));
  assert.ok(asset.includes('<button data-days="1" class="on" type="button" aria-pressed="true">'));
});

test("bnav More aria syncs when panel closes via Escape", () => {
  assert.match(base, /querySelector\("\[data-bnav-more\]"\)\?\.setAttribute\("aria-expanded", "false"\)/);
});
