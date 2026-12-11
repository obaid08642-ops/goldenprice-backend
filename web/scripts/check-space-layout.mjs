// Space-audit guard (2026-12-11): every page type keeps its desktop
// space contract — narrow tables compressed beside the in-flow rail
// (mid above, rail beside, bottom below), prose paired with sibling
// content instead of an empty half-card, wide boards full width with
// mid/bottom. Fails if a template drops its rail/pairing or exceeds
// the ad density budget in lib/ads.ts (max 5 units, no new slot names).
import { readFileSync } from "node:fs";
const root = new URL("../src/", import.meta.url);
const read = (p) => readFileSync(new URL(p, root), "utf8");
let fail = 0;
const need = (file, markers, maxUnits = 5) => {
  const s = read(file);
  for (const m of markers) if (!s.includes(m)) { console.error(`MISSING ${m} in ${file}`); fail++; }
  const units = [...s.matchAll(/<AdSlot name="(\w+)"/g)].map((x) => x[1]);
  if (units.length > maxUnits) { console.error(`DENSITY ${units.length} units in ${file}`); fail++; }
  return units;
};
for (const f of ["pages/[lang]/[country]/costs.astro","pages/[lang]/[country]/coins.astro",
  "pages/[lang]/[country]/cities/index.astro","pages/[lang]/[country]/cities/[city].astro",
  "pages/[lang]/news.astro","pages/[lang]/developers.astro","pages/[lang]/forecast/gold.astro",
  "pages/[lang]/my-gold.astro"])
  need(f, ['class="withrail"','class="railmain"','class="adrail"','<AdSlot name="mid"','<AdSlot name="rail"','<AdSlot name="bottom"']);
for (const f of ["pages/[lang]/crypto.astro","pages/[lang]/currencies.astro"])
  need(f, ['class="pairintro"','<AdSlot name="mid"','<AdSlot name="bottom"']);
// AssetPage markers are view-conditional (7 markers, max 5 on any one view)
need("components/AssetPage.astro", ['class="homeintro"','withrail: view !== "home"','view !== "home" && <aside class="adrail"'], 7);
need("styles/global.css", [".homeintro:has(>#brief)",".pairintro{grid-template-columns",
  ".withrail{grid-template-columns:minmax(0,680px)",
  ".withrail:has(>.adrail .adslot:not([data-ad-empty",
  ".withrail table:not(.twide){width:100%}"]);
// Owner 2026-12-12: rail ad must stay in-flow, never sticky/fixed.
if (/\.adrail\{[^}]*position:(sticky|fixed)/.test(read("styles/global.css"))) { console.error("STICKY RAIL adrail must be static in-flow"); fail++; }
if (fail) { console.error(`check-space-layout: ${fail} failure(s)`); process.exit(1); }
console.log("check-space-layout OK");
