// World-build redirect-chain contract (gap scan 2026-12-24).
// English's canonical host is the apex: on the world build the EN_HUBS
// rules 301 /en/<hub>/ to the apex and the dynamic rules 301 /en/<cc>/
// there. Two generated families still targeted those world URLs
// relatively, so they chained two 301s before landing:
//   /ka/widget/ -> world /en/widget/ -> apex /en/widget/
//   /en/        -> world /en/us/     -> apex /en/us/
// (the compare-subpage family already targets the apex directly on
// the world build). Both families must target the apex directly on
// the world build, stay relative on the main build (their canonical
// host), and the regeneration strip must match BOTH spellings or a
// second world run keeps the absolute rules as "hand-authored" and
// duplicates them.
// Run: node web/scripts/world-hub-chain.test.mjs [path]
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const file = process.argv[2] || join(here, "world-redirects.mjs");
const src = readFileSync(file, "utf8");

let fails = 0;
const check = (name, ok) => {
  console.log(`${ok ? "OK  " : "FAIL"} ${name}`);
  if (!ok) fails++;
};

check("world en/ar-hub rules target the apex directly (no /en/<hub>/ chain)",
  src.includes('EN_AR_HUBS.map((p) => `/${l.code}/${p}/ ${isWorld ? "https://radarprice.org" : ""}/en/${p}/ 301`)'));
check("world /en/ root targets the apex directly (no /en/us/ chain)",
  src.includes('const home = `${isWorld && l.code === "en" ? "https://radarprice.org" : ""}/${l.code}/${LANG_HOME[l.code].toLowerCase()}/`'));
check("hub-rule strip matches both relative and absolute spellings (idempotent regeneration)",
  src.includes("new RegExp(`^\\\\/[a-z-]+\\\\/(${EN_AR_HUBS.join(\"|\")})\\\\/ (?:https:\\\\/\\\\/radarprice\\\\.org)?\\\\/en\\\\/\\\\1\\\\/ 301$`)"));
check("root-rule strip matches both relative and absolute spellings (idempotent regeneration)",
  src.includes("/^\\/[a-z-]+\\/? (?:https:\\/\\/radarprice\\.org)?\\/[a-z-]+\\/[a-z]{2}\\/ 301$/"));

console.log(fails ? `world-hub-chain: ${fails} FAIL` : "world-hub-chain OK");
process.exit(fails ? 1 : 0);
