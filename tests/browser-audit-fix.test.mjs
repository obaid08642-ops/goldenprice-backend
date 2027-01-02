import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const read = (p) => readFileSync(new URL("../" + p, import.meta.url), "utf8");
test("chart plain wheel scrolls page, ctrl/pinch zooms", () => {
  const s = read("web/src/scripts/chart.ts");
  assert.match(s, /handleScroll: \{ mouseWheel: false/);
  assert.match(s, /vertTouchDrag: false/);
  assert.match(s, /!e\.ctrlKey && !e\.metaKey\) e\.stopPropagation/);
});
test("mega menu JS-owned, closes on scroll/resize/outside", () => {
  const s = read("web/src/layouts/Base.astro"), css = read("web/src/styles/global.css");
  assert.match(css, /\.nvp\.rp-open \.nvd\{display:grid\}/);
  assert.doesNotMatch(css, /\.nvp:hover \.nvd/);
  assert.match(s, /addEventListener\("scroll", \(\) => \{ if \(wrap\.classList\.contains\("rp-open"\)\) unplace/);
  assert.match(s, /pointerdown/);
});
test("dropdown current row scrolled into panel middle", () => {
  const s = read("web/src/layouts/Base.astro");
  assert.match(s, /curRow\.offsetTop - panel\.clientHeight \/ 2/);
});
test("empty ad reserve verdicts patient; rail track filled-or-pending (2027-01-02 no-creative fix)", () => {
  const ads = read("web/src/lib/ads.ts"), css = read("web/src/styles/global.css"), base = read("web/src/layouts/Base.astro");
  assert.match(ads, /__rpDeadline=Date\.now\(\)\+8000/);
  assert.match(ads, /un-swept/); assert.doesNotMatch(ads, /swept-skip/);
  assert.ok(css.includes(':is([data-ad-filled="1"],[data-ad-pending="1"])'));
  assert.match(base, /sweepIv=setInterval\(sweep,2000\)\},8000\)/);
  assert.match(base, /clearInterval\(sweepIv\)/);
});
