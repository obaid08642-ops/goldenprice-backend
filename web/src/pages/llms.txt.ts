import { ASSETS } from "../data/assets";
import { COUNTRIES, langsFor } from "../data/countries";
import { ALL_LANGS } from "../data/languages";
import { url, SITE_NAME } from "../lib/paths";
import { RETAIL_COUNTRY_COUNT } from "../data/retail";
export function GET({ site }: { site?: URL }) {
  const base = (site?.toString() ?? "").replace(/\/$/, "");
  const lines = [`# ${SITE_NAME}`, "", `> Live prices for gold, silver, platinum, copper, oil, gas, agricultural commodities, stock indices, crypto and currencies in the local currency of ${COUNTRIES.length} countries and ${ALL_LANGS.length} languages, with price charts, bar and coin prices, local vs. global estimates, a currency converter and gold/zakat calculators. Updated every few minutes.`, "", "## Main pages per country (language shown is the country's main language)", ""];
  for (const c of COUNTRIES) { const l = langsFor(c)[0]; lines.push(`- ${c.code} (${c.cur}): [gold](${base}${url(l, c.code, "gold")}) · [all prices](${base}${url(l, c.code)}) · [currencies](${base}${url(l, c.code, "rates")}) · [calculators](${base}${url(l, c.code, "calculators")})`); }
  lines.push("", "## Notes", "", "- Prices are indicative and may be delayed. Local retail figures, where shown, are estimates with their sources and date.", `- ${ASSETS.length} assets: metals, energy, agriculture, crypto, stock indices.`, `- Sitemap: ${base}/sitemap.xml`, `- Crypto board: live prices for the 39 catalogue cryptocurrencies against USD, with a converter: ${base}/en/crypto/`, `- All currencies: live exchange rates against USD for every currency, with a converter: ${base}/en/currencies/`, `- Free embeddable live-price widget for any website: ${base}/en/widget/`, `- Public service status (data-feed freshness): ${base}/en/status/`, `- Developer API with a free tier (live prices for all assets and ${RETAIL_COUNTRY_COUNT} countries of local data): ${base}/en/developers/`, `- MCP server for AI tools (Model Context Protocol, read-only tools for prices, history, conversion, comparison and data-source/freshness metadata; same API key as the REST API): ${base}/mcp`);
  return new Response(lines.join("\n"), { headers: { "Content-Type": "text/plain; charset=utf-8" } });
}
