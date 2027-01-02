// Deep ads audit 2027-01-01 (main c4ef9a3): every template's empty
// space, widget suitable spaces, repeat max 2, passback, collapse,
// consent. Denominators: 29 slot types, serving networks on main =
// Adsterra 7 units (6 banners + native) + Adcash 3 zones + Jubna
// 4 widgets; world adds Evadav native and swaps Adsterra/Jubna ids.
// AdSense unit ids 0/29 (owner) — passback wiring is dormant until
// the first id is pasted, and must already be correct then.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import * as ads from "../web/src/lib/ads.ts";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const src = read("web/src/lib/ads.ts");
const slotNames = Object.keys(ads.AD_SLOTS);

test("inventory denominators: 29 slots, serving units, AdSense 0/29", () => {
  assert.equal(slotNames.length, 29);
  assert.equal(Object.keys(ads.ADSTERRA_BANNERS_MAIN).length, 6);
  assert.equal(Object.keys(ads.ADSTERRA_BANNERS_WORLD).length, 6);
  assert.equal(Object.keys(ads.ADCASH_ZONES).length, 3);
  assert.equal(Object.values(ads.OWNER_ZONE_SNIPPETS.jubna).filter(Boolean).length, 4);
  // Main build: Evadav snippet empty (world-only unit never ships here).
  assert.equal(ads.OWNER_ZONE_SNIPPETS.evadav.native, "");
  assert.equal(Object.values(ads.AD_SLOTS).filter(Boolean).length, 0);
  const serving = ads.AD_NETWORKS.filter((n) => n.enabled && n.configured && n.slots.length);
  assert.deepEqual(serving.map((n) => n.name).sort(), ["adcash", "adsterra", "jubna"]);
  assert.ok(ads.MAX_NETWORKS_PER_PAGE <= 5);
  assert.ok(ads.pageNetworks("/en/us/gold/").length <= ads.MAX_NETWORKS_PER_PAGE);
});

test("widgets registered in every suitable fixed space", () => {
  const net = (name) => ads.AD_NETWORKS.find((n) => n.name === name);
  // Jubna native/728x90/300x100/300x250 fits every slot except the
  // 160px rail/railL columns: 27/29.
  assert.equal(net("jubna").slots.length, 27);
  assert.ok(!net("jubna").slots.includes("rail"));
  for (const s of ["side", "mid", "listing", "afterData", "feed2", "small1",
    "rail3", "rail4", "rail6", "tabRail", "homeRail", "pair1", "pair2"])
    assert.ok(net("jubna").slots.includes(s), `jubna ${s}`);
  // Evadav/Revcontent native: bottom/tile + in-content native spaces.
  for (const name of ["evadav", "revcontent"])
    for (const s of ["bottom", "tileNative", "feed", "sec1", "pair1"])
      assert.ok(net(name).slots.includes(s), `${name} ${s}`);
  // Adcash squares fill bottom/tileNative too (was rotation-blind).
  for (const s of ["bottom", "tileNative"]) {
    assert.ok(net("adcash").slots.includes(s), `adcash ${s}`);
    assert.ok(ads.adcashSlotHtml(s, "en").includes('data-ad-network="adcash"'), s);
  }
  // Owner size table: native is a candidate in the same spaces.
  for (const s of ["feed", "sec1", "sec2", "pair1", "pair2"])
    assert.ok(ads.OWNER_SLOT_SIZES[s].includes("native"), `owner native ${s}`);
});

test("rotation actually reaches Jubna/Adcash in the new spaces", () => {
  const seen = {};
  for (let i = 0; i < 400; i++) {
    const page = `/en/us/asset-${i}/`;
    for (const s of slotNames) {
      const n = ads.pickNetwork(s, "en", page);
      if (n) (seen[s] ??= new Set()).add(n);
    }
  }
  for (const s of ["mid", "side", "feed2", "rail3"])
    assert.ok(seen[s]?.has("jubna"), `jubna never picked for ${s}`);
  // small1 is slot 28/29 in this synthetic all-slots order: under the
  // 2027-01-02 per-page caps Jubna (cap 7) is exhausted before it, by
  // design. On a real page where small1 arrives earlier it is picked.
  const smallSeen = new Set();
  for (let i = 0; i < 50; i++)
    smallSeen.add(ads.pickNetwork("small1", "en", `/en/us/small-${i}/`));
  assert.ok(smallSeen.has("jubna"), "jubna never picked for early small1");
  // Native slots prefer native networks under balanced assignment;
  // Adcash remains reachable there (and as loader passback) when it
  // is the deficit network, e.g. first slot of a page.
  for (const s of ["bottom", "tileNative"]) {
    const seq = new Set();
    for (let i = 0; i < 15; i++)
      seq.add(ads.pickNetwork(s, "en", `/en/us/seq-${s}/`));
    assert.ok(seq.has("adcash"), `adcash never picked for ${s} sequence`);
    assert.ok(seq.has("adsterra") && seq.has("jubna"), `${s} native nets`);
  }
  // railL stays distinct-inventory only: no snippet = no markup.
  assert.equal(ads.pickNetwork("railL", "en", "/en/us/gold/"), null);
  // AdSense never picked while unit ids are 0/29.
  for (const s of slotNames) assert.ok(!seen[s]?.has("adsense"), s);
});

test("owner widget reserve is the exact nominal size, width-guarded", () => {
  const small = ads.ownerSlotHtml("jubna", "small1", "en");
  assert.ok(small.includes('data-owner-key="jubna:300x100"'));
  assert.ok(small.includes('data-owner-w="300"'));
  assert.ok(small.includes("--adh:100px;--adhm:100px"), small);
  const home = ads.ownerSlotHtml("jubna", "homeRail", "en");
  assert.ok(home.includes("--adh:250px"), `homeRail reserve must not be 600: ${home}`);
  const wide = ads.ownerSlotHtml("jubna", "wide", "en");
  assert.ok(wide.includes('data-owner-w="728"') && wide.includes("--adh:90px"));
  // Passback inventory rides every owner slot.
  assert.ok(small.includes("data-ad-sizes=") && small.includes("data-adcash-sizes="));
  // Inert template until the consent-gated loader activates it.
  assert.ok(small.includes("<template>"));
});

test("repeat max 2 everywhere a unit can repeat; native stays 1", () => {
  const loader = ads.AD_LOADER_JS;
  assert.ok(loader.includes("(used[key]||0)>=((key.indexOf(\"evadav:\")===0||/:native$/.test(key))?1:2)"), "owner widget repeat cap");
  assert.ok(loader.includes("used[key]=(used[key]||0)+1"), "owner widget count");
  assert.ok(loader.includes("(used[k]||0)<2"), "mobile passback repeat cap");
  assert.ok(loader.includes("(used[idKey+o[j].id]||0)<2"), "desktop pickSize repeat cap");
  assert.ok(loader.includes("tryAssign2"), "second matching pass = repeat 2");
  // Adsterra native container id is exact-match: a second native would
  // duplicate the id, so bottom+tileNative second slot passbacks.
  assert.ok(loader.includes("__rpNativeOk"));
  assert.ok(!loader.includes("used[key]=1;el.setAttribute"), "owner single-use returned");
});

test("AdSense no-fill passback + prune/density inclusion (dormant 0/29)", () => {
  const pb = ads.adsensePassback("bottom");
  assert.ok(pb.sizes.startsWith("300x250:") && pb.cash.includes("300x250:"));
  assert.ok(pb.mobile.includes("300x250"));
  const loader = ads.AD_LOADER_JS;
  assert.ok(loader.includes('tele(el,"adsense-nofill")'));
  assert.ok(loader.includes("altPick(el,{adsense:1})"));
  // AdSense slots go through prune+densityCap like every network now.
  // Post-958: assigned exclusion too (IO-pending units not re-collected).
  assert.ok(loader.includes('.adslot[data-ad-network="adsense"]:not([data-ad-done]):not([data-ad-assigned]):not([data-ad-deferred])'));
  const adslot = read("web/src/components/AdSlot.astro");
  assert.ok(adslot.includes("data-ad-sizes={pb.sizes}"));
  // footWide renders above bottom for AdSense too (was after).
  assert.ok(adslot.includes('name !== "bottom"'));
});

test("partner primary blank passbacks to a deferred small1 slot", () => {
  const partner = read("web/src/components/PartnerCard.astro");
  assert.ok(partner.includes('<AdSlot name="small1" lang={lang} deferred />'));
  assert.ok(partner.includes("partner-fallback"));
  assert.ok(partner.includes('ad.removeAttribute("data-ad-deferred")'));
  assert.ok(partner.includes("__rpAdsRun"), "loader re-run after verdict");
  const loader = ads.AD_LOADER_JS;
  assert.ok(loader.includes("window.__rpAdsRun=run"));
  assert.ok(loader.includes(":not([data-ad-deferred])"), "deferred excluded from assignment");
  assert.ok(loader.includes(":not([data-ad-assigned])"), "re-run never reassigns");
  const base = read("web/src/layouts/Base.astro");
  assert.ok(base.includes(":not([data-ad-deferred])"), "12s sweep skips deferred");
});

test("rail blanks: desktop homerail pair + tablet rail stack", () => {
  const css = read("web/src/styles/global.css");
  assert.ok(css.includes('.adrail.homerail .adslot[data-ad-slot-name="tabRail"]{display:block}'));
  assert.ok(css.includes('.adrail.homerail .adslot[data-ad-slot-name="homeRail"]{grid-row:span 2}'));
  assert.ok(css.includes('.withrail>.adrail .adslot[data-ad-slot-name="rail3"]'));
  assert.ok(ads.AD_SLOT_PLAN.tabRail.sizes.includes("160x300"));
  assert.equal(ads.AD_SLOT_PLAN.tabRail.reserveD, 300);
  assert.ok(ads.AD_LOADER_JS.includes('(n==="rail3"||n==="rail4")&&window.innerWidth<768'));
  assert.ok(ads.AD_LOADER_JS.includes('n==="tabRail"&&window.innerWidth<768'));
  // homerail carries homeRail + tabRail + rail2 (strip suppressed) in
  // all four templates that use it: side-by-side + stacked, sized.
  for (const f of ["web/src/components/AssetPage.astro", "web/src/pages/[lang]/crypto.astro",
    "web/src/pages/[lang]/currencies.astro", "web/src/pages/[lang]/p/index.astro"]) {
    const s = read(f);
    assert.ok(s.includes('<AdSlot name="rail2" lang={lang} strip={false} />'), f);
  }
  // CLICKADU_RAILL_ZONE trap: pasting the zone must not kill feed/mid.
  assert.ok(!read("web/src/components/AssetPage.astro").includes("!CLICKADU_RAILL_ZONE"));
});

test("every page template carries slots except intentional ad-free", () => {
  const pages = [];
  const walk = (dir) => {
    for (const e of readdirSync(new URL(`../${dir}`, import.meta.url), { withFileTypes: true })) {
      if (e.isDirectory()) walk(`${dir}/${e.name}`);
      else if (e.name.endsWith(".astro")) pages.push(`${dir}/${e.name}`);
    }
  };
  walk("web/src/pages");
  const adFree = ["web/src/pages/404.astro", "web/src/pages/index.astro",
    "web/src/pages/[lang]/data-deletion.astro"];
  const delegates = ["web/src/pages/[lang]/[country]/[page].astro",
    "web/src/pages/[lang]/[country]/gold.astro",
    "web/src/pages/[lang]/[country]/index.astro",
    "web/src/pages/[lang]/p/[slug].astro"];
  for (const f of pages) {
    const s = read(f);
    if (adFree.includes(f)) { assert.ok(!s.includes("<AdSlot"), f); continue; }
    if (delegates.includes(f)) {
      assert.ok(s.includes("AssetPage"), f); continue;
    }
    assert.ok(s.includes("<AdSlot"), `${f} has no ad slot`);
  }
  // Thin templates filled: history 2->4 markers, en/developers 2->5,
  // legal gains an in-content feed.
  const count = (f) => (read(f).match(/<AdSlot name=/g) || []).length;
  assert.equal(count("web/src/pages/[lang]/history.astro"), 4);
  assert.equal(count("web/src/pages/en/developers.astro"), 5);
  assert.ok(read("web/src/pages/[lang]/[legal].astro").includes('<AdSlot name="feed"'));
});

test("consent: every serving loader gated, snippets inert", () => {
  const base = read("web/src/layouts/Base.astro");
  assert.ok(base.includes('window.__rpOnConsent&&window.__rpOnConsent("ads",function(){${AD_LOADER_JS}})'));
  assert.ok(base.includes('gateAdsHtml(hilltopTrialHtml("vast", lang))'), "Hilltop VAST consent-gated");
  assert.ok(base.includes('window.__rpOnConsent("ads", __rpAdsenseArm)'), "AdSense loader consent-gated");
  // Floating Hilltop formats stay off; VAST in-player only.
  assert.equal(ads.HILLTOP_TRIAL.inPagePush.enabled, false);
  assert.equal(ads.HILLTOP_TRIAL.videoSlider.enabled, false);
  assert.equal(ads.HILLTOP_TRIAL.vast.enabled, true);
  // Loader parses as JS.
  assert.doesNotThrow(() => new Function(ads.AD_LOADER_JS));
});
