import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const ads = read("web/src/lib/ads.ts");
const headers = read("web/public/_headers");

test("Evadav Native wired world-only from owner screenshot code", () => {
  const src = "https://curoax.com/na/waWQiOjEyNDQxNTEsInNpZCI6MTgzNDUyMywid2lkIjo3NTM1NTYsInNyYyI6Mn0=eyJ.js";
  const worldMap = ads.split("OWNER_ZONE_SNIPPETS_WORLD")[1].split("OWNER_ZONE_SNIPPETS =")[0];
  const mainMap = ads.split("OWNER_ZONE_SNIPPETS_MAIN")[1].split("OWNER_ZONE_SNIPPETS_WORLD")[0];
  assert.ok(worldMap.includes(`'<script async src="${src}"></script>'`), "snippet exact in world map");
  assert.ok(mainMap.includes('evadav: { "native": "" }') && !mainMap.includes("curoax"),
    "empty on main build (apex code owed)");
  assert.ok(ads.includes('ownerNetReady("evadav")'), "registry derives from snippet");
  const entry = ads.split('{ name: "evadav"')[1].split("},")[0];
  assert.ok(entry.includes('"bottom"') && entry.includes('"tileNative"'));
  assert.ok(entry.includes('"native"'));
  assert.equal(headers.split("https://curoax.com").length - 1, 3, "CSP script/connect/frame");
});

test("Monetag In-Page Push world zone rejected, not installed", () => {
  assert.ok(ads.includes("export const MONETAG_ENABLED = false;"));
  assert.ok(ads.includes("export const MONETAG_INPAGE_ENABLED = false;"));
  for (const marker of ["nap" + "5k.com", "1261" + "8018"])
    assert.ok(!ads.includes(marker) && !headers.includes(marker), marker);
});
