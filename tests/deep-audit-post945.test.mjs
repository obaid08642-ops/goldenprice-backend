// Deep audit post-#945 (2027-01-02): remaining code-fixable defects.
// Denominators at audit: slots 29/29, languages 49 main + 48 world =
// 97/97, countries 215/215, AdSense unit ids 0/29 (owner), apex
// serving 14 units, world serving 14 units (docs/ADS-OWNER-PLACEMENTS.md).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as ads from "../web/src/lib/ads.ts";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const base = read("web/src/layouts/Base.astro");
const chart = read("web/src/scripts/chart.ts");
const consent = read("web/src/lib/consent.ts");
const notif = read("web/src/scripts/notifications.ts");

test("owner-snippet size plan covers 29/29 slots incl. rail2", () => {
  assert.deepEqual(Object.keys(ads.OWNER_SLOT_SIZES).sort(),
    Object.keys(ads.AD_SLOTS).sort());
  // Jubna 300x250 can now fill the rail column (was unreachable).
  const found = ads.ownerSnippetFor("jubna", "rail2");
  assert.equal(found?.size, "300x250");
  assert.ok(ads.ownerSlotHtml("jubna", "rail2", "en").includes('data-owner-key="jubna:300x250"'));
});

test("owner native widgets once per page, banners at most twice", () => {
  assert.ok(ads.AD_LOADER_JS.includes(
    '(used[key]||0)>=((key.indexOf("evadav:")===0||/:native$/.test(key))?1:2)'));
});

test("Adcash bottom/tileNative carry Adsterra passback sizes", () => {
  for (const slot of ["bottom", "tileNative"]) {
    const html = ads.adcashSlotHtml(slot, "en");
    assert.ok(html.includes('data-adcash-sizes="300x250:'), slot);
    assert.ok(html.includes('data-ad-sizes="300x250:'), `${slot} passback`);
  }
});

test("dropdowns: country list on tail pages, cross-domain pref stored", () => {
  assert.ok(base.includes('<div class="dd dd-cc">'));
  assert.ok(!base.includes('hidden={tail}'));
  assert.ok(base.includes('replace(/^https:\\/\\/(?:world\\.)?radarprice\\.org(?=\\/)/, "")'));
  assert.ok(base.includes("localStorage.setItem(\"pref\", JSON.stringify({ path: prefPath }))"));
  // Compact panel, full lists: 97 languages / 215 countries payloads.
  assert.ok(base.includes("ALL_LANGS.map"));
  assert.ok(base.includes("COUNTRIES.map"));
});

test("chart .fsx fallback closes on Escape and returns focus", () => {
  assert.ok(chart.includes('e.key === "Escape" && target.classList.contains("fsx")'));
  assert.ok(chart.includes("btn.focus()"));
});

test("consent banner reachable in app shell; notif sync failure honest", () => {
  assert.ok(!consent.includes("if(banner||window.Capacitor)return;"));
  assert.ok(notif.includes('if (!(await postWebPrefs()))'));
});
