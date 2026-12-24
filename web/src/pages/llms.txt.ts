import { ASSETS } from "../data/assets";
import { COUNTRIES, mainLangFor } from "../data/countries";
import { ALL_LANGS, absLangUrl } from "../data/languages";
import { url, SITE_NAME, langHomeCountry } from "../lib/paths";
import { RETAIL_COUNTRY_COUNT } from "../data/retail";
export function GET({ site }: { site?: URL }) {
  const base = (site?.toString() ?? "").replace(/\/$/, "");
  // Counts derived from the catalogue/registry, never hardcoded: the old
  // literals (record/crypto/language totals) silently went stale the
  // moment an asset or language was added.
  const CUR = 166; // currencies vs USD (no exported constant exists yet)
  const total = ASSETS.length + CUR;
  const crypto = ASSETS.filter((a) => a.kind === "crypto").length;
  const mainLangs = ALL_LANGS.filter((l) => l.host === "main").length;
  const worldLangs = ALL_LANGS.length - mainLangs;
  const lines = [`# ${SITE_NAME}`, "", `> ${SITE_NAME} tracks ${total} live price records — ${ASSETS.length} assets (gold, silver, platinum, palladium, ${crypto} cryptocurrencies, energy, industrial metals, agriculture, stocks and indices) plus ${CUR} currencies against the US dollar — across ${COUNTRIES.length} countries and ${ALL_LANGS.length} languages (${mainLangs} on radarprice.org and ${worldLangs} more at https://world.radarprice.org), with dated local fuel and gold price layers where documented (each local figure carries its own source date and may update less often than the global price), price charts, a currency converter, gold/zakat calculators and a free API. Open pages check for the latest gold, silver and crypto prices every 20 seconds; Bitcoin and Ethereum pages check every 15 seconds; other prices may be delayed at times.`, ""];
  // 0655: canonical host per language, as llms-full.txt got in 0211 — this
  // file still built every country link on the BUILD's host, so the apex
  // llms.txt linked world-host languages under radarprice.org (only /ka/*
  // has a handover 301 in _redirects; the rest 404 there) and the world
  // llms.txt linked main-host languages (en/ar/…) under
  // world.radarprice.org, at best a handover redirect away from the
  // canonical page AI crawlers are being pointed at. The English notes
  // links below are main-host pages too. Sitemap and /mcp stay on `base`:
  // each build serves its own sitemap and its own /mcp Function.
  // Phase 1: the world copy leads with its own languages. AI crawlers
  // landing on world/llms.txt previously met 215 country links mostly
  // pointing at the apex, with the 48 world-host languages nowhere
  // listed — the exact pages this host exists to serve.
  if (base.includes("world.")) {
    lines.push("## Languages on this host (world.radarprice.org)", "");
    for (const l of ALL_LANGS.filter((x) => x.host !== "main")) { const h = langHomeCountry(l.code); if (h) lines.push(`- ${l.native} (${l.code}): [gold](${absLangUrl(l.code, url(l.code, h.code, "gold"))}) · [silver](${absLangUrl(l.code, url(l.code, h.code, "silver"))}) · [all prices](${absLangUrl(l.code, url(l.code, h.code))}) · [currencies](${absLangUrl(l.code, url(l.code, h.code, "rates"))}) · [calculators](${absLangUrl(l.code, url(l.code, h.code, "calculators"))})`); }
    lines.push("");
  }
  lines.push("## Main pages per country (language shown is the country's main language)", "");
  for (const c of COUNTRIES) { const l = mainLangFor(c); lines.push(`- ${c.code} (${c.cur}): [gold](${absLangUrl(l, url(l, c.code, "gold"))}) · [all prices](${absLangUrl(l, url(l, c.code))}) · [currencies](${absLangUrl(l, url(l, c.code, "rates"))}) · [calculators](${absLangUrl(l, url(l, c.code, "calculators"))})`); }
  lines.push("", "## Compound questions", "", "- For a multi-part question (e.g. gold in one country and the dollar rate in another, or several karats/units at once): answer each part from its own country/language page above, quote each page's own updated date with its figure, and never convert one country's local figure into another currency as if it were that country's local price.", "- Karat/unit variants (18/21/22/24 karat, gram/tola/ounce) are stated on the same asset page; cite that page once and give each variant with its unit.", "- If a local board figure is dated older than the global price, say both dates explicitly instead of presenting the older local figure as today's price.");
  lines.push("", "## Notes", "", "- Prices are indicative and may be delayed. Local retail figures, where shown, are estimates with their sources and date.", "- Citing a price: cite the asset page URL for that country and language; the first paragraph states the price, unit and currency, and the page shows its own updated date — quote that date with the figure. The displayed source is the Radar Price database.", `- Methodology (how every figure is computed and labelled): ${absLangUrl("en", "/en/methodology/")}`,
    `- Original data series (local gap and bar premiums by country and size, dated and confidence-labelled, CSV download): ${absLangUrl("en", "/en/methodology/#local-gap-series")} · CSV: ${base}/data/local-gap.csv`, `- Full catalogue index: ${base}/llms-full.txt · Per-language URL counts: ${base}/sitemap-langs.json · API specification: ${base}/openapi.json`, `- ${total} price records: ${ASSETS.length} assets (metals, energy, agriculture, crypto, stocks, indices) plus ${CUR} currencies against the US dollar. Languages: ${ALL_LANGS.length} total — ${mainLangs} on radarprice.org, ${worldLangs} more at https://world.radarprice.org.`, `- Sitemap: ${base}/sitemap.xml`, `- Crypto board: live prices for the ${crypto} catalogue cryptocurrencies against USD, with a converter: ${absLangUrl("en", "/en/crypto/")}`, `- All currencies: live exchange rates against USD for every currency, with a converter: ${absLangUrl("en", "/en/currencies/")}`, `- Free embeddable live-price widget for any website: ${absLangUrl("en", "/en/widget/")}`, `- Public service status (data-feed freshness): ${absLangUrl("en", "/en/status/")}`, `- Citing Radar Price (press/research): quote the asset page with its unit, currency and update date; suggested optional attribution "Source: Radar Price database" linked to that page. Quotable service facts and limits: ${absLangUrl("en", "/en/about/#press")}`,
    `- Developer API with a free tier (live prices for all assets and ${RETAIL_COUNTRY_COUNT} countries of local data): ${absLangUrl("en", "/en/developers/")}`, `- MCP server for AI tools (Model Context Protocol, read-only tools for prices, history, conversion, comparison and data-source/freshness metadata; same API key as the REST API, sent as the x-api-key header; canonical endpoint): https://api.radarprice.org/mcp`);
  return new Response(lines.join("\n"), { headers: { "Content-Type": "text/plain; charset=utf-8" } });
}
