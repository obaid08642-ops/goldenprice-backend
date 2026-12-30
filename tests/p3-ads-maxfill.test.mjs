import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
const ads = readFileSync(new URL("../web/src/lib/ads.ts", import.meta.url), "utf8");
const slot = readFileSync(new URL("../web/src/components/AdSlot.astro", import.meta.url), "utf8");
const css = readFileSync(new URL("../web/src/styles/global.css", import.meta.url), "utf8");

test("new fixed slot types exist with plans", () => {
  for (const n of ["sec1","sec2","sec3","sec4","pair1","pair2","tabRail","homeRail","footWide","small1","tileNative"]) {
    assert.ok(ads.includes(`${n}: ""`), `${n} in AD_SLOTS empty-safe`);
    assert.ok(new RegExp(`${n}: \\{ sizes:`).test(ads), `${n} plan`);
  }
});
test("rail5/6/7 rendered in strip, pair side-by-side, footWide before bottom", () => {
  assert.ok(slot.includes('"rail3", "rail4", "rail5", "rail6", "rail7"'));
  assert.ok(slot.includes('class="adpair"') && slot.includes('name="pair2"'));
  assert.ok(slot.includes('name="footWide"'));
  assert.ok(css.includes(".adpair{") && css.includes("tabRail"));
});
test("no sticky/overlay ads; global matching + density + telemetry", () => {
  assert.ok(!css.includes(".withrail>.adrail{position:sticky"));
  for (const m of ["chooseAll","densityCap","__rpAdLog","viewable","tryAssign"]) assert.ok(ads.includes(m), m);
  assert.match(ads, /MAX_NETWORKS_PER_PAGE = 5/);
});
test("owner placement config empty-safe, rejected networks stay off", () => {
  for (const m of ["ADSTERRA_EXTRA_KEYS","ADCASH_EXTRA_ZONES","CLICKADU_ZONES","MONDIAD_ZONES","BITMEDIA_ZONES"])
    assert.ok(ads.includes(m), m);
  assert.match(ads, /ROLLERADS_ENABLED = false/);
  assert.match(ads, /MONETAG_ENABLED = false/);
  assert.ok(!/sizes: \["inpagepush"\]/.test(ads.split("rollerads")[1] || ""));
});
test("ads.txt + app-ads.txt google line, no invented lines", () => {
  const a = readFileSync(new URL("../web/public/ads.txt", import.meta.url), "utf8");
  const b = readFileSync(new URL("../web/public/app-ads.txt", import.meta.url), "utf8");
  assert.ok(a.includes("google.com, pub-3802691403744261, DIRECT"));
  assert.ok(b.includes("google.com, pub-3802691403744261, DIRECT"));
  assert.ok(existsSync(new URL("../docs/ADS-OWNER-PLACEMENTS.md", import.meta.url)));
});
test("loader parses", () => {
  const m = ads.match(/export const AD_LOADER_JS = `([\s\S]*?)`;/);
  const emitted = Function("return `" + m[1].replace(/\$\{[^}]*\}/g, "0") + "`")();
  new Function(emitted);
});
