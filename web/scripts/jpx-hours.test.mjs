// JPX trading-hours contract (audit 2026-12-24).
// The asset-page spec block prints VENUE_HOURS for the asset's venue
// class. The jpx class still carried the pre-2024 Tokyo close
// (09:00-15:00 JST), so the Nikkei 225 and Toyota pages told readers
// the market closes at 15:00. Tokyo Stock Exchange extended the
// afternoon session by 30 minutes to 12:30-15:30 with arrowhead 4.0
// on 2024-11-05 (JPX/TSE final decision, 2023-09-20). The generated
// specs.ts and its generator gen-specs.mjs must agree, or the next
// regeneration would silently revert the fix.
// Run: node web/scripts/jpx-hours.test.mjs [specsPath] [genPath]
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const specsFile = process.argv[2] || join(here, "..", "src", "data", "specs.ts");
const genFile = process.argv[3] || join(here, "gen-specs.mjs");
const specs = readFileSync(specsFile, "utf8");
const gen = readFileSync(genFile, "utf8");

let fails = 0;
const check = (name, ok) => {
  console.log(`${ok ? "OK  " : "FAIL"} ${name}`);
  if (!ok) fails++;
};

const WANT = 'jpx: "Mon–Fri · 09:00–15:30 JST"';
check("specs.ts jpx hours close 15:30 JST", specs.includes(WANT));
check("gen-specs.mjs jpx hours close 15:30 JST", gen.includes(WANT));
check("no stale 15:00 JST close in specs.ts", !specs.includes("09:00–15:00 JST"));
check("no stale 15:00 JST close in gen-specs.mjs", !gen.includes("09:00–15:00 JST"));
// The two assets on the jpx class keep pointing at it.
for (const slug of ["nikkei-225", "toyota"]) {
  const m = new RegExp(`"${slug}": \\{[^}]*"hours": "jpx"`).exec(specs);
  check(`${slug} uses the jpx hours class`, !!m);
}

if (fails) {
  console.error(`jpx-hours: ${fails} FAIL`);
  process.exit(1);
}
console.log("jpx-hours OK");
