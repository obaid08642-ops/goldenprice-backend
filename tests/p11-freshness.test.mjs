import test from "node:test"; import assert from "node:assert"; import fs from "node:fs";
test("snapshot age header + weighted window",()=>{
 const mw=fs.readFileSync("web/functions/_middleware.js","utf8");
 assert.match(mw,/x-snapshot-age-sec/);
 const wf=fs.readFileSync(".github/workflows/rebuild.yml","utf8");
 assert.match(wf,/WINDOW_MIN=90/); assert.match(wf,/WINDOW_MIN=240/);
 const doc=fs.readFileSync("docs/freshness-build-cadence.md","utf8");
 assert.match(doc,/421/); assert.match(doc,/500/);
});
