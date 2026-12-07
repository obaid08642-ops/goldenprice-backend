// Sitemap index: one file per language (keeps each file small). Each URL lists its sister languages (hreflang).
import { LANG_CODES } from "../data/languages";
import { getData } from "../lib/api";
export async function GET({ site }: { site?: URL }) {
  const base = (site?.toString() ?? "").replace(/\/$/, "");
  // §7.2: the index lastmod is the child sitemaps' content date — the data
  // snapshot date — never the build date. Omitted when no data date exists,
  // so an unchanged-data rebuild moves no date here either.
  const data = await getData();
  const day = data.updated ? new Date(data.updated).toISOString().slice(0, 10) : "";
  const lm = day ? `<lastmod>${day}</lastmod>` : "";
  return new Response(`<?xml version="1.0" encoding="UTF-8"?><sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${LANG_CODES.map((l) => `<sitemap><loc>${base}/sitemap-${l}.xml</loc>${lm}</sitemap>`).join("")}</sitemapindex>`, { headers: { "Content-Type": "application/xml" } });
}
