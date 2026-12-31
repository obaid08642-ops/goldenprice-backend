import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
const read=(p)=>fs.readFileSync(new URL("../"+p,import.meta.url),"utf8");
test("native container ids unique per slot, loader renames to exact",()=>{
 const t=read("web/src/lib/ads.ts");
 assert.match(t,/containerId\}-\$\{name\}/);
 assert.match(t,/data-ad-native-container/);
 assert.match(t,/nc\.id=nc\.getAttribute/);
});
test("legal breadcrumb home-country",()=>{
 assert.match(read("web/src/pages/[lang]/[legal].astro"),/country\.code\.toLowerCase\(\)/);
});
test("feature tables labelled",()=>{
 for(const f of ["gold-savings","karat-converter"]) assert.match(read(`web/src/pages/[lang]/${f}.astro`),/role="region" aria-label=\{s\.title\}/);
});
test("sitemap counter includes history+tools",()=>{
 const t=read("web/src/pages/sitemap-langs.json.ts");
 assert.match(t,/\? 3 \+ 7/); assert.match(t,/COMPARISONS\.length \+ 7/);
});
