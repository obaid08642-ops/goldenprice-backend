// Post-#941 ads audit 2027-01-02 (main ead85e0, world live / apex
// building at audit start). Denominators, code-proven here:
//   slot types 29/29 in AD_SLOT_PLAN + MOBILE_SLOT_PLAN;
//   apex serving units 14 = Adsterra 6 banners + 1 native, Adcash
//   3 zones, Jubna 4/4 widgets, Evadav 0/1 (apex code owed);
//   world serving units 14 = Adsterra 6+1 (own ids), Adcash same
//   3 apex zones interim (world zones owed), Jubna 3/4 (300x100
//   owed), Evadav 1/1 native. Hilltop VAST in-player only, both
//   domains, floating formats off. AdSense unit ids 0/29 (owner).
// No popup/push/popunder/smartlink format is enabled anywhere.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as ads from "../web/src/lib/ads.ts";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const src = read("web/src/lib/ads.ts");
const headers = read("web/public/_headers");

test("denominators: 29 slots planned, serving units per domain, AdSense 0/29", () => {
  const slots = Object.keys(ads.AD_SLOTS);
  assert.equal(slots.length, 29);
  assert.deepEqual(Object.keys(ads.AD_SLOT_PLAN).sort(), [...slots].sort());
  assert.deepEqual(Object.keys(ads.MOBILE_SLOT_PLAN).sort(), [...slots].sort());
  assert.equal(Object.values(ads.AD_SLOTS).filter(Boolean).length, 0, "AdSense 0/29");
  const jubna = (m) => Object.values(m.jubna).filter(Boolean).length;
  assert.equal(jubna(ads.OWNER_ZONE_SNIPPETS_MAIN), 4, "apex Jubna 4/4");
  assert.equal(jubna(ads.OWNER_ZONE_SNIPPETS_WORLD), 3, "world Jubna 3/4");
  assert.equal(ads.OWNER_ZONE_SNIPPETS_WORLD.jubna["300x100"], "", "world 300x100 owed");
  assert.equal(ads.OWNER_ZONE_SNIPPETS_MAIN.evadav.native, "", "Evadav apex owed");
  assert.ok(ads.OWNER_ZONE_SNIPPETS_WORLD.evadav.native.includes("curoax.com"), "Evadav world 1/1");
  // Adsterra domain split: no shared key between the two websites.
  const mainKeys = new Set([...Object.values(ads.ADSTERRA_BANNERS_MAIN).map((b) => b.key), ads.ADSTERRA_NATIVE_MAIN.key]);
  for (const b of Object.values(ads.ADSTERRA_BANNERS_WORLD)) assert.ok(!mainKeys.has(b.key));
  assert.ok(!mainKeys.has(ads.ADSTERRA_NATIVE_WORLD.key));
  // Jubna domain split: no shared widget id.
  const mainWidgets = new Set(Object.values(ads.OWNER_ZONE_SNIPPETS_MAIN.jubna));
  for (const w of Object.values(ads.OWNER_ZONE_SNIPPETS_WORLD.jubna).filter(Boolean))
    assert.ok(!mainWidgets.has(w));
  // Adcash: same 3 zones on both domains interim, explicitly owed.
  assert.deepEqual(
    Object.values(ads.ADCASH_ZONES_WORLD).map((z) => z.zoneId),
    Object.values(ads.ADCASH_ZONES_MAIN).map((z) => z.zoneId));
  assert.ok(src.includes("OWNER CODES OWED"), "world Adcash interim is labelled, not silent");
});

test("per-website inventory config is domain-split (extras, zones, snippets)", () => {
  for (const m of ["ADSTERRA_EXTRA_KEYS_MAIN", "ADSTERRA_EXTRA_KEYS_WORLD",
    "ADCASH_EXTRA_ZONES_MAIN", "ADCASH_EXTRA_ZONES_WORLD",
    "OWNER_ZONE_SNIPPETS_MAIN", "OWNER_ZONE_SNIPPETS_WORLD"])
    assert.ok(src.includes(`export const ${m}`), m);
  assert.ok(Object.values(ads.ADSTERRA_EXTRA_KEYS_MAIN).every((v) => v === ""));
  assert.ok(Object.values(ads.ADSTERRA_EXTRA_KEYS_WORLD).every((v) => v === ""));
  assert.ok(Object.values(ads.ADCASH_EXTRA_ZONES_MAIN).every((v) => v === ""));
  assert.ok(Object.values(ads.ADCASH_EXTRA_ZONES_WORLD).every((v) => v === ""));
  // Selected exports follow the build set (main in tests).
  assert.equal(ads.ADSTERRA_EXTRA_KEYS, ads.ADSTERRA_EXTRA_KEYS_MAIN);
  assert.equal(ads.ADCASH_ZONES, ads.ADCASH_ZONES_MAIN);
  assert.equal(ads.OWNER_ZONE_SNIPPETS, ads.OWNER_ZONE_SNIPPETS_MAIN);
});

test("loader: rerun repeat caps count used[], resize retries collapsed slots", () => {
  // Partner-deferred rerun must not assign a third banner instance or
  // a second native container for a key/zone already used twice/once.
  assert.ok(src.includes("(cands[i].native?(used[k]||0)>=1:(used[k]||0)>=2)"));
  assert.ok(src.includes("(used[k]||0)+(matchOf[k]?1:0)>=2"));
  // Owner widgets keep max 2 (Evadav native max 1) in activateOwner.
  assert.ok(src.includes('(used[key]||0)>=((key.indexOf("evadav:")===0||/:native$/.test(key))?1:2)'));
  // Rotate/resize across 510/768/1024 retries not-done collapsed slots.
  assert.ok(src.includes("lastBucket"));
  assert.ok(src.includes("w<510?0:w<768?1:w<1024?2:3"));
  assert.ok(src.includes("if(window.__rpAdsRun)window.__rpAdsRun()"));
  // Loader still parses as emitted JS.
  assert.doesNotThrow(() => new Function(ads.AD_LOADER_JS));
});

test("consent + banned formats + CSP Funding Choices host", () => {
  const consent = read("web/src/lib/consent.ts");
  assert.ok(consent.includes('src==="tcloaded"&&!state.ads'), "tcloaded denial never persisted");
  const csp = headers.split("\n").find((l) => l.includes("Content-Security-Policy-Report-Only")) || "";
  for (const dir of ["script-src", "frame-src"]) {
    const seg = csp.split(";").find((x) => x.trim().startsWith(dir)) || "";
    assert.ok(seg.includes("https://fundingchoicesmessages.google.com"), `CSP ${dir} FC host`);
  }
  assert.equal(ads.MONETAG_ENABLED, false);
  assert.equal(ads.MONETAG_INPAGE_ENABLED, false);
  assert.equal(ads.COINTRAFFIC_ENABLED, false);
  assert.equal(ads.INFOLINKS_ENABLED, false);
  assert.equal(ads.ROLLERADS_ENABLED, false);
  assert.equal(ads.HILLTOP_TRIAL.inPagePush.enabled, false);
  assert.equal(ads.HILLTOP_TRIAL.videoSlider.enabled, false);
  assert.equal(ads.HILLTOP_TRIAL.vast.enabled, true, "in-player VAST only");
  // Serving networks on the main build: exactly the three slot networks.
  const serving = ads.AD_NETWORKS.filter((n) => n.enabled && n.configured && n.slots.length);
  assert.deepEqual(serving.map((n) => n.name).sort(), ["adcash", "adsterra", "jubna"]);
  assert.ok(ads.pageNetworks("/en/us/gold/").length <= ads.MAX_NETWORKS_PER_PAGE);
  // Jubna is a serving network, not a candidate with a stale apex id.
  assert.ok(!("jubna" in ads.CANDIDATE_NETWORKS));
});
