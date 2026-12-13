import "../i18n/load";
import { ASSETS } from "../data/assets";
import { COUNTRIES, langsFor } from "../data/countries";
import { composePhrases } from "../data/kw2";
import { url, SITE_NAME } from "../lib/paths";
export function GET({ site }: { site?: URL }) {
  const base = (site?.toString() ?? "").replace(/\/$/, "");
  const lines = [
    `# ${SITE_NAME} — full index`,
    "",
    `> ${SITE_NAME} tracks 323 live price records — ${ASSETS.length} assets (gold, silver, platinum, palladium, 39 cryptocurrencies, energy, industrial metals, agriculture, stocks and indices) plus 166 currencies against the US dollar — across ${COUNTRIES.length} countries and 97 languages (49 on radarprice.org and 48 more at https://world.radarprice.org), with verified local fuel and gold prices, price charts, a currency converter, gold/zakat calculators and a free API.`,
    "",
    "## Methodology",
    "",
    "- Open pages check for the latest gold, silver and crypto prices every 30 seconds; Bitcoin and Ethereum pages check every 15 seconds. Other prices may be delayed at times; all prices are indicative.",
    "- No API plan offers tick-by-tick data or a guaranteed maximum data age; every API response includes its update time.",
    "- Local retail figures (making charges, bar premiums, dealer buyback) are collected per country from the official or dealer sources named on each country page, with the date they were verified.",
    "- Fuel, electricity and cost-of-living figures come from the national regulator, utility or statistics office named on the costs page of each country, with the tariff date shown.",
    "- Currency conversion uses daily reference rates; per-gram prices are spot divided by 31.1034768 (troy ounce) times the local rate, before any local premium or tax shown separately.",
    "",
    "## Assets",
    "",
    ...ASSETS.map((a) => `- ${a.slug}`),
    "",
    "## Pages per country (main language)",
    "",
  ];
  for (const c of COUNTRIES) {
    const l = langsFor(c)[0];
    lines.push(`- ${c.code} (${c.cur}): [gold](${base}${url(l, c.code, "gold")}) · [silver](${base}${url(l, c.code, "silver")}) · [all prices](${base}${url(l, c.code)}) · [currencies](${base}${url(l, c.code, "rates")}) · [calculators](${base}${url(l, c.code, "calculators")}) · [compare](${base}${url(l, c.code, "compare")}) · [costs](${base}${url(l, c.code, "costs")})`);
  }
  // Keyword Layer v2: common-questions digest — the top composed phrases per
  // combo (gold + silver), so AI crawlers see the phrasing searchers use.
  // Same single file; bytes grow, file count does not.
  lines.push("", "## Common questions", "");
  const gold = ASSETS.find((a) => a.slug === "gold")!;
  const silver = ASSETS.find((a) => a.slug === "silver")!;
  for (const c of COUNTRIES) {
    const l = langsFor(c)[0];
    const phrases = [...composePhrases(l, c, gold, { limit: 3 }), ...composePhrases(l, c, silver, { limit: 2 })];
    if (phrases.length) lines.push(`- ${c.code} (${l}): ${phrases.join(" · ")}`);
  }
  lines.push("", `- Crypto board: live prices for the 39 catalogue cryptocurrencies against USD, with a converter: ${base}/en/crypto/`, `- All currencies: live exchange rates against USD for every currency, with a converter: ${base}/en/currencies/`, "", `Sitemap: ${base}/sitemap.xml`, "");
  return new Response(lines.join("\n"), { headers: { "Content-Type": "text/plain; charset=utf-8" } });
}
