// No-creative + empty-rail fix 2027-01-02 (#939 live both domains, gold
// pages 22 slots each, no creative rendered, rail track blank).
// Denominators: banner first attempt 8s, owner (Jubna/Evadav) 10s,
// reserve visual collapse 7s, late-fill watch 60s, AdSense verdict 7s,
// repeat max 2/banner key, Adsterra native 1, AdSense ids 0/29 (owner).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as ads from "../web/src/lib/ads.ts";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const src = read("web/src/lib/ads.ts");
const css = read("web/src/styles/global.css");
const base = read("web/src/layouts/Base.astro");
const consent = read("web/src/lib/consent.ts");
const loader = ads.AD_LOADER_JS;

test("consent: real source saved; tcloaded denial never persisted; re-askable", () => {
  assert.match(consent, /function decide\(ads,analytics,reload,src\)/);
  assert.match(consent, /if\(!\(src==="tcloaded"&&!state\.ads\)\)save\(state\.src\)/);
  assert.match(consent, /decide\(true,true,true,"banner"\)/);
  assert.match(consent, /tc\.eventStatus==="tcloaded"\?"tcloaded":"tcf"/);
  assert.match(consent, /function realChoice\(cur\)/);
  // Derived/legacy denial in required region re-asks; GPC still wins.
  assert.match(consent, /!realChoice\(cur\)&&!cur\.ads&&state\.required&&!gpc/);
  assert.match(consent, /navigator\.globalPrivacyControl/);
  // Unknown region never cached session-long; legacy "?" retried.
  assert.doesNotMatch(consent, /setItem\("rp_region",region\|\|"\?"\)/);
  assert.match(consent, /validRegion\(cached\)/);
  // Attrs before flush so the loader measures visible (not display:none) slots.
  const apply = consent.slice(consent.indexOf("function apply"));
  assert.ok(apply.indexOf("data-rp-ads-consent") < apply.indexOf('flush("ads")'));
  // SSR pending so pre-trace paint reserves no rail/slots.
  assert.ok(base.includes('data-rp-ads-consent="pending"'));
});

test("verdicts: 8s banner / 10s owner budgets; timeout never clears creative", () => {
  assert.ok(loader.includes("function attemptBudget(el){if(!el.__rpDeadline)return 8000;return Math.max(800,Math.min(8000,el.__rpDeadline-Date.now()))}"));
  assert.ok(loader.includes("el.__rpDeadline=Date.now()+8000"));
  assert.ok(loader.includes("el.__rpDeadline=Date.now()+10000"));
  assert.doesNotMatch(loader, /__rpDeadline=Date\.now\(\)\+2400/);
  assert.ok(loader.includes('if(result==="timeout"&&el.querySelector("iframe,img,[id^=container-]")){tele(el,"timeout-keep");finalWatch(el);return}'));
  assert.ok(loader.includes('if(r==="timeout"&&el.querySelector("iframe,img,a")){tele(el,"owner-timeout-keep");finalWatch(el);return}'));
  // Suspect no-fill only >=1.5s post-load (was 300ms).
  assert.ok(loader.includes("Date.now()-n.__rpLoadAt>=1500"));
  // Reserve collapse (3.5s) separate from verdict; late fill un-hides 60s.
  assert.ok(loader.includes("el.__rpReserveAt=Date.now()+3500"));
  assert.ok(loader.includes("collapseAt=el.__rpReserveAt||t0+3500"));
  assert.ok(loader.includes("Date.now()-t0>=60000"));
  // Pre-collapse size recorded; filled() judges collapsed creatives.
  assert.ok(loader.includes("el.__rpPreH=el.offsetHeight"));
  assert.ok(loader.includes('el.getAttribute("data-ad-empty")==="1"'));
});

test("sweep vs queue: assigned exempt, done at enqueue, pump un-sweeps", () => {
  assert.ok(base.includes(":not([data-ad-done]):not([data-ad-assigned]):not([data-ad-deferred])"));
  assert.ok(loader.includes('function enqueue(el,pick,tried){el.setAttribute("data-ad-assigned","1");el.setAttribute("data-ad-done","1");'));
  assert.ok(loader.includes('tele(job.el,"un-swept")'));
  assert.doesNotMatch(loader, /swept-skip/);
});

test("Jubna single-instance rescan + Evadav container; world/apex widgets wired", () => {
  assert.ok(loader.includes("function jubnaRescan()"));
  assert.ok(loader.includes("window.DMF$JB._main()"));
  assert.ok(loader.includes('script[src*="jubnaadserve.com/api/widget.js"]'));
  assert.ok(loader.includes("rp-owner-container"));
  assert.ok(css.includes(".adslot .rp-owner-container"));
  // World 3 widgets + apex 4, domain-split in source.
  for (const id of ["d0ef8fa7d6fe2ab90b2f568c86ce9963", "66522723683493f8695da2377f5f75d6", "c5a099a2cecfcb0d491380e1112bfda8"])
    assert.ok(src.split("OWNER_ZONE_SNIPPETS_WORLD")[1].split("OWNER_ZONE_SNIPPETS =")[0].includes(`data-widget-id="${id}"`), id);
  for (const id of ["d0ef8fa7d6fe2ab90b2f568c86ce9963", "66522723683493f8695da2377f5f75d6", "c5a099a2cecfcb0d491380e1112bfda8"])
    assert.ok(!src.split("OWNER_ZONE_SNIPPETS_MAIN")[1].split("OWNER_ZONE_SNIPPETS_WORLD")[0].includes(id), `world id leaked into main map: ${id}`);
  for (const id of ["881d3b4dcd8d9be94d8c46bef48d9d44", "24b2a3a84592bd5ef7fad924a88f825c", "73141587075443bd331fd4ff2a3c5b22", "e61404c19b3373274beb7e92b9bec5a6"])
    assert.ok(src.includes(`data-widget-id="${id}"`), id);
  // Rotation reaches Jubna on main build (world adds Evadav, cap 5).
  const seen = new Set();
  for (let i = 0; i < 200; i++) seen.add(ads.pickNetwork("mid", "en", `/en/us/asset-${i}/`));
  assert.ok(seen.has("jubna"), "jubna never picked for mid");
  assert.ok(ads.MAX_NETWORKS_PER_PAGE >= 4, "world adsterra+adcash+jubna+evadav fit the cap");
});

test("rail/placeholder: SSR pending everywhere, filled-or-pending selectors", () => {
  for (const html of [
    ads.adsterraSlotHtml("mid", "en"), ads.adcashSlotHtml("mid", "en"),
    ads.ownerSlotHtml("jubna", "mid", "en"), ads.adsterraSlotHtml("bottom", "en"),
  ]) assert.ok(html.includes('data-ad-pending="1"'), html.slice(0, 120));
  const slot = read("web/src/components/AdSlot.astro");
  assert.equal((slot.match(/data-ad-pending="1"/g) || []).length, 3);
  assert.ok(!css.includes(":not([data-ad-assigned])"), "old rail selector hole returned");
  assert.ok(css.includes(':is([data-ad-filled="1"],[data-ad-pending="1"])'));
  assert.ok(css.includes('.adpair:not(:has(>.adslot:not([data-ad-empty="1"]):is([data-ad-filled="1"],[data-ad-pending="1"])))'));
  // collapse/markFilled end pending.
  assert.ok(loader.includes('el.removeAttribute("data-ad-pending");el.setAttribute("data-ad-filled","1")'));
  assert.ok(loader.includes('el.removeAttribute("data-ad-pending");el.setAttribute("data-ad-empty","1")'));
  // No pending/denied 860px width override; caps widened at large screens.
  assert.ok(css.includes('html[data-rp-ads-consent="pending"] .withrail:not(:has(.adslot[data-ad-filled="1"]))'));
  assert.ok(css.includes("@media(min-width:1440px)"));
  assert.ok(css.includes("grid-template-columns:minmax(0,1100px)"));
  assert.ok(css.includes("grid-template-columns:minmax(0,980px) 336px"));
  assert.ok(css.includes("grid-template-columns:minmax(0,1280px)"));
  // No-JS: no reserved ad space at all.
  assert.ok(base.includes(".adslot,.adrail,.adrail2,.adpair{display:none!important}"));
  // AdSense 7s verdict has no viewport condition.
  const adsenseAt = loader.indexOf("function activateAdsense");
  const adsense = loader.slice(adsenseAt, loader.indexOf("function run()", adsenseAt));
  assert.ok(adsense.includes("collapse(el,true)"));
  assert.ok(!adsense.includes("getBoundingClientRect"));
});

test("SW bump + CSP report-only Jubna/jQuery hosts; laws intact", () => {
  const sw = read("web/public/sw.js");
  assert.ok(sw.includes('const V = "pr-v16", NAV = "pr-nav-v16"'));
  const headers = read("web/public/_headers");
  const reportOnly = headers.split("\n").find((l) => l.includes("Content-Security-Policy-Report-Only"));
  for (const host of ["https://app.jubnaadserve.com", "https://b-cdn.jubnaadserve.com", "https://ajax.googleapis.com"])
    assert.ok(reportOnly.includes(host), host);
  // Fixed slots only: no banned formats, repeat max 2, native once.
  assert.ok(loader.includes("(used[key]||0)>=((key.indexOf(\"evadav:\")===0||/:native$/.test(key))?1:2)"));
  assert.ok(loader.includes("__rpNativeOk"));
  assert.doesNotThrow(() => new Function(loader));
});
