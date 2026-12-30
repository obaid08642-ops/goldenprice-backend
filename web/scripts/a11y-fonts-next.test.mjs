// A11y/fonts slice after #759/#760 (audit 2026-12-23): static pins.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => readFileSync(join(root, p), "utf8");
let fails = 0;
const pin = (name, ok) => { if (!ok) { console.error("FAIL", name); fails++; } };
const base = read("src/layouts/Base.astro");
const css = read("src/styles/global.css");
// Every non-Inter script lang loads its Noto family; zh-tw is TC not SC.
for (const [lang, fam] of [["ka","Georgian"],["hy","Armenian"],["he","Hebrew"],["th","Thai"],["lo","Lao"],["km","Khmer"],["my","Myanmar"],["bn","Bengali"],["as","Bengali"],["ta","Tamil"],["te","Telugu"],["kn","Kannada"],["ml","Malayalam"],["gu","Gujarati"],["pa","Gurmukhi"],["or","Oriya"],["si","Sinhala"],["am","Ethiopic"],["ti","Ethiopic"],["ko","KR"],["mr","Devanagari"],["ne","Devanagari"]])
  pin(`noto ${lang}`, base.includes(`${lang}: "Noto+Sans+${fam}"`) && css.includes(`"Noto Sans ${fam}"`));
pin("zh-tw TC", base.includes('"zh-tw": "Noto+Sans+TC"') && !base.includes('"zh-tw": "Noto+Sans+SC"') && css.includes(':lang(zh-tw){font-family:"Noto Sans TC"'));
pin("arabic script stack", css.includes(':lang(fa)') && css.includes(':lang(ur)'));
pin("prefers-contrast", css.includes("@media (prefers-contrast:more)"));
pin("footer nav named (localized footer_nav 97/97)", base.includes('<nav aria-label={t(lang, "footer_nav")}>'));
pin("city th USD", read("src/pages/[lang]/[country]/cities/[city].astro").includes('<span class="sr-only">USD</span>'));
pin("alert delete context", read("src/scripts/live.ts").includes('aria-label="${esc(ptxt("pushDel", "Delete"))}: ${esc(a.sym)}'));
pin("chart label title", read("src/components/AssetPage.astro").includes('<div id="chart" role="img" aria-label={title}>') && !read("src/components/AssetPage.astro").includes('aria-label={aName}'));
if (fails) process.exit(1);
console.log("a11y-fonts-next: OK");
