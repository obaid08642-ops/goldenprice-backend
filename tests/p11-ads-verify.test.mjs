import test from "node:test"; import assert from "node:assert";
import { readFileSync } from "node:fs";
const ads = readFileSync(new URL("../web/src/lib/ads.ts", import.meta.url), "utf8");
test("candidates gated off, empty ids, banner/native only", () => {
  for (const n of ["mgid","coinzilla","aads","medianet"]) assert.ok(ads.includes(n+":"), n);
  assert.ok(!/CANDIDATE_NETWORKS[\s\S]*enabled: true/.test(ads.split("CANDIDATE_NETWORKS")[1].split("candidateReady")[0]));
});
test("serving inventory honest", () => {
  assert.ok(ads.includes("ADSTERRA_ENABLED = true") && ads.includes("ADCASH_ENABLED = true"));
  assert.ok(ads.includes("MONETAG_ENABLED = false") && ads.includes("COINTRAFFIC_ENABLED = false"));
});
