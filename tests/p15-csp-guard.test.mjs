import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

// Apex build 9f31b181 failed check-csp-inline: #916 duplicated the
// AdSense is:inline push/watch block for the pair1 branch (19 -> 20).
// Push + fill watch now live once in the shared loader; slot markup
// carries no script, and the baseline ratcheted down to 18.
const adslot = fs.readFileSync("web/src/components/AdSlot.astro", "utf8");
const ads = fs.readFileSync("web/src/lib/ads.ts", "utf8");
const guard = fs.readFileSync("web/scripts/check-csp-inline.mjs", "utf8");

test("AdSlot carries no inline script", () => {
  assert.equal((adslot.match(/<script is:inline/g) || []).length, 0);
});

test("shared loader activates AdSense slots once", () => {
  assert.match(ads, /function activateAdsense\(el\)/);
  assert.match(ads, /data-ad-network="adsense"\]:not\(\[data-ad-done\]\)/);
  assert.match(ads, /window\.adsbygoogle=window\.adsbygoogle\|\|\[\]\)\.push/);
});

test("csp baseline ratcheted to 18, never raised", () => {
  assert.match(guard, /astroInlineScripts: 18,/);
});
