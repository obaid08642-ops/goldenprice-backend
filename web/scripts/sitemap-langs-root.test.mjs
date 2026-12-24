// Sitemap-langs brand-root count contract (audit 2026-12-24).
// sitemap-[lang].xml.ts unshifts the apex brand root "/" into the main
// build's sitemap (visibility fix 2026-12-23), but sitemap-langs.json.ts
// counted only per-language entries, so its totalUrls read one short of
// the sitemap it mirrors (19,809 reported vs 19,810 listed on apex).
// The root is language-neutral: counted once at top level as
// brandRootUrls (1 on main, 0 on world), never inside a language total,
// so sum(languages.*.total) + brandRootUrls === totalUrls on both hosts.
// Run: node web/scripts/sitemap-langs-root.test.mjs [path-to-sitemap-langs.json.ts]
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const file = process.argv[2] || join(here, "..", "src", "pages", "sitemap-langs.json.ts");
const src = readFileSync(file, "utf8");

let fails = 0;
const check = (name, ok) => {
  console.log(`${ok ? "OK  " : "FAIL"} ${name}`);
  if (!ok) fails++;
};

check("brandRootUrls is 1 on main, 0 on world",
  /const brandRootUrls = IS_WORLD \? 0 : 1;/.test(src));
check("brand root added to totalUrls exactly once",
  (src.match(/totalUrls \+= brandRootUrls;/g) || []).length === 1);
check("brandRootUrls exposed in the JSON body",
  /^\s+brandRootUrls,$/m.test(src));
check("per-language total stays country+cities+global+editorial (root not attributed to a language)",
  src.includes("const total = country + cities + global + editorial;"));
check("totalUrls still accumulates every language total",
  src.includes("totalUrls += total;"));

if (fails) {
  console.error(`sitemap-langs-root: ${fails} FAIL`);
  process.exit(1);
}
console.log("sitemap-langs-root OK");
