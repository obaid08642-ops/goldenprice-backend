import { ASSETS } from "../data/assets";
import { COUNTRIES, langsFor } from "../data/countries";
import { url, SITE_NAME } from "../lib/paths";
export function GET({ site }: { site?: URL }) {
  const base = (site?.toString() ?? "").replace(/\/$/, "");
  const lines = [
    `# ${SITE_NAME} — full index`,
    "",
    `> Live prices for gold, silver, platinum, copper, oil, gas, agricultural commodities, stock indices, crypto and currencies in the local currency of ${COUNTRIES.length} countries, with price charts, bar and coin prices, local vs. global estimates, a currency converter and gold/zakat calculators.`,
    "",
    "## Methodology",
    "",
    "- Global spot prices are aggregated from public market feeds and refreshed every few minutes; they are indicative and may be delayed.",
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
    lines.push(`- ${c.code} (${c.cur}): [gold](${base}${url(l, c.code)}) · [silver](${base}${url(l, c.code, "silver")}) · [markets](${base}${url(l, c.code, "markets")}) · [currencies](${base}${url(l, c.code, "rates")}) · [calculators](${base}${url(l, c.code, "calculators")}) · [compare](${base}${url(l, c.code, "compare")}) · [costs](${base}${url(l, c.code, "costs")})`);
  }
  lines.push("", `Sitemap: ${base}/sitemap.xml`, "");
  return new Response(lines.join("\n"), { headers: { "Content-Type": "text/plain; charset=utf-8" } });
}
