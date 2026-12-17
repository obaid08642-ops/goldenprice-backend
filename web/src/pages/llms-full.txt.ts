import "../i18n/load";
import { ASSETS } from "../data/assets";
import { COUNTRIES, langsFor } from "../data/countries";
import { composePhrases } from "../data/kw2";
import { url, SITE_NAME, pageExists } from "../lib/paths";
import { ALL_LANGS, absLangUrl } from "../data/languages";
export function GET({ site }: { site?: URL }) {
  const base = (site?.toString() ?? "").replace(/\/$/, "");
  // Counts derived from the catalogue/registry, never hardcoded (same rule
  // llms.txt already follows): the old literals went stale silently when an
  // asset/language was added, and this file is what AI crawlers quote.
  const CUR = 166; // currencies vs USD (no exported constant exists yet)
  const total = ASSETS.length + CUR;
  const crypto = ASSETS.filter((a) => a.kind === "crypto").length;
  const mainLangs = ALL_LANGS.filter((l) => l.host === "main").length;
  const worldLangs = ALL_LANGS.length - mainLangs;
  const lines = [
    `# ${SITE_NAME} — full index`,
    "",
    `> ${SITE_NAME} tracks ${total} live price records — ${ASSETS.length} assets (gold, silver, platinum, palladium, ${crypto} cryptocurrencies, energy, industrial metals, agriculture, stocks and indices) plus ${CUR} currencies against the US dollar — across ${COUNTRIES.length} countries and ${ALL_LANGS.length} languages (${mainLangs} on radarprice.org and ${worldLangs} more at https://world.radarprice.org), with verified local fuel and gold prices, price charts, a currency converter, gold/zakat calculators and a free API.`,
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
    // Only link pages that are actually generated for this country:
    // lite countries have no compare page and costs exists only where
    // hasCosts() — the old unconditional links sent AI crawlers to 404s.
    const links: [string, string][] = [["gold", "gold"], ["silver", "silver"], ["all prices", ""], ["currencies", "rates"], ["calculators", "calculators"], ["compare", "compare"], ["costs", "costs"]];
    // Canonical host per language: on the world build a main-host
    // language linked under the world base only survives via handover
    // redirect; link the host that actually serves the page.
    const live = links.filter(([, slug]) => pageExists(l, c, slug, ["silver"])).map(([label, slug]) => `[${label}](${absLangUrl(l, url(l, c.code, slug))})`);
    lines.push(`- ${c.code} (${c.cur}): ${live.join(" · ")}`);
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
  lines.push("", `- Crypto board: live prices for the ${crypto} catalogue cryptocurrencies against USD, with a converter: ${absLangUrl("en", "/en/crypto/")}`, `- All currencies: live exchange rates against USD for every currency, with a converter: ${absLangUrl("en", "/en/currencies/")}`, "", `Sitemap: ${base}/sitemap.xml`, "");
  return new Response(lines.join("\n"), { headers: { "Content-Type": "text/plain; charset=utf-8" } });
}
