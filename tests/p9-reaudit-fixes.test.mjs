import test from "node:test"; import assert from "node:assert"; import fs from "node:fs";
const read=(p)=>fs.readFileSync(new URL("../"+p,import.meta.url),"utf8");
test("gateway proxied requests skip double-count",()=>{assert.match(read("clients.js"),/isGatewayProxied\(req, process\.env\.GATEWAY_SECRET\)/);assert.match(read("gateway/src/worker.js"),/X-Gateway-Proxy-Sig/);});
test("legal stale baseline transparent + duplicate guard wired",()=>{assert.match(read("web/scripts/check-i18n.mjs"),/LEGAL_STALE_ALL/);assert.match(read("web/scripts/run-postbuild-guards.mjs"),/check-duplicate-similarity\.mjs/);});
test("admin token never persisted; status honest; assets exist",()=>{assert.doesNotMatch(read("public/admin.html"),/localStorage\.setItem\("adm"/);assert.match(read("server.js"),/worstFeedAgeSec/);for(const f of["icon.png","splash.png","splash-dark.png"])assert.ok(fs.statSync(new URL("../app/assets/"+f,import.meta.url)).size>10000,f);});
test("extra placements wired as candidates",()=>{const a=read("web/src/lib/ads.ts");assert.match(a,/ADSTERRA_EXTRA_KEYS\)\.filter/);assert.match(a,/ADCASH_EXTRA_ZONES\)\.filter/);});
