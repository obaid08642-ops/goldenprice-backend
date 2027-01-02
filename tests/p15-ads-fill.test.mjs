import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as adsLib from "../web/src/lib/ads.ts";
const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const ads = read("web/src/lib/ads.ts");
const slot = read("web/src/components/AdSlot.astro");

test("extra placements flow: primary, passback, native, mobile", () => {
  for (const m of ["cashSizeAttr", "extraIds(ADSTERRA_EXTRA_KEYS", "extraIds(ADCASH_EXTRA_ZONES",
    'ADSTERRA_EXTRA_KEYS["native#2"]', "data-ad-native-key"])
    assert.ok(ads.includes(m), m);
  // Adcash primary sizes are no longer base-zones-only.
  assert.ok(ads.includes("const sizes = cashSizeAttr(name);"));
  // Mobile plan includes extras incl. a new Adcash 320x50 zone.
  assert.ok(ads.includes('extraIds(ADCASH_EXTRA_ZONES, "320x50")'));
  // Mobile assignment uses the mobile plan, not desktop sizes.
  assert.ok(ads.includes("if(MOBILE509)return mobileOpts(el)"));
});

test("owner-snippet networks config-wired, empty = off, banned refused", () => {
  for (const n of ["clickadu", "mondiad", "bitmedia", "coinzilla", "medianet", "revcontent"]) {
    assert.ok(ads.includes(`ownerNetReady("${n}")`), n);
    assert.ok(ads.includes(`${n}: {`), `${n} snippet map`);
  }
  assert.ok(ads.includes("OWNER_ZONE_SNIPPETS") && ads.includes("ownerSnippetOk"));
  assert.ok(ads.includes("<template>${found.html}</template>"), "inert until consent loader");
  assert.ok(ads.includes("function activateOwner(el)"));
  assert.ok(slot.includes("ownerSlotHtml"), "AdSlot renders owner networks");
  // No snippet pasted yet for the empty networks, on EITHER domain map
  // (owner codes only, never invented). Jubna/Evadav are the serving
  // exceptions, asserted in ads-post941-audit.test.mjs.
  for (const map of [adsLib.OWNER_ZONE_SNIPPETS_MAIN, adsLib.OWNER_ZONE_SNIPPETS_WORLD])
    for (const n of ["clickadu", "mondiad", "bitmedia", "coinzilla", "medianet", "revcontent"])
      assert.ok(Object.values(map[n]).every((v) => v === ""), `${n} snippet must stay empty until owner codes arrive`);
});

test("adsense rail+bottom registered; pair1 adsense inside pair", () => {
  const entry = ads.split('{ name: "adsense"')[1].split("},")[0];
  assert.ok(entry.includes('"rail"') && entry.includes('"bottom"'));
  assert.ok(!entry.includes('"rail2"'), "strip stays performance territory");
  assert.ok(slot.includes('name !== "pair1"'), "standalone pair1 adsense suppressed");
});

test("no duplicate sec2; history + en/developers carry slots", () => {
  const asset = read("web/src/components/AssetPage.astro");
  assert.equal(asset.match(/<AdSlot name="sec2"/g).length, 1);
  const hist = read("web/src/pages/[lang]/history.astro");
  assert.ok(hist.includes('<AdSlot name="mid"') && hist.includes('<AdSlot name="bottom"'));
  assert.ok(read("web/src/pages/en/developers.astro").includes('<AdSlot name="bottom"'));
  // Ad-free surfaces stay ad-free.
  assert.ok(!read("web/src/pages/404.astro").includes("<AdSlot"));
  assert.ok(read("web/src/pages/[lang]/data-deletion.astro").includes("noAds"));
});

test("check-ads exit is at the end (tail contracts reachable)", () => {
  const check = read("web/scripts/check-ads.mjs");
  assert.equal(check.match(/process\.exit\(1\)/g).length, 1);
  assert.ok(check.indexOf("Phase 15: owner-snippet") < check.indexOf("process.exit(1)"));
});
