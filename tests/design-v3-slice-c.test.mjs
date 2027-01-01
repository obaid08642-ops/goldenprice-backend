import test from "node:test"; import assert from "node:assert"; import fs from "node:fs";
const css = fs.readFileSync("web/src/styles/global.css", "utf8");
const render = fs.readFileSync("web/src/lib/render.ts", "utf8");
const base = fs.readFileSync("web/src/layouts/Base.astro", "utf8");

test("V3 top bar: 58px navy + 2px gold, one desktop row", () => {
  assert.match(css, /--hd:#141d33/);
  assert.doesNotMatch(css, /--hd:#080d1a/);
  assert.match(css, /\.hd\{border-bottom:2px solid var\(--c1\);border-image:none/);
  assert.match(css, /@media\(min-width:901px\)\{\.hd-in\{height:58px;flex-wrap:nowrap\}\}/);
});

test("V3 ticker: card strip 14px, arrows + signed pct", () => {
  assert.match(css, /\.tk\{background:var\(--card\);color:var\(--fg\);border:0;border-bottom:1px solid var\(--line\);border-radius:0/);
  assert.match(render, /▲ /); assert.match(render, /▼ /);
  assert.match(render, /aria-hidden="true">\$\{it\.changePct > 0/);
});

test("V3 type scale only: 12/13/14/16/20/28 (+36 small hero, 54 hero cap)", () => {
  const sizes = [...css.matchAll(/font-size:([0-9.]+)px/g)].map((m) => m[1]);
  assert.deepEqual([...new Set(sizes)].sort(), ["12", "13", "14", "16", "20", "28", "36"]);
  assert.match(css, /clamp\(42px,6vw,54px\)/);
  assert.match(css, /--fs1:12px;--fs2:13px;--fs3:14px;--fs4:16px;--fs5:20px;--fs6:28px/);
});

test("V3 shaded gold table headers, unified cell padding incl. withrail", () => {
  assert.match(css, /--thbg:linear-gradient\(180deg,#f3e8c8,#ecdcae\);--thfg:#453709/);
  assert.match(css, /table thead th\{border-bottom:3px solid #a8841c;padding:12px 14px/);
  assert.match(css, /\.withrail td,\.withrail th\{padding:12px 14px;font-size:var\(--fs3\)\}/);
});

test("V3 karat-21 highlight: pale row, edge bar first cell only, khist 21K column", () => {
  assert.equal((render.match(/k===21\?' class="hl"'/g) || []).length, 4);
  assert.match(render, /r\.k===21\?' class="hl"'/);
  assert.match(css, /tbody tr\.hl td,tbody tr\.hl th\{background:#f7ecc9/);
  assert.match(css, /tbody tr\.hl td:first-child,tbody tr\.hl th:first-child\{box-shadow:inset 4px 0 0 #a8841c\}/);
  assert.match(css, /#khist tbody td:nth-child\(4\)\{background:#f7ecc9/);
});

test("V3 bottom nav mobile only, card bar, incl. rp-app", () => {
  assert.match(css, /\.bnav\{display:none\}/);
  assert.match(css, /@media\(max-width:767px\)\{\n  \.bnav\{background:var\(--card\)/);
  assert.match(css, /@media\(min-width:768px\)\{\n  html\.rp-app \.bnav\{display:none\}/);
  assert.match(base, /<nav class="bnav"/);
});
