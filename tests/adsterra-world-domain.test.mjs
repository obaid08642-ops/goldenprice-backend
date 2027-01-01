import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const ads = readFileSync(new URL("../web/src/lib/ads.ts", import.meta.url), "utf8");

const keysOf = (name) =>
  [...ads.split(`export const ${name}`)[1].split("} as const;")[0]
    .matchAll(/key: "([0-9a-f]{32})"/g)].map((m) => m[1]);

test("Adsterra inventory is domain-specific: main 7 vs world 7, disjoint", () => {
  const main = [...keysOf("ADSTERRA_BANNERS_MAIN"), ...keysOf("ADSTERRA_NATIVE_MAIN")];
  const world = [...keysOf("ADSTERRA_BANNERS_WORLD"), ...keysOf("ADSTERRA_NATIVE_WORLD")];
  assert.equal(main.length, 7, "main: 6 banners + native");
  assert.equal(world.length, 7, "world: 6 banners + native");
  assert.equal(new Set([...main, ...world]).size, 14, "no key shared across domains");
  // Selection is by build set (= domain, pinned in astro.config.mjs).
  assert.ok(ads.includes('__BUILD_SET__ === "world"'));
  assert.ok(ads.includes("ADSTERRA_IS_WORLD\n  ? ADSTERRA_BANNERS_WORLD\n  : ADSTERRA_BANNERS_MAIN"));
  assert.ok(ads.includes("ADSTERRA_IS_WORLD\n  ? ADSTERRA_NATIVE_WORLD\n  : ADSTERRA_NATIVE_MAIN"));
  assert.ok(ads.includes('ADSTERRA_IS_WORLD ? "6333757" : "6271819"'));
  // Every slot path reads the selected map, never a domain map directly.
  const rest = ads.split("ADSTERRA_NATIVE_MAIN")[1];
  assert.ok(!/ADSTERRA_(BANNERS|NATIVE)_(MAIN|WORLD)\[/.test(rest),
    "slot markup must use the build-selected ADSTERRA_BANNERS/NATIVE");
});
