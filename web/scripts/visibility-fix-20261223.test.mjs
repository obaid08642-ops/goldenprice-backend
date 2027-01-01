// Visibility fix contract (2026-12-23 deep-research follow-up).
// Pins the five code-fixable findings so they cannot silently regress:
// 1 brand root self-canonical + full Organization sameAs,
// 2 honest sitemap lastmod (proven move only, no tool-page stamps),
// 3 gold title/H1 search intent (karat 21 + currency name),
// 4 sister-country same-asset links,
// 5 composed karat phrases carry the karat word, never a bare number.
// Run: node web/scripts/visibility-fix-20261223.test.mjs
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const read = (p) => readFileSync(join(here, "..", p), "utf8");

let fails = 0;
const check = (name, ok) => {
  console.log(`${ok ? "OK  " : "FAIL"} ${name}`);
  if (!ok) fails++;
};

const root = read("src/pages/index.astro");
check("root canonical is apex brand root", root.includes('rel="canonical" href={absLangUrl("en", "/")}'));
check("root canonical not /en/us/", !root.includes('rel="canonical" href={absLangUrl("en", "/en/us/")}'));
check("root has no meta refresh", !/http-equiv="refresh"/.test(root));
check("root Organization uses ORG_SAME_AS", root.includes("sameAs: [...ORG_SAME_AS]"));
check("root geo redirect script kept", root.includes("/cdn-cgi/trace") && root.includes("location.replace"));

const app = read("src/data/app.ts");
check("ORG_SAME_AS has Wikidata Q142381375", app.includes("https://www.wikidata.org/wiki/Q142381375"));
check("ORG_SAME_AS has telegram+play, no whatsapp (owner 2027-01-01)",
  app.includes("SOCIAL_LINKS.telegram") && !app.includes("whatsapp") && app.includes("APP_LINKS.play"));

const smap = read("src/pages/sitemap-[lang].xml.ts");
check("asset lastmod requires proven move", smap.includes("it.changePct === 0") && smap.includes("it.stale"));
check("tool slugs carry no lastmod", smap.includes('s === "" ? dataDay : ""'));
check("brand root in apex sitemap only", smap.includes('if (!IS_WORLD) all.unshift(`<url><loc>${absLangUrl("en", "/")}</loc></url>`)'));

const asset = read("src/components/AssetPage.astro");
check("gold title karat 21 from dictionary", asset.includes('`${kwOf(lang, "karat")} 21`'));
check("gold title currency name", asset.includes("currencyName(lang, country.cur)"));
check("H1 is title phrase via ctx/boot", asset.includes("c.h1 = title") && asset.includes("h1: view === \"asset\" ? title : undefined"));
check("sister links gated + ka excluded", asset.includes('id="sisters"') && asset.includes('lang !== "ka"') && asset.includes("pageExists(lang, x, slug, pricedCoreSlugs)"));
check("Dataset creator full sameAs", asset.includes("sameAs: [...ORG_SAME_AS]"));

const render = read("src/lib/render.ts");
check("renderHero uses ctx.h1", render.includes("c.h1 ?") && render.includes("h1Html"));
const live = read("src/scripts/live.ts");
check("live re-render keeps h1", live.includes("h1: boot.h1"));

const kw2 = read("src/data/kw2.ts");
check("composed karat phrase carries karat word", kw2.includes('kwOf(lang, "karat") + " " + k'));
check("no bare karat number append", !kw2.includes('build(["price", "asset", "today", "karat"]) + " " + k'));

const indexnow = read("scripts/indexnow-ping.mjs");
check("indexnow empty-lastmod transition not changed", indexnow.includes("lm && live.get(loc) && live.get(loc) !== lm"));

if (fails) { console.log(`visibility-fix-20261223: ${fails} FAIL`); process.exit(1); }
console.log("visibility-fix-20261223: OK");
