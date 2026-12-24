// Copy-truth cadence pin (audit 2026-12-24): #824 corrected llms.txt /
// llms-full.txt to the real poll cadence (live.ts POLL_MS: precious /
// energy / crypto-alt check every 20s, BTC/ETH every 15s, indices 30s),
// but check-copy-truth still pinned the stale "30 seconds" literal, so
// the post-build guard failed the apex publish from main 75e60e4f
// (deployment bcd6be1c) even though check-schema/check-seo passed.
// The pin must require the true 20s claim and must not demand 30s.
// Run: node web/scripts/copy-truth-cadence-pin.test.mjs [path]
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const file = process.argv[2] || join(here, "check-copy-truth.mjs");
const src = readFileSync(file, "utf8");

let fails = 0;
const check = (name, ok) => {
  console.log(`${ok ? "OK  " : "FAIL"} ${name}`);
  if (!ok) fails++;
};

check("llms pin requires 20 seconds",
  src.includes('"world.radarprice.org", "20 seconds", "15 seconds"'));
check("llms pin no longer demands stale 30 seconds",
  !src.includes('"30 seconds"'));
check("cadence comment matches live.ts POLL_MS truth",
  src.includes("CHECK for the latest price every 20 seconds (live.ts POLL_MS:") &&
  src.includes("BTC/ETH update every 15 seconds"));

console.log(fails ? `copy-truth-cadence-pin FAIL (${fails})` : "copy-truth-cadence-pin OK");
process.exit(fails ? 1 : 0);
