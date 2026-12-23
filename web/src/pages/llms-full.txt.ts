import "../i18n/load";
import { ASSETS, CORE } from "../data/assets";
import { COUNTRIES, allLangsFor, mainLangFor } from "../data/countries";
import { composePhrases } from "../data/kw2";
import { url, SITE_NAME, pageExistsIn, langHomeCountry } from "../lib/paths";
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
    `> ${SITE_NAME} tracks ${total} live price records — ${ASSETS.length} assets (gold, silver, platinum, palladium, ${crypto} cryptocurrencies, energy, industrial metals, agriculture, stocks and indices) plus ${CUR} currencies against the US dollar — across ${COUNTRIES.length} countries and ${ALL_LANGS.length} languages (${mainLangs} on radarprice.org and ${worldLangs} more at https://world.radarprice.org), with dated local fuel and gold price layers where documented (each local figure carries its own source date and may update less often than the global price), price charts, a currency converter, gold/zakat calculators and a free API.`,
    "",
    "## Methodology",
    "",
    "- Open pages check for the latest gold, silver and crypto prices every 30 seconds; Bitcoin and Ethereum pages check every 15 seconds. Other prices may be delayed at times; all prices are indicative.",
    "- No API plan offers tick-by-tick data or a guaranteed maximum data age; every API response includes its update time.",
    "- Local retail figures (making charges, bar premiums, dealer buyback) are collected per country and published with their source date; the displayed source is the Radar Price database.",
    "- Fuel, electricity and cost-of-living figures are published per country with the tariff date shown; the displayed source is the Radar Price database.",
    "- Currency conversion uses daily reference rates; per-gram prices are spot divided by 31.1034768 (troy ounce) times the local rate, before any local premium or tax shown separately.",
    "",
    "## Assets",
    "",
    // Link every asset to a citable page (core assets in their US country
    // context, long-tail assets on the global page) — a bare slug list
    // gave AI crawlers nothing to fetch or cite per asset.
    ...ASSETS.map((a) => `- ${a.slug}: ${absLangUrl("en", CORE.some((x) => x.slug === a.slug) ? `/en/us/${a.slug}/` : `/en/p/${a.slug}/`)}`),
    "",
    "## Pages per country (main language)",
    "",
  ];
  // Phase 1: world copy leads with its 48 languages (see llms.txt.ts).
  if (base.includes("world.")) {
    const lead = ["## Languages on this host (world.radarprice.org)", ""];
    for (const l of ALL_LANGS.filter((x) => x.host !== "main")) { const h = langHomeCountry(l.code); if (h) lead.push(`- ${l.native} (${l.code}): [gold](${absLangUrl(l.code, url(l.code, h.code, "gold"))}) · [silver](${absLangUrl(l.code, url(l.code, h.code, "silver"))}) · [all prices](${absLangUrl(l.code, url(l.code, h.code))}) · [currencies](${absLangUrl(l.code, url(l.code, h.code, "rates"))}) · [calculators](${absLangUrl(l.code, url(l.code, h.code, "calculators"))})`); }
    lead.push("");
    lines.splice(4, 0, ...lead);
  }
  for (const c of COUNTRIES) {
    const l = mainLangFor(c);
    // Only link pages that are actually generated for this country:
    // lite countries have no compare page and costs exists only where
    // hasCosts() — the old unconditional links sent AI crawlers to 404s.
    // Existence is judged on the COMBINED catalogue (allLangsFor), not
    // this build's langsFor: the links below are absolute canonical-host
    // URLs, so a page the other host generates exists for the crawler
    // even when this build never builds it. Build-local pageExists()
    // dropped silver/rates/calculators (and compare/costs where they
    // exist) for the 15 countries whose main language is a world-home
    // language (LT lt, KZ kk, HT ht, …) from the apex copy — the copy
    // AI crawlers land on first — while llms.txt linked them and the
    // world copy listed them, so the two hosts disagreed per country.
    const links: [string, string][] = [["gold", "gold"], ["silver", "silver"], ["all prices", ""], ["currencies", "rates"], ["calculators", "calculators"], ["compare", "compare"], ["costs", "costs"]];
    // Canonical host per language: on the world build a main-host
    // language linked under the world base only survives via handover
    // redirect; link the host that actually serves the page.
    const live = links.filter(([, slug]) => pageExistsIn(allLangsFor(c), l, c, slug, ["silver"])).map(([label, slug]) => `[${label}](${absLangUrl(l, url(l, c.code, slug))})`);
    lines.push(`- ${c.code} (${c.cur}): ${live.join(" · ")}`);
  }
  // Keyword Layer v2: common-questions digest — the top composed phrases per
  // combo (gold + silver), so AI crawlers see the phrasing searchers use.
  // Same single file; bytes grow, file count does not.
  lines.push("", "## Common questions", "");
  const gold = ASSETS.find((a) => a.slug === "gold")!;
  const silver = ASSETS.find((a) => a.slug === "silver")!;
  for (const c of COUNTRIES) {
    const l = mainLangFor(c);
    const phrases = [...composePhrases(l, c, gold, { limit: 3 }), ...composePhrases(l, c, silver, { limit: 2 })];
    if (phrases.length) lines.push(`- ${c.code} (${l}): ${phrases.join(" · ")}`);
  }
  lines.push("", `- Crypto board: live prices for the ${crypto} catalogue cryptocurrencies against USD, with a converter: ${absLangUrl("en", "/en/crypto/")}`, `- All currencies: live exchange rates against USD for every currency, with a converter: ${absLangUrl("en", "/en/currencies/")}`, "", `Sitemap: ${base}/sitemap.xml`, "");
  return new Response(lines.join("\n"), { headers: { "Content-Type": "text/plain; charset=utf-8" } });
}
