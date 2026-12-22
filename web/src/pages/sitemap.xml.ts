// Sitemap index: a fixed number of chunked child files (see
// lib/sitemap-chunks.ts for why per-language children were retired).
// Each URL lists its sister languages (hreflang).
import { sitemapChunkIds, sitemapLastmodDay } from "../lib/sitemap-chunks";
import { getData } from "../lib/api";
export async function GET({ site }: { site?: URL }) {
  const base = (site?.toString() ?? "").replace(/\/$/, "");
  // §7.2: the index lastmod is the child sitemaps' content date — the data
  // snapshot date — never the build date. Omitted when no data date exists,
  // so an unchanged-data rebuild moves no date here either.
  const data = await getData();
  // 0143/159: updated is unvalidated backend JSON — a non-finite or
  // out-of-range value makes toISOString() throw RangeError and kills
  // the sitemap build, and a poisoned future/boolean/string value
  // emitted a future or 1970 <lastmod>; an unusable date is omitted,
  // per the §7.2 policy above (sitemapLastmodDay, lib/sitemap-chunks).
  const day = sitemapLastmodDay(data.updated);
  const lm = day ? `<lastmod>${day}</lastmod>` : "";
  return new Response(`<?xml version="1.0" encoding="UTF-8"?><sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${sitemapChunkIds().map((n) => `<sitemap><loc>${base}/sitemap-${n}.xml</loc>${lm}</sitemap>`).join("")}</sitemapindex>`, { headers: { "Content-Type": "application/xml" } });
}
