import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const read = (p) => readFileSync(new URL("../" + p, import.meta.url), "utf8");
const consent = read("web/src/lib/consent.ts");
const ads = read("web/src/lib/ads.ts");
const css = read("web/src/styles/global.css");
const base = read("web/src/layouts/Base.astro");

test("consent: FC races, legacy src=user poison, region validation", () => {
  assert.ok(consent.includes("watchTcfRetry"));
  assert.ok(consent.includes('tc.eventStatus==="cmpuishown"'));
  assert.ok(consent.includes("tc.gdprApplies===false"));
  assert.ok(consent.includes('cur.src==="banner"||cur.src==="tcf"||cur.src==="withdraw"'));
  assert.ok(!consent.includes('cur.src==="user"||'));
  assert.ok(consent.includes("BADREG={XX:1,T1:1,A1:1,A2:1,EU:1}"));
  assert.ok(consent.includes('decide(false,false,true,"withdraw")'));
});

test("loader: no-node timeout passbacks, Adcash deadlock, owner onerror", () => {
  assert.ok(ads.includes('result==="timeout"&&el.querySelector("iframe,img,[id^=container-]")'));
  assert.ok(ads.includes("adcash-lib-missing"));
  assert.ok(ads.includes('n.onerror=function(){el.__rpErr=true}'));
  assert.ok(ads.includes('(key.indexOf("evadav:")===0||/:native$/.test(key))?1:2'));
  assert.ok(ads.includes("armReserve(el,!!(tried&&tried.__n))"));
  // Post-958: pump un-collapses queued slots unconditionally (the old
  // reserve-deadline gate filled late serial slots inside display:none).
  assert.ok(!ads.includes("Date.now()<(job.el.__rpReserveAt||Infinity)"));
  assert.ok(ads.includes('job.el.getAttribute("data-ad-empty")==="1"&&job.el.getAttribute("data-ad-filled")!=="1"){job.el.removeAttribute("data-ad-empty")'));
});

test("gaps: rail track reset pending/denied, noscript, print, pair", () => {
  assert.ok(css.includes('html[data-rp-ads-consent="denied"] .withrail:not(:has(.adslot[data-ad-filled="1"]))'));
  assert.ok(css.includes("@media print{.withrail"));
  assert.ok(base.includes(".adslot,.adrail,.adrail2,.adpair{display:none!important}"));
  assert.ok(base.includes('querySelectorAll(".partner-slot:not([hidden])")'));
});

test("owner sizes fit columns; filled detection accepts srcdoc/resized", () => {
  assert.ok(!ads.includes('mid: ["728x90"'));
  assert.ok(!ads.includes('feed: ["728x90"'));
  assert.ok(ads.includes('n.getAttribute("srcdoc")'));
  assert.ok(ads.includes("w>=pick.w*0.5"));
});
