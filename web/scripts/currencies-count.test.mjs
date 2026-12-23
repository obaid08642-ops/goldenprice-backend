// Currencies-board count contract (audit 2026-12-23).
// The dict curr_title/curr_desc bake in "166" — the raw /api/rates
// feed-key count, USD and the three defunct codes (HRK/SLL/ZWL, dropped
// by allCurrencies) included. The board itself shows rows.length
// currencies against USD (162 live-measured 2026-12-23), so the page
// title/description/JSON-LD name contradicted the board's own count
// badge and editorial paragraph. The page must substitute the real
// row count for the baked literal everywhere it prints curr_title /
// curr_desc. Run: node web/scripts/currencies-count.test.mjs [path]
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const file = process.argv[2] || join(here, "..", "src", "pages", "[lang]", "currencies.astro");
const src = readFileSync(file, "utf8");

let fails = 0;
const check = (name, ok) => {
  console.log(`${ok ? "OK  " : "FAIL"} ${name}`);
  if (!ok) fails++;
};

check("withBoardCount substitutes the baked 166 with rows.length",
  /const withBoardCount = \(s: string\) => s\.replaceAll\("166", String\(rows\.length\)\)/.test(src));
check("title uses withBoardCount(curr_title)",
  src.includes('withBoardCount(t(lang, "curr_title", { cur: "USD" }))'));
check("description uses withBoardCount(curr_desc)",
  src.includes('withBoardCount(t(lang, "curr_desc", { cur: "USD" }))'));
check("no bare curr_title/curr_desc reaches title, description or JSON-LD",
  !/(?<!withBoardCount\()t\(lang, "curr_(title|desc)"/.test(src));
check("board count badge still prints rows.length",
  src.includes('<span class="n">{rows.length}</span>'));

console.log(fails ? `currencies-count: ${fails} FAIL` : "currencies-count OK");
process.exit(fails ? 1 : 0);
