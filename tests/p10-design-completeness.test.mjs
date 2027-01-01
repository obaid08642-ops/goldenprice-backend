import test from "node:test"; import assert from "node:assert"; import fs from "node:fs";
const css=fs.readFileSync("web/src/styles/global.css","utf8");
const base=fs.readFileSync("web/src/layouts/Base.astro","utf8");
test("V3 single stylesheet via single layout, both builds",()=>{
 assert.match(base,/import "\.\.\/styles\/global\.css"/);
 assert.match(css,/Design V3 \(owner-approved/);
 const cfg=fs.readFileSync("web/astro.config.mjs","utf8");
 assert.match(cfg,/world\.radarprice\.org/); assert.match(cfg,/BUILD_SET/);
});
test("zoom not locked, long-label and table wrap",()=>{
 assert.doesNotMatch(base,/maximum-scale|user-scalable=no/);
 assert.match(css,/\.bnav a,\.bnav button\{min-width:0;overflow-wrap:anywhere/);
 assert.match(css,/table thead th\{white-space:normal/);
 assert.match(css,/\.hd-in\{height:auto;min-height:58px/);
});
test("ads fixed, rails static in V3 layer",()=>{
 assert.match(css,/\.withrail>\.adrail,\.withrail>\.adrail2\{position:static/);
});
