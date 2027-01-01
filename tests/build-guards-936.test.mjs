import test from "node:test"; import assert from "node:assert"; import fs from "node:fs"; import path from "node:path";
// #936 publish-build guard failures, root-caused:
// 1. check-seo pinned the exact pre-#936 head noscript string, but #936
//    added the no-JS #share-row reveal to that block.
// 2. check-a11y requires every decorative <svg> itself to be aria-hidden;
//    #936's new chevron/arrow/search icons only hid the wrapping span.
// 3. The biometric toggle was inserted INSIDE the my-gold weight <label>
//    (nested label = invalid HTML, breaks mg-qty's label association);
//    it belongs in the notifications form.
const read = (f) => fs.readFileSync(f, "utf8");

test("head noscript pins both hist-hide and share-row reveal", () => {
  const rule = "<noscript><style>#hist,#khist{display:none}#share-row{display:flex!important}</style></noscript>";
  assert.ok(read("web/src/layouts/Base.astro").includes(rule), "Base noscript rule");
  assert.ok(read("web/scripts/check-seo.mjs").includes(rule), "check-seo pins the same rule");
});

test("every svg in web/src is aria-hidden or a named role=img", () => {
  const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]);
  const bad = [];
  for (const f of walk("web/src").filter((f) => /\.(astro|ts)$/.test(f)))
    for (const m of read(f).matchAll(/<svg\b[^>]*>/g))
      if (!/aria-hidden="true"/.test(m[0]) && !(/role="img"/.test(m[0]) && /aria-label/.test(m[0]))) bad.push(`${f}: ${m[0].slice(0, 80)}`);
  assert.deepEqual(bad, []);
});

test("mg-qty labelled, biometric toggle in notifications form, no nested label", () => {
  const mg = read("web/src/pages/[lang]/my-gold.astro");
  assert.match(mg, /id="mg-qty" aria-label=\{t\(lang, "mg_weight"\)\}/);
  assert.ok(mg.indexOf('id="nt-biometric-row"') > mg.indexOf('id="notifications"'), "biometric row after notifications section opens");
  assert.ok(mg.indexOf('id="nt-biometric-row"') > mg.indexOf('id="nt-form"'), "biometric row inside nt-form");
  // No <label> opened inside another unclosed <label> in the add form.
  const form = mg.slice(mg.indexOf('id="mg-form"'), mg.indexOf("</form>", mg.indexOf('id="mg-form"')));
  let depth = 0;
  for (const m of form.matchAll(/<label\b|<\/label>/g)) { depth += m[0] === "</label>" ? -1 : 1; assert.ok(depth <= 1, "nested label in mg-form"); }
  assert.equal(depth, 0);
});
