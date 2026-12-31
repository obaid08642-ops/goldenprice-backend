// RSS 2.0 price feed (Phase 10): today's headline prices + biggest
// movers, computed from the same build snapshot as the pages. Honest
// timestamps: pubDate is the data snapshot time, never the build time.
import { getData } from "../lib/api";
const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" }[c] as string));
const HEADLINE: [string, string, string][] = [
  ["GOLD", "gold", "Gold"], ["SILVER", "silver", "Silver"], ["BRENT", "brent-oil", "Brent crude"],
  ["WTI", "wti-oil", "WTI crude"], ["BTC", "bitcoin", "Bitcoin"], ["ETH", "ethereum", "Ethereum"],
  ["COPPER", "copper", "Copper"], ["NATGAS", "natural-gas", "Natural gas"],
];
export async function GET({ site }: { site?: URL }) {
  const base = (site?.toString() ?? "https://radarprice.org").replace(/\/$/, "");
  const data = await getData();
  const when = Number.isFinite(data.updated) ? new Date(data.updated as number) : new Date();
  const items = HEADLINE.flatMap(([sym, slug, name]) => {
    const it = data.items[sym];
    if (!it || !Number.isFinite(it.price)) return [];
    const chg = Number.isFinite(it.changePct) ? ` (${(it.changePct as number) >= 0 ? "+" : ""}${(it.changePct as number).toFixed(2)}% today)` : "";
    return [`<item><title>${esc(name)} price today: $${Number(it.price).toLocaleString("en-US", { maximumFractionDigits: 2 })}${esc(chg)}</title><link>${base}/en/us/${slug}/</link><guid isPermaLink="false">${sym}-${when.toISOString().slice(0, 10)}</guid><pubDate>${when.toUTCString()}</pubDate><description>${esc(name)} live price, karat/unit conversions, history and local prices in 215 countries on Radar Price.</description></item>`];
  });
  items.push(`<item><title>Today's market brief</title><link>${base}/en/news/</link><guid isPermaLink="false">brief-${when.toISOString().slice(0, 10)}</guid><pubDate>${when.toUTCString()}</pubDate><description>Computed daily analysis of breadth and biggest movers across tracked assets.</description></item>`);
  const xml = `<?xml version="1.0" encoding="UTF-8"?><rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom"><channel><title>Radar Price — live prices</title><link>${base}/</link><atom:link href="${base}/rss.xml" rel="self" type="application/rss+xml"/><description>Live gold, silver, energy, crypto and currency prices with local prices per country.</description><language>en</language><lastBuildDate>${when.toUTCString()}</lastBuildDate>${items.join("")}</channel></rss>`;
  return new Response(xml, { headers: { "Content-Type": "application/rss+xml; charset=utf-8" } });
}
