import { ASSETS, CORE, TAIL } from "../data/assets";
import { COUNTRIES, langsFor, allLangsFor } from "../data/countries";
import { HOST_BASE, IS_WORLD, LANG_CODES, absLangUrl } from "../data/languages";
import { getData } from "../lib/api";
import { url, pageExists } from "../lib/paths";
import { COMPARISONS } from "../data/comparisons";
import { CITY_COUNTRIES, cityList, cityLangs, cityDate } from "../data/cities";
export function getStaticPaths() { return LANG_CODES.map((lang) => ({ params: { lang } })); }
export async function GET({ site, params }: { site?: URL; params: { lang: string } }) {
  const base = (site?.toString() ?? "").replace(/\/$/, "");
  const lang = params.lang as any;
  const data = await getData();
  const has = (a: { sym: string }) => data.items[a.sym]?.price != null;
  const slugs = ["", "gold", "rates", "calculators", "compare", "costs", "coins", ...CORE.filter((a) => a.slug !== "gold" && has(a)).map((a) => a.slug)];
  const lastmod = new Date().toISOString().slice(0, 10);
  const out: string[] = [];
  for (const c of COUNTRIES) {
    if (!langsFor(c).includes(lang)) continue;
    for (const s of slugs.filter((x) => pageExists(lang, c, x, slugs))) {
      const alts = allLangsFor(c).map((l) => `<xhtml:link rel="alternate" hreflang="${l}-${c.code}" href="${absLangUrl(l, url(l, c.code, s))}"/>`).join("") + `<xhtml:link rel="alternate" hreflang="x-default" href="${absLangUrl("en", url("en", c.code, s))}"/>`;
      out.push(`<url><loc>${absLangUrl(lang, url(lang, c.code, s))}</loc><lastmod>${lastmod}</lastmod><changefreq>hourly</changefreq>${alts}</url>`);
    }
  }
  // City pages exist only in the world build (gated in src/data/cities.ts);
  // on the main build this block appends nothing and the sitemap is unchanged.
  if (IS_WORLD) {
    for (const cc of CITY_COUNTRIES) {
      const cls = cityLangs(cc);
      if (!cls.includes(lang)) continue;
      const cities = cityList(cc);
      const mod = cityDate(cities.map((x) => x.items)) || lastmod;
      const altFor = (p: (l: (typeof cls)[number]) => string) => cls.map((l) => `<xhtml:link rel="alternate" hreflang="${l}-${cc}" href="${l === "en" ? HOST_BASE.world + p(l) : absLangUrl(l, p(l))}"/>`).join("") + `<xhtml:link rel="alternate" hreflang="x-default" href="${HOST_BASE.world}${url("en", cc, "cities")}"/>`;
      out.push(`<url><loc>${HOST_BASE.world}${url(lang, cc, "cities")}</loc><lastmod>${mod}</lastmod><changefreq>weekly</changefreq>${altFor((l) => url(l, cc, "cities"))}</url>`);
      for (const city of cities) out.push(`<url><loc>${HOST_BASE.world}${url(lang, cc, `cities/${city.slug}`)}</loc><lastmod>${mod}</lastmod><changefreq>weekly</changefreq>${altFor((l) => url(l, cc, `cities/${city.slug}`))}</url>`);
    }
  }
  // global pages (stocks, extra crypto, currency pairs, more commodities) + legal pages exist once per language
  const cmpExtra = lang === "en" || lang === "ar" ? [`/${lang}/compare/`, ...COMPARISONS.map((c) => `/${lang}/compare/radar-price-vs-${c.slug}/`)] : [];
  const delExtra = lang === "en" || lang === "ar" ? [`/${lang}/data-deletion/`] : [];
  const svcExtra = lang === "en" || lang === "ar" ? [`/${lang}/widget/`, `/${lang}/status/`] : [];
  const ptnExtra = lang === "en" || lang === "ar" ? [`/${lang}/partners/`] : [];
  const extra = [`/${lang}/p/`, `/${lang}/forecast/gold/`, `/${lang}/developers/`, `/${lang}/currencies/`, `/${lang}/my-gold/`, `/${lang}/news/`, ...TAIL.filter(has).map((a) => `/${lang}/p/${a.slug}/`), ...["about", "terms", "privacy", "disclaimer", "cookies", "contact"].map((p) => `/${lang}/${p}/`), ...cmpExtra, ...delExtra, ...svcExtra, ...ptnExtra];
  for (const e of extra) out.push(`<url><loc>${absLangUrl(lang, e)}</loc><lastmod>${lastmod}</lastmod></url>`);
  return new Response(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">${out.join("")}</urlset>`, { headers: { "Content-Type": "application/xml" } });
}
