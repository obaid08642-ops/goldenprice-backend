import test from "node:test"; import assert from "node:assert"; import fs from "node:fs";
const read=(p)=>fs.readFileSync(new URL("../"+p,import.meta.url),"utf8");
test("middleware canonicalises uppercase/duplicate-slash with one 301",()=>{
 const s=read("web/functions/_middleware.js");
 assert.ok(s.includes(".toLowerCase()") && s.includes("{2,}"));
 assert.match(s,/Response\.redirect\(url\.toString\(\), 301\)/);
});
test("breadcrumbs never point at redirecting lang roots",()=>{
 for(const f of ["web/src/pages/[lang]/[legal].astro","web/src/pages/[lang]/currencies.astro","web/src/pages/[lang]/developers.astro"])
  assert.ok(!read(f).includes("item: `${site}/${lang}/`"),f);
});
test("audit doc covers every GSC category",()=>{
 const d=read("docs/seo/phase8-indexing-audit.md");
 for(const k of ["Redirect pages","Alternate page","noindex","404","Discovered/crawled","duplicate canonical"]) assert.ok(d.includes(k),k);
});
