// Per-language sitemap URL counts (audit 2026-12-17, lane 1 §2).
// The sitemap children are 4 numeric chunks per host (lib/sitemap-chunks.ts:
// per-language children were retired at the 20,000-file hosting cap), which
// lost the per-language monitoring Search Console/Bing gave for free when
// each language had its own sitemap file. This single generated report
// restores that visibility — one file per host, counts recomputed from the
// same catalogue the sitemap itself is generated from, so a language
// silently dropping out of the sitemap shows up here as a zero/short count.
// The counting below mirrors entriesFor() in sitemap-[lang].xml.ts section
// by section; keep the two in step when either changes.
import { CORE, TAIL } from "../data/assets";
import { COUNTRIES, langsFor } from "../data/countries";
import { CURRENT_HOST, HOST_BASE, IS_WORLD, LANG_CODES, hostOf } from "../data/languages";
import { pageExists, isStagedNoindex } from "../lib/paths";
import { COMPARISONS } from "../data/comparisons";
import { CITY_COUNTRIES, cityList, cityLangs } from "../data/cities";
import { SITEMAP_CHUNKS } from "../lib/sitemap-chunks";

export function GET() {
  // Same slug list as sitemap-[lang].xml.ts.
  const slugs = ["", "gold", "rates", "calculators", "compare", "costs", "coins", ...CORE.filter((a) => a.slug !== "gold").map((a) => a.slug)];
  const languages: Record<string, { host: string; country: number; cities: number; global: number; editorial: number; total: number; published: boolean; cityOnly: boolean }> = {};
  let totalUrls = 0;
  for (const lang of LANG_CODES) {
    // Host rule identical to the sitemap: a language owned by the other
    // host contributes only its world city pages here (English on world).
    const ownHost = hostOf(lang) === CURRENT_HOST;
    let country = 0;
    if (ownHost) for (const c of COUNTRIES) {
      if (!langsFor(c).includes(lang)) continue;
      // ka staged-noindex mirror: the sitemap drops ka country pages
      // outside Georgia, so the count drops them too (cities/global/
      // editorial ka counts are unchanged).
      if (isStagedNoindex(lang, c.code)) continue;
      country += slugs.filter((x) => pageExists(lang, c, x, slugs)).length;
    }
    let cities = 0;
    if (IS_WORLD) for (const cc of CITY_COUNTRIES) {
      if (!cityLangs(cc).includes(lang)) continue;
      cities += 1 + cityList(cc).length;
    }
    // Global data pages (5) + TAIL asset pages; editorial = developers,
    // my-gold, history, the 7 legal pages, plus the en/ar-only extras:
    // compare index + COMPARISONS pages, data-deletion, widget, status,
    // karat-converter, gold-savings, partners = COMPARISONS + 7.
    // (Was +6: apex totalUrls read 19,861 vs 19,863 actual <loc>s —
    // one short each for en and ar; world unaffected, en/ar not owned.)
    const global = ownHost ? 5 + TAIL.length : 0;
    const editorial = ownHost
      ? 3 + 7
        + (lang === "en" || lang === "ar" ? COMPARISONS.length + 7 : 0)
      : 0;
    const total = country + cities + global + editorial;
    // cityOnly: the language's canonical host is the other host and the
    // only pages this host publishes for it are world city pages
    // (English on world: host "main", 46 city URLs, no country/global/
    // editorial pages). Naming it per entry stops the bare count below
    // reading as "49 languages published here" on world.
    const cityOnly = !ownHost && cities > 0 && total === cities;
    languages[lang] = { host: hostOf(lang), country, cities, global, editorial, total, published: total > 0, cityOnly };
    totalUrls += total;
  }
  const entries = Object.entries(languages);
  const cityOnlyLanguages = entries.filter(([, v]) => v.cityOnly).map(([k]) => k);
  // Brand root (audit 2026-12-24): sitemap-[lang].xml.ts unshifts the
  // apex brand root "/" into the main build's sitemap (visibility fix
  // 2026-12-23), but this mirror counted only per-language entries, so
  // totalUrls read one short of the sitemap it claims to mirror
  // (19,809 reported vs 19,810 listed). The root is language-neutral,
  // so it is counted once at top level — never inside a language total:
  // sum(languages.*.total) + brandRootUrls === totalUrls on both hosts
  // (world omits the root; its root canonicalises to the apex).
  const brandRootUrls = IS_WORLD ? 0 : 1;
  totalUrls += brandRootUrls;
  const body = {
    host: HOST_BASE[CURRENT_HOST],
    build: IS_WORLD ? "world" : "main",
    sitemapIndex: `${HOST_BASE[CURRENT_HOST]}/sitemap.xml`,
    sitemapChunks: SITEMAP_CHUNKS,
    // Semantics (audit 2026-12-22): languageCount alone read as the
    // number of languages this host publishes — 49 on world, whose
    // canonical set is 48 plus English city pages only. It stays as a
    // compatibility alias of publishedLanguageCount (entries with at
    // least one URL on this host, city-only included); the split below
    // is the honest reading. No in-repo consumer parses the field
    // (checked: only ai.txt/llms.txt announce the file), so the alias
    // keeps external monitors working while the split disambiguates.
    languageCount: entries.filter(([, v]) => v.published).length,
    publishedLanguageCount: entries.filter(([, v]) => v.published).length,
    hostLanguageCount: entries.filter(([, v]) => v.host === CURRENT_HOST).length,
    cityOnlyLanguageCount: cityOnlyLanguages.length,
    cityOnlyLanguages,
    brandRootUrls,
    totalUrls,
    languages,
  };
  return new Response(JSON.stringify(body, null, 1) + "\n", { headers: { "Content-Type": "application/json; charset=utf-8" } });
}
