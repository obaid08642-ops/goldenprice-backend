import { ASSETS, CORE, TAIL } from "../data/assets";
import { COUNTRIES, langsFor, allLangsFor } from "../data/countries";
import { CURRENT_HOST, HOST_BASE, IS_WORLD, LANG_CODES, absLangUrl, hostOf, regionLocale } from "../data/languages";
import { getData } from "../lib/api";
import { url, pageExists, isStagedNoindex, isKaStagedCountry } from "../lib/paths";
import { COMPARISONS, CHECKED } from "../data/comparisons";
import { CITY_COUNTRIES, cityList, cityLangs, cityDate } from "../data/cities";
import { costsFor } from "../data/costs";
import { SITEMAP_CHUNKS, sitemapChunkIds, sitemapLastmodDay } from "../lib/sitemap-chunks";
// Chunked sitemap children (see lib/sitemap-chunks.ts): the route param
// keeps its historical name but now carries the chunk id ("1".."4"), so
// this file emits /sitemap-1.xml … /sitemap-4.xml instead of one file per
// language. Entry generation per language is unchanged; entries are
// concatenated in LANG_CODES order and sliced into equal chunks.
export function getStaticPaths() { return sitemapChunkIds().map((lang) => ({ params: { lang } })); }
export async function GET({ params }: { params: { lang: string } }) {
  const data = await getData();
  // Every CORE/tail page is generated unconditionally, so the sitemap
  // lists them all; a temporarily unavailable price does not remove a
  // page from the site or the sitemap.
  const slugs = ["", "gold", "rates", "calculators", "compare", "costs", "coins", ...CORE.filter((a) => a.slug !== "gold").map((a) => a.slug)];
  // §7.2 lastmod policy: a sitemap date is a CONTENT date, never the build
  // date. Price/data pages carry the date their underlying data last changed
  // (a single-asset page uses the asset's own data timestamp — the same
  // source as its Dataset dateModified; aggregate pages use the data
  // snapshot date). Editorial pages carry no lastmod rather than a
  // fabricated one (editorial pages use their printed revision date,
  // below). When no data date exists, lastmod is omitted — a
  // rebuild with unchanged data must not move any date.
  // No <changefreq> anywhere (audit 2026-12-17, lane 1 §4): "hourly" on
  // every country page and "weekly" on city pages claimed a cadence the
  // build does not keep; Google ignores the element and a false value can
  // only mislead engines that read it. lastmod above is the one honest
  // freshness signal. Per-language URL counts for monitoring live in
  // /sitemap-langs.json (sitemap-langs.json.ts), since the chunked children
  // no longer split by language.
  // 0143/160: ms is unvalidated backend JSON (data.updated / item t).
  // sitemapLastmodDay (lib/sitemap-chunks, shared with the index) emits
  // a day only for a finite numeric stamp inside a plausible window;
  // a poisoned future/pre-2020/true/string value is omitted (§7.2),
  // never emitted as a future or 1970 <lastmod>, and never throws.
  const dataDay = sitemapLastmodDay(data.updated);
  const assetSlugs = new Set(ASSETS.map((a) => a.slug));
  const assetDay = (slug: string) => {
    const a = ASSETS.find((x) => x.slug === slug);
    // No dataDay fallback (2026-12-23 honesty): an asset with no valid own
    // timestamp has no proven content date; stamping the snapshot day
    // claimed a change that may not have happened. Omit instead (§7.2).
    // Visibility fix 2026-12-23: item.t is the last POLL time, not a
    // price-change time — stamping it put 90.6% of apex / 86.5% of world
    // URLs at "changed today" every day, the exact signal engines learn
    // to ignore. A lastmod is now emitted only when the data itself
    // proves a move: a fresh (non-stale) item with a non-zero daily
    // change. Flat/stale/unpriced assets omit lastmod rather than claim
    // a change that may not have happened.
    const it = a ? data.items[a.sym] : undefined;
    if (!it || it.stale || typeof it.changePct !== "number" || !Number.isFinite(it.changePct) || it.changePct === 0) return "";
    return sitemapLastmodDay(it.t) || "";
  };
  // Costs pages carry dated source figures (fuel/electricity/water/Big Mac),
  // not live prices: their lastmod is the newest valid source date/period
  // on the page, never the snapshot day (live sitemap stamped all 607
  // costs URLs with the build/data day while figures were weeks old).
  const costsDay = (cc: string) => {
    const c = costsFor(cc); if (!c) return "";
    const days = [c.fuel?.date, c.electricity?.period, c.water?.period, c.lpg_cylinder?.period, c.gas?.period, c.bigmac?.date]
      .filter((d): d is string => typeof d === "string" && /^\d{4}-\d{2}(-\d{2})?$/.test(d))
      .map((d) => (d.length === 7 ? `${d}-01` : d)).sort();
    return days.length ? days[days.length - 1] : "";
  };
  const lm = (d: string) => (d ? `<lastmod>${d}</lastmod>` : "");
  // Aggregate/tool slugs (rates/calculators/compare/coins) carry NO
  // lastmod (visibility fix 2026-12-23): their copy is static tooling and
  // no per-page change date is proven; the country home keeps dataDay
  // because its price board genuinely rolls with the snapshot.
  const entriesFor = (lang: any): string[] => {
  const out: string[] = [];
  // Host rule (S5 audit fix): a sitemap file lists only URLs whose
  // canonical host is THIS build's host. English's canonical host is the
  // apex, yet the world build still generates sitemap-en.xml (the file
  // must exist — the world sitemap index lists it, and the world's
  // English city pages belong in it), so for a language owned by the
  // other host every absLangUrl-based section below is skipped and only
  // the city block — whose <loc>s are this host's by construction —
  // remains. Cross-host URLs still appear as xhtml:link hreflang
  // alternates inside entries, per the Phase 7 reciprocity rules; only
  // <loc> ownership changes. On the main build every language is
  // main-owned, so nothing changes there.
  const ownHost = hostOf(lang) === CURRENT_HOST;
  for (const c of ownHost ? COUNTRIES : []) {
    if (!langsFor(c).includes(lang)) continue;
    // ka staged-noindex: ka country pages outside Georgia leave the
    // sitemap (they stay live + noindex,follow; see lib/paths.ts).
    if (isStagedNoindex(lang, c.code)) continue;
    for (const s of slugs.filter((x) => pageExists(lang, c, x, slugs))) {
      const alts = allLangsFor(c).filter((l) => !isKaStagedCountry(l, c.code)).map((l) => `<xhtml:link rel="alternate" hreflang="${regionLocale(l, c.code)}" href="${absLangUrl(l, url(l, c.code, s))}"/>`).join("") + `<xhtml:link rel="alternate" hreflang="x-default" href="${absLangUrl("en", url("en", c.code, s))}"/>`;
      out.push(`<url><loc>${absLangUrl(lang, url(lang, c.code, s))}</loc>${lm(assetSlugs.has(s) ? assetDay(s) : s === "costs" ? costsDay(c.code) : s === "" ? dataDay : "")}${alts}</url>`);
    }
  }
  // City pages exist only in the world build (gated in src/data/cities.ts);
  // on the main build this block appends nothing and the sitemap is unchanged.
  if (IS_WORLD) {
    for (const cc of CITY_COUNTRIES) {
      const cls = cityLangs(cc);
      if (!cls.includes(lang)) continue;
      const cities = cityList(cc);
      const mod = cityDate(cities.map((x) => x.items)) || ""; // no snapshot fallback: undated city stock omits lastmod (§7.2)
      const altFor = (p: (l: (typeof cls)[number]) => string) => cls.filter((l) => !isKaStagedCountry(l, cc)).map((l) => `<xhtml:link rel="alternate" hreflang="${regionLocale(l, cc)}" href="${l === "en" ? HOST_BASE.world + p(l) : absLangUrl(l, p(l))}"/>`).join("") + `<xhtml:link rel="alternate" hreflang="x-default" href="${HOST_BASE.world}${p("en")}"/>`; // x-default = en version of THIS page (city entries pointed at the cities index, contradicting the HTML cluster)
      out.push(`<url><loc>${HOST_BASE.world}${url(lang, cc, "cities")}</loc>${lm(mod)}${altFor((l) => url(l, cc, "cities"))}</url>`);
      for (const city of cities) out.push(`<url><loc>${HOST_BASE.world}${url(lang, cc, `cities/${city.slug}`)}</loc>${lm(mod)}${altFor((l) => url(l, cc, `cities/${city.slug}`))}</url>`);
    }
  }
  // global pages (stocks, extra crypto, currency pairs, more commodities) + legal pages exist once per language
  const cmpExtra = lang === "en" || lang === "ar" ? [`/${lang}/compare/`, ...COMPARISONS.map((c) => `/${lang}/compare/radar-price-vs-${c.slug}/`)] : [];
  const delExtra = lang === "en" || lang === "ar" ? [`/${lang}/data-deletion/`] : [];
  const svcExtra = lang === "en" || lang === "ar" ? [`/${lang}/widget/`, `/${lang}/status/`, `/${lang}/karat-converter/`, `/${lang}/gold-savings/`] : [];
  const ptnExtra = lang === "en" || lang === "ar" ? [`/${lang}/partners/`] : [];
  // Data-driven global pages follow the data pages' lastmod rule; TAIL asset
  // pages use their own asset date, like the country asset pages above.
  if (ownHost) for (const e of [`/${lang}/p/`, `/${lang}/forecast/gold/`, `/${lang}/currencies/`, `/${lang}/crypto/`, `/${lang}/news/`])
    out.push(`<url><loc>${absLangUrl(lang, e)}</loc>${lm(dataDay)}</url>`);
  if (ownHost) for (const a of TAIL)
    out.push(`<url><loc>${absLangUrl(lang, `/${lang}/p/${a.slug}/`)}</loc>${lm(assetDay(a.slug))}</url>`);
  // Editorial pages carry the date their copy was last revised — the
  // same 2026-12-17 date the legal/about/methodology pages print as
  // "Last updated" (audit copy rewrite) — never the build date. Bump
  // EDITORIAL_DATE when editorial copy is substantively revised; a
  // rebuild alone must not move it (§7.2). The status hub is data-driven
  // (its dateModified is the data snapshot), so it takes dataDay.
  const EDITORIAL_DATE = "2026-12-31"; // Phase 6 legal/privacy rewrite
  const extra = [`/${lang}/developers/`, `/${lang}/my-gold/`, ...(lang === "en" || lang === "ar" ? [`/${lang}/history/`] : []), ...["about", "terms", "privacy", "disclaimer", "cookies", "contact", "methodology"].map((p) => `/${lang}/${p}/`), ...cmpExtra, ...delExtra, ...svcExtra, ...ptnExtra];
  if (ownHost) for (const e of extra) out.push(`<url><loc>${absLangUrl(lang, e)}</loc>${lm(e.endsWith("/status/") ? dataDay : /^\/(en|ar)\/compare\//.test(e) ? CHECKED : /\/(about|terms|privacy|disclaimer|cookies|contact|methodology)\/$/.test(e) ? EDITORIAL_DATE : "")}</url>`); // developers/my-gold/widget/partners/data-deletion copy is not the 2026-12-17 editorial revision; omit rather than misdate. Compare pages carry their own verified CHECKED date (the dateModified printed on them), so they are dated by it, never by the build
  return out;
  };
  const all = LANG_CODES.flatMap((l) => entriesFor(l));
  // Brand root (visibility fix 2026-12-23): the apex root is now a
  // self-canonical brand page, so it belongs in the apex sitemap (it was
  // absent entirely while it canonicalised to /en/us/). No lastmod: no
  // proven content-change date is claimed for it. The world build omits
  // it — its root canonicalises to the apex root, and a sitemap lists
  // only its own host's canonical URLs.
  if (!IS_WORLD) all.unshift(`<url><loc>${absLangUrl("en", "/")}</loc></url>`);
  const per = Math.ceil(all.length / SITEMAP_CHUNKS);
  const i = Number(params.lang) - 1;
  const slice = all.slice(i * per, (i + 1) * per);
  return new Response(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">${slice.join("")}</urlset>`, { headers: { "Content-Type": "application/xml" } });
}
