// Hub breadcrumb home contract (audit 2026-12-24).
// /{lang}/ itself 301-redirects to the language's home-country page
// (web/scripts/world-redirects.mjs), so a BreadcrumbList whose first
// item is the bare language root names a redirecting URL — the same
// defect #760 fixed on asset pages and check-pages.mjs already pins
// for /{lang}/p/ ("the breadcrumb first item is that final
// /{lang}/{cc}/ URL, never the redirecting language root"). The hub
// families below still shipped the redirecting root; each already
// resolves its home country via langHomeCountry(), so the first item
// now names that final page.
// Run: node web/scripts/hub-breadcrumb-home.test.mjs [root]
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = process.argv[2] || join(here, "..", "src", "pages", "[lang]");

const FAMILIES = [
  "news.astro",
  "status.astro",
  "data-deletion.astro",
  "partners.astro",
  join("forecast", "gold.astro"),
  join("p", "index.astro"),
  join("compare", "index.astro"),
];

let fails = 0;
const check = (name, ok) => {
  console.log(`${ok ? "OK  " : "FAIL"} ${name}`);
  if (!ok) fails++;
};

for (const rel of FAMILIES) {
  const src = readFileSync(join(root, rel), "utf8");
  const crumb = src.split("\n").find((l) => l.includes('"BreadcrumbList"')) || "";
  check(`${rel} carries a BreadcrumbList`, crumb.length > 0);
  check(
    `${rel} breadcrumb first item is the final home-country page`,
    /position: 1, name: SITE_NAME, item: .*\/\$\{lang\}\/\$\{[^}]*\.toLowerCase\(\)\}\//.test(crumb),
  );
  check(
    `${rel} breadcrumb never names the redirecting language root`,
    !crumb.includes("item: `${site}/${lang}/`") &&
      !crumb.includes("item: absLangUrl(lang, `/${lang}/`)"),
  );
}

if (fails) {
  console.error(`hub-breadcrumb-home: ${fails} FAIL`);
  process.exit(1);
}
console.log("hub-breadcrumb-home OK");
