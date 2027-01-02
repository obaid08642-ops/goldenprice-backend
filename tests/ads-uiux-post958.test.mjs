// Post-958 ads/UI-UX audit (code+HTTP, no live browser):
// 1) Queued-slot reserve: enqueue arms the 3.5s collapse deadline, but a
//    slot waiting its serial Adsterra turn (native bottom included)
//    expired before fill started and pump only un-collapsed before the
//    deadline — later slots filled inside display:none. Pump now always
//    un-collapses and fill/Adcash re-arm a fresh deadline per attempt.
// 2) AdSense below-fold units activated immediately at any depth (push +
//    7s passback before the reader arrived); same nearTop/IO gate as
//    owner/banner now, assigned marking blocks rerun re-collection.
//    Dormant at 0/29 unit ids (owner) — correct when ids are pasted.
// 3) Tablet 768-900px keeps the nav row, so anchor scroll-padding must
//    stay 124px there; only <=767px is the single 58px row (66px).
// 4) Empty-ad sweep queried the DOM every 2s forever; it stops itself
//    once no unattempted candidate remains.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const ads = read("web/src/lib/ads.ts");
const css = read("web/src/styles/global.css");
const base = read("web/src/layouts/Base.astro");
const loader = ads.slice(ads.indexOf("export const AD_LOADER_JS"));

test("queued slot un-collapses at fill start, fresh reserve per attempt", () => {
  assert.ok(loader.includes(
    'if(job.el.getAttribute("data-ad-empty")==="1"&&job.el.getAttribute("data-ad-filled")!=="1"){job.el.removeAttribute("data-ad-empty")'));
  assert.ok(!loader.includes("Date.now()<(job.el.__rpReserveAt||Infinity)"),
    "pump regained the reserve-deadline gate on un-collapse");
  assert.ok(loader.includes(
    "function fill(el,pick,tried,done){el.__rpDeadline=Date.now()+8000;armReserve(el,true);"));
  assert.ok(loader.includes("armReserve(el,true);armWatch(el);var s=document.createElement(\"script\");s.type=\"text/javascript\";s.text=\"aclib.runBanner"),
    "Adcash attempt must re-arm reserve after aclib wait");
  // Collapse-unfilled-fast law unchanged: 3.5s deadline still armed.
  assert.ok(loader.includes("el.__rpReserveAt=Date.now()+3500"));
});

test("AdSense activation is nearTop/IO-gated like owner/banner", () => {
  assert.ok(loader.includes(
    '.adslot[data-ad-network="adsense"]:not([data-ad-done]):not([data-ad-assigned]):not([data-ad-deferred])'));
  assert.ok(loader.includes(
    'adsenseEls.forEach(function(el){if(el.getBoundingClientRect().top<nearTop)activateAdsense(el);else io.observe(el)})'));
  assert.ok(loader.includes(
    'if(e.target.getAttribute("data-ad-network")==="adsense")activateAdsense(e.target)'));
  assert.ok(!loader.includes(
    'els.filter(function(el){return el.getAttribute("data-ad-network")==="adsense"}).forEach(activateAdsense)'),
    "immediate any-depth AdSense activation returned");
});

test("tablet anchor offset clears brand+nav header", () => {
  assert.ok(css.includes("html{scroll-padding-top:124px}"));
  assert.ok(css.includes("@media(max-width:767px){html{scroll-padding-top:66px}}"));
  assert.ok(!css.includes("@media(max-width:900px){html{scroll-padding-top:66px}}"));
  // Premise: nav row really is visible at 768-900px.
  assert.ok(css.includes("@media(min-width:768px) and (max-width:1023px){"));
});

test("empty-ad sweep stops when no candidate remains", () => {
  assert.ok(base.includes("sweepIv=setInterval(sweep,2000)},8000)"));
  assert.ok(base.includes("if(!cand.length&&sweepIv){clearInterval(sweepIv);return}"));
  // Sweep still only collapses in/near view, never assigned/deferred.
  assert.ok(base.includes("r.top<window.innerHeight+600"));
  assert.ok(base.includes(":not([data-ad-done]):not([data-ad-assigned]):not([data-ad-deferred])"));
});
