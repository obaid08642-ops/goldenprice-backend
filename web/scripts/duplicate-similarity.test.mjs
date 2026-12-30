// Duplicate/thin-content defence pins (Phase 2 slice A).
// Run: node web/scripts/duplicate-similarity.test.mjs [webRoot]
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";

const here = dirname(fileURLToPath(import.meta.url));
const root = process.argv[2] || join(here, "..");
const read = (p) => readFileSync(join(root, p), "utf8");
let fails = 0;
const check = (name, ok) => { console.log(`${ok ? "OK  " : "FAIL"} ${name}`); if (!ok) fails++; };

const render = read("src/lib/render.ts");
const page = read("src/components/AssetPage.astro");
const unique = read("src/lib/unique.ts");
const pkg = JSON.parse(read("package.json"));

check("unique facts renderer exists with local/global/delta/karat rows",
  render.includes("export function renderUniqueFacts") && render.includes("global_vs_local") && render.includes("c.gp") && render.includes("karat"));
check("unique facts wired into asset page", page.includes("renderUniqueFacts(c)") && page.includes('id="unique-facts"'));
check("tail meta leads with baked price/change/date", page.includes("Tail meta uniqueness") && page.includes("singlePrice != null"));
check("index/FX/native FAQ exists", page.includes("Kind FAQ for index/FX/native-currency") && page.includes("about_index") && page.includes("about_forex"));
check("similarity helpers exported", unique.includes("export function textSimilarity") && unique.includes("export function uniqueFactRows"));
check("guard wired into npm check", pkg.scripts.check.includes("check-duplicate-similarity.mjs"));

try {
  const out = execFileSync("node", [join(here, "check-duplicate-similarity.mjs"), root], { encoding: "utf8" });
  console.log(out.trim());
  check("similarity guard passes", out.includes("after-median under threshold"));
} catch (e) {
  console.log(String(e.stdout ?? e));
  check("similarity guard passes", false);
}
process.exit(fails ? 1 : 0);
