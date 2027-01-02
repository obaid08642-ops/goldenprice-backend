// Owner 2027-01-02: ads slow, few, mostly one network on both
// domains; TradingView card at the top under the chart.
// Denominators: gold asset page = 21 non-deferred slots (side, sec1,
// feed2, sec2, feed3, pair1, pair2, afterData, feed, rail, rail2,
// rail3-rail7 strip, sec3, sec4, small1, footWide, bottom).
// Attempted-inventory caps (repeat 2 per key/zone/widget, native 1):
// Adsterra 13 (6 banners x2 + native), Adcash 6 (3 zones x2),
// Jubna apex 7 / world 5 (no world 300x100 widget), Evadav world 1.
// AdSense unit ids 0/29 (owner) — never counted as a serving network.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { defaultPartnerConfig, publicPartnerConfig } from "../partners.js";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const GOLD_SLOTS = ["side", "sec1", "feed2", "sec2", "feed3", "pair1", "pair2",
  "afterData", "feed", "rail", "rail2", "rail3", "rail4", "rail5", "rail6",
  "rail7", "sec3", "sec4", "small1", "footWide", "bottom"];

async function loadAds(set) {
  globalThis.__BUILD_SET__ = set;
  const url = new URL("../web/src/lib/ads.ts", import.meta.url);
  url.search = `set=${set}`;
  return import(url.href);
}

function simulateGold(ads, page) {
  ads.resetAdPageAssignment(page);
  const counts = {};
  const widgets = {};
  for (const slot of GOLD_SLOTS) {
    const net = ads.pickNetwork(slot, "ar", page);
    assert.ok(net, `${page} ${slot} unassigned`);
    counts[net] = (counts[net] ?? 0) + 1;
    if (ads.isOwnerSnippetNetwork(net)) {
      const html = ads.ownerSlotHtml(net, slot, "ar", page);
      assert.ok(html, `${page} ${slot} ${net} markup empty`);
      const key = html.match(/data-owner-key="([^"]+)"/)[1];
      widgets[key] = (widgets[key] ?? 0) + 1;
    }
  }
  return { counts, widgets };
}

test("TradingView promoted to primary (top, under chart) on gold/fx/stock", () => {
  const pub = publicPartnerConfig(defaultPartnerConfig());
  for (const pt of ["gold", "fx", "stock", "tradable", "crypto"]) {
    assert.equal(pub.placements[pt].primary, "tradingview", pt);
    assert.equal(pub.placements[pt].secondary, "", `${pt} no duplicate`);
  }
});

test("apex gold page: 3 networks attempted, caps and share bounded", async () => {
  const ads = await loadAds("main");
  assert.equal(ads.networkPageCap("adsterra"), 13);
  assert.equal(ads.networkPageCap("adcash"), 6);
  assert.equal(ads.networkPageCap("jubna"), 7);
  assert.equal(ads.networkPageCap("evadav"), 0);
  const { counts, widgets } = simulateGold(ads, "/ar/eg/gold/");
  assert.deepEqual(Object.keys(counts).sort(), ["adcash", "adsterra", "jubna"]);
  for (const [net, n] of Object.entries(counts)) {
    assert.ok(n >= 5, `${net} only ${n}/21`);
    assert.ok(n <= ads.networkPageCap(net), `${net} ${n} over cap`);
    assert.ok(n / GOLD_SLOTS.length <= 0.5, `${net} share ${n}/21 over half`);
  }
  for (const [key, n] of Object.entries(widgets))
    assert.ok(n <= (key.endsWith(":native") ? 1 : 2), `${key} x${n}`);
});

test("world gold page: 4 networks attempted, Jubna present, Evadav once", async () => {
  const ads = await loadAds("world");
  assert.equal(ads.networkPageCap("jubna"), 5);
  assert.equal(ads.networkPageCap("evadav"), 1);
  const { counts, widgets } = simulateGold(ads, "/ar/eg/gold/");
  assert.deepEqual(Object.keys(counts).sort(),
    ["adcash", "adsterra", "evadav", "jubna"]);
  assert.ok(counts.jubna >= 3, `world jubna ${counts.jubna}/21 (was 0 live)`);
  assert.equal(counts.evadav, 1);
  for (const [net, n] of Object.entries(counts)) {
    assert.ok(n <= ads.networkPageCap(net), `${net} ${n} over cap`);
    assert.ok(n / GOLD_SLOTS.length <= 0.5, `${net} share ${n}/21 over half`);
  }
  for (const [key, n] of Object.entries(widgets))
    assert.ok(n <= (key.endsWith(":native") ? 1 : 2), `${key} x${n}`);
});

test("no gold page in 100 per domain loses a serving network", async () => {
  for (const set of ["main", "world"]) {
    const ads = await loadAds(set);
    const serving = set === "world"
      ? ["adsterra", "adcash", "jubna", "evadav"]
      : ["adsterra", "adcash", "jubna"];
    for (let i = 0; i < 100; i++) {
      const { counts } = simulateGold(ads, `/en/c${i}/gold/`);
      for (const net of serving)
        assert.ok(counts[net] >= 1, `${set} page ${i}: ${net} zero`);
      assert.ok(!counts.adsense, "AdSense counted while units are 0/29");
    }
  }
});

test("loader speed: immediate start, parallel bounded queues, warmed hosts", async () => {
  const ads = await loadAds("main");
  const loader = ads.AD_LOADER_JS;
  assert.doesNotThrow(() => new Function(loader));
  // No LCP-entry wait / idle deferral / 1200ms cap before first fill.
  assert.ok(!loader.includes("requestIdleCallback(run"));
  assert.ok(!loader.includes("setTimeout(go,1200)"));
  assert.ok(!loader.includes("largest-contentful-paint"));
  assert.ok(loader.includes("if(document.body)start()"));
  // Bounded concurrency: Adsterra serial (atOptions), Adcash 3-wide.
  assert.ok(loader.includes("QLIMIT={adsterra:1,adcash:3}"));
  assert.ok(loader.includes("while(active[net]<QLIMIT[net]"));
  // Instant queue release / proven-no-fill passback via MutationObserver.
  assert.ok(loader.includes("mo=new MutationObserver(function(){check(false)})"));
  // Near slots start immediately in top order; 1000px approach range.
  assert.ok(loader.includes('rootMargin:"1000px"'));
  assert.ok(loader.includes("getBoundingClientRect().top<nearTop"));
  // Post-consent preconnect + Adcash library preload.
  assert.ok(loader.includes("function warmHosts()"));
  assert.ok(loader.includes('l.rel="preconnect"'));
  assert.ok(loader.includes("function ensureAclib()"));
  // Patient verdicts + collapse + repeat caps unchanged.
  assert.ok(loader.includes("__rpDeadline=Date.now()+8000"));
  assert.ok(loader.includes("el.__rpReserveAt=Date.now()+3500"));
  assert.ok(loader.includes("(used[key]||0)>=((key.indexOf(\"evadav:\")===0||/:native$/.test(key))?1:2)"));
  // Banned formats stay off.
  assert.equal(ads.MONETAG_ENABLED, false);
  assert.equal(ads.HILLTOP_TRIAL.inPagePush.enabled, false);
  assert.equal(ads.HILLTOP_TRIAL.videoSlider.enabled, false);
});

test("consent law intact; dns-prefetch not language-gated", () => {
  const base = read("web/src/layouts/Base.astro");
  assert.ok(base.includes(
    'window.__rpOnConsent&&window.__rpOnConsent("ads",function(){${AD_LOADER_JS}})'));
  assert.ok(base.includes(
    '{!noAds && <link rel="dns-prefetch" href="https://bauval.org" />}'));
  assert.ok(base.includes(
    '{!noAds && <link rel="dns-prefetch" href="https://static.jubnaadserve.com" />}'));
  assert.ok(!base.includes(
    'adsSupported(lang) && <link rel="dns-prefetch" href="https://bauval.org"'));
});
