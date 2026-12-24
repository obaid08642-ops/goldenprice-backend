// Guard: retail source names/URLs/notes must never ship in data-boot
// (owner rule: no upstream/source name on any public or hidden surface).
// Client render.ts uses only retail.sources.length, so boot carries
// length-preserving empty stubs. ASSETPAGE_PATH override = negative run.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const here = dirname(fileURLToPath(import.meta.url));
const p = process.env.ASSETPAGE_PATH || join(here, "../src/components/AssetPage.astro");
const s = readFileSync(p, "utf8");
let fail = 0;
const pin = (ok, label) => { if (!ok) { console.error("FAIL", label); fail++; } };
pin(/const bootRetail = retail \? \{ \.\.\.retail, notes: undefined, sources: \(retail\.sources \?\? \[\]\)\.map\(\(\) => \(\{\}\)\) \} : retail;/.test(s), "bootRetail strips notes+sources, keeps length");
pin(/JSON\.stringify\(\{ retail: bootRetail,/.test(s), "boot serializes bootRetail, not raw retail");
pin(!/JSON\.stringify\(\{ retail,/.test(s), "raw retail not serialized");
if (fail) process.exit(1);
console.log("boot-source-privacy OK");
