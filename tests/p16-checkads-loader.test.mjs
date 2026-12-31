import test from "node:test"; import assert from "node:assert";
import { readFileSync } from "node:fs";
const check = readFileSync(new URL("../web/scripts/check-ads.mjs", import.meta.url), "utf8");
const ads = readFileSync(new URL("../web/src/lib/ads.ts", import.meta.url), "utf8");
test("check-ads pins AdSense verdict in shared loader, not AdSlot inline", () => {
  assert.ok(check.includes("function activateAdsense"));
  assert.ok(!check.includes("AdSense inline lost"));
  assert.ok(ads.includes("function activateAdsense"));
  assert.ok(ads.includes("Date.now()-loadAt>=700"));
});
