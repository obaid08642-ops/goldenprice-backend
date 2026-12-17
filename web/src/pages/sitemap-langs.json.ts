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
import { pageExists } from "../lib/paths";
import { COMPARISONS } from "../data/comparisons";
import { CITY_COUNTRIES, cityList, cityLangs } from "../data/cities";
import { SITEMAP_CHUNKS } from "../lib/sitemap-chunks";

export function GET() {
  // Same slug list as sitemap-[lang].xml.ts.
  const slugs = ["", "gold", "rates", "calculators", "compare", "costs", "coins", ...CORE.filter((a) => a.slug !== "gold").map((a) => a.slug)];
  const languages: Record<string, { host: string; country: number; cities: number; global: number; editorial: number; total: number }> = {};
  let totalUrls = 0;
  for (const lang of LANG_CODES) {
    // Host rule identical to the sitemap: a language owned by the other
    // host contributes only its world city pages here (English on world).
    const ownHost = hostOf(lang) === CURRENT_HOST;
    let country = 0;
    if (ownHost) for (const c of COUNTRIES) {
      if (!langsFor(c).includes(lang)) continue;
      country += slugs.filter((x) => pageExists(lang, c, x, slugs)).length;
    }
    let cities = 0;
    if (IS_WORLD) for (const cc of CITY_COUNTRIES) {
      if (!cityLangs(cc).includes(lang)) continue;
      cities += 1 + cityList(cc).length;
    }
    // Global data pages (5) + TAIL asset pages; editorial = developers,
    // my-gold, the 7 legal pages, plus the en/ar-only extras.
    const global = ownHost ? 5 + TAIL.length : 0;
    const editorial = ownHost
      ? 2 + 7
        + (lang === "en" || lang === "ar" ? 1 + COMPARISONS.length + 1 + 2 + 1 : 0)
      : 0;
    const total = country + cities + global + editorial;
    languages[lang] = { host: hostOf(lang), country, cities, global, editorial, total };
    totalUrls += total;
  }
  const body = {
    host: HOST_BASE[CURRENT_HOST],
    build: IS_WORLD ? "world" : "main",
    sitemapIndex: `${HOST_BASE[CURRENT_HOST]}/sitemap.xml`,
    sitemapChunks: SITEMAP_CHUNKS,
    languageCount: LANG_CODES.length,
    totalUrls,
    languages,
  };
  return new Response(JSON.stringify(body, null, 1) + "\n", { headers: { "Content-Type": "application/json; charset=utf-8" } });
}
