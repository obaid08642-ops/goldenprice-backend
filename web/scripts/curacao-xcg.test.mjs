// Curaçao currency contract (audit 2026-12-24).
// The Caribbean guilder (XCG) replaced the Netherlands Antillean guilder
// (ANG) as legal tender in Curaçao on 2025-03-31, at par, keeping the
// USD 1 = 1.79 peg; ANG ceased to be legal tender on 2025-07-01 (CBCS:
// centralbank.cw, press release 2025-008 and the Caribbean guilder FAQ).
// Live /en/cw/gold/ still titled "per gram in ANG" and the switcher short
// name still said "Antillean Guilder", while /api/rates already carries
// XCG at the same 1.79 peg — so the fix is the country currency code plus
// dropping the dead ANG short-name entry; no price value moves.
// Run: node web/scripts/curacao-xcg.test.mjs [countries.ts] [short-names.ts]
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const countriesPath = process.argv[2] || join(here, "..", "src", "data", "countries.ts");
const shortPath = process.argv[3] || join(here, "..", "src", "lib", "short-names.ts");
const countries = readFileSync(countriesPath, "utf8");
const short = readFileSync(shortPath, "utf8");

let fails = 0;
const check = (name, ok) => {
  console.log(`${ok ? "OK  " : "FAIL"} ${name}`);
  if (!ok) fails++;
};

check("CW country currency is XCG",
  /\{ code: "CW", cur: "XCG"/.test(countries));
check("no country still uses ANG",
  !/cur: "ANG"/.test(countries));
check("AW keeps its own guilder AWG (Aruba did not change)",
  /\{ code: "AW", cur: "AWG"/.test(countries));
check("switcher short names carry no dead ANG entry",
  !/^\s*ANG: \{/m.test(short));
check("no Antillean short name survives",
  !/Antillean Guilder|Antilliaanse gulden/.test(short));
// The replacement name must render from ICU in the page languages, so
// dropping the short entry cannot blank the switcher row.
for (const lang of ["en", "nl", "ar", "ka"]) {
  const name = new Intl.DisplayNames([lang], { type: "currency" }).of("XCG");
  check(`ICU names XCG in ${lang} (${name})`, typeof name === "string" && name !== "XCG");
}

if (fails) {
  console.error(`curacao-xcg: ${fails} FAIL`);
  process.exit(1);
}
console.log("curacao-xcg OK");
