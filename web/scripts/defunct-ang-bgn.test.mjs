// Defunct-currency board contract (audit 2026-12-24).
// ANG ceased to be legal tender in Curaçao/Sint Maarten on 2025-07-01
// (replaced at par by XCG, USD 1 = 1.79) and BGN ceased to be legal
// tender in Bulgaria on 2026-02-01 (euro adopted 2026-01-01 at the
// irrevocable EUR 1 = BGN 1.95583). The feed still carries both codes,
// so the live rates board quoted ANG beside XCG and BGN beside EUR as
// live dealing currencies. DEFUNCT_CURRENCIES (format.ts) is the one
// filter allCurrencies() applies to every display surface; the two
// codes belong in it beside HRK/SLL/ZWL. Their replacements must stay.
// Run: node web/scripts/defunct-ang-bgn.test.mjs [format.ts]
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const formatPath = process.argv[2] || join(here, "..", "src", "lib", "format.ts");
const format = readFileSync(formatPath, "utf8");

let fails = 0;
const check = (name, ok) => {
  console.log(`${ok ? "OK  " : "FAIL"} ${name}`);
  if (!ok) fails++;
};

const setMatch = format.match(/DEFUNCT_CURRENCIES[^=]*=\s*new Set\(\[([^\]]*)\]\)/);
check("DEFUNCT_CURRENCIES set is present", !!setMatch);
const codes = setMatch ? [...setMatch[1].matchAll(/"([A-Z]{3})"/g)].map((m) => m[1]) : [];
for (const code of ["HRK", "SLL", "ZWL", "ANG", "BGN"]) {
  check(`${code} is dropped from display surfaces`, codes.includes(code));
}
for (const code of ["XCG", "EUR", "SLE", "ZWG", "USD"]) {
  check(`replacement/live ${code} is not dropped`, !codes.includes(code));
}
check("no duplicate codes in the set", new Set(codes).size === codes.length);

if (fails) {
  console.error(`defunct-ang-bgn: ${fails} FAIL`);
  process.exit(1);
}
console.log("defunct-ang-bgn OK");
