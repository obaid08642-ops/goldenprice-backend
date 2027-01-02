// Ads P0 2027-01-01: sweep/prune/owner/native/rail/partner/chart fixes.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
const ads = read("web/src/lib/ads.ts");
const base = read("web/src/layouts/Base.astro");
const css = read("web/src/styles/global.css");
const partner = read("web/src/components/PartnerCard.astro");
const live = read("web/src/scripts/live.ts");

test("8s sweep never kills below-fold slots; in-view unfilled collapse", () => {
  assert.ok(base.includes(":not([data-ad-done]):not([data-ad-assigned]):not([data-ad-deferred])"));
  assert.ok(base.includes("r.top<window.innerHeight+600&&r.bottom>-600"));
  assert.ok(!base.includes('querySelectorAll(".adslot:not([data-ad-filled=\\"1\\"])").forEach'));
});
test("prune exempts designed pair/footWide/small/sec stacks", () => {
  assert.ok(ads.includes("designed={pair1:1,pair2:1,footWide:1,small1:1,sec1:1,sec2:1,sec3:1,sec4:1,tileNative:1}"));
});
test("owner duplicate/no-fill passbacks; owner fill is detectable", () => {
  assert.ok(ads.includes("function ownerPassback(el)"));
  assert.ok(ads.includes('hasAttribute("data-owner-snippet")'));
  assert.ok(ads.includes("owner-nofill"));
});
test("native key claimed once, second native slot gets banner passback", () => {
  assert.ok(ads.includes("__rpNativeOk"));
  assert.ok(ads.includes('slotName(a)==="bottom"?0:1'));
});
test("rail2 reserve covers its 160x300 column pick", () => {
  assert.ok(ads.includes('rail2: { sizes: ["300x250", "320x50", "160x300"], reserveD: 300'));
});
test("rail track collapses when all rail units empty; rail6/7 desktop-only", () => {
  assert.ok(css.includes('.withrail:has(>.adrail .adslot:not([data-ad-empty="1"]):is([data-ad-filled="1"],[data-ad-pending="1"]))'));
  assert.ok(css.includes('.adslot[data-ad-slot-name="rail6"],.adslot[data-ad-slot-name="rail7"]{display:none}'));
});
test("PartnerCard verdict collapses blank reserve, card not clipped", () => {
  assert.ok(partner.includes("const collapseEmpty = (el) => {"));
  assert.ok(partner.includes("el.hidden = true;"));
  // Deep ads 2027-01-01: primary blank passbacks to deferred small1.
  assert.ok(partner.includes("partner-fallback"));
  assert.ok(!partner.includes("height: 140px; overflow: hidden"));
});
test("chart draw race: stale range/poll cannot paint", () => {
  assert.ok(live.includes("let drawSeq = 0"));
  assert.ok(live.includes("seq !== drawSeq || days !== wantDays"));
  assert.ok(live.includes("const snap = { series, days, dayViewStart, chartMode, plain }"));
});

test("Jubna world widgets are world-build only, main ids kept", () => {
  for (const id of ["d0ef8fa7d6fe2ab90b2f568c86ce9963", "66522723683493f8695da2377f5f75d6", "c5a099a2cecfcb0d491380e1112bfda8"])
    assert.ok(ads.split("OWNER_ZONE_SNIPPETS_WORLD")[1].split("OWNER_ZONE_SNIPPETS =")[0].includes(`data-widget-id="${id}"`), id);
  for (const id of ["d0ef8fa7d6fe2ab90b2f568c86ce9963", "66522723683493f8695da2377f5f75d6", "c5a099a2cecfcb0d491380e1112bfda8"])
    assert.ok(!ads.split("OWNER_ZONE_SNIPPETS_MAIN")[1].split("OWNER_ZONE_SNIPPETS_WORLD")[0].includes(id), `world id leaked into main map: ${id}`);
  assert.ok(ads.includes('data-widget-id="881d3b4dcd8d9be94d8c46bef48d9d44"'));
});
