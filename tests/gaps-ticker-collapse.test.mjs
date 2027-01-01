import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const ads = readFileSync(new URL("../web/src/lib/ads.ts", import.meta.url), "utf8");
const css = readFileSync(new URL("../web/src/styles/global.css", import.meta.url), "utf8");
test("transient gaps: reserve collapses at 3.5s, verdict unchanged", () => {
  assert.ok(ads.includes("el.__rpReserveAt=Date.now()+3500"));
  assert.ok(!ads.includes("el.__rpReserveAt=Date.now()+7000"));
  assert.ok(ads.includes("__rpDeadline=Date.now()+8000")); // fill verdict intact
  assert.ok(ads.includes("requestIdleCallback(run,{timeout:300})"));
  assert.ok(ads.includes("setTimeout(go,1200)"));
});
test("ticker: not a black band, empty ticker hidden", () => {
  assert.ok(css.includes(".tk{background:color-mix(in srgb,var(--accbg) 55%,var(--card));color:var(--fg)}"));
  assert.ok(css.includes(".tk:not(:has(.tk-i)){display:none}"));
});
