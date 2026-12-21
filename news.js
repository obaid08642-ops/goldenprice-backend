// Newsroom feed layer: headlines ONLY (title + link + date + source name) from
// public bodies that publish for redistribution — the World Gold Council, the
// LBMA and the Silver Institute. We never copy article bodies; every item links
// back to the publisher. This is the legal aggregation model: our own brief and
// bank tracker carry the original content, these are attributed pointers.
import { fetchTextCached } from "./egress-fetch.js";
const FEEDS = [
  { source: "World Gold Council", url: "https://www.gold.org/rss.xml" },
  { source: "LBMA", url: "https://www.lbma.org.uk/feed" },
  { source: "Silver Institute", url: "https://www.silverinstitute.org/feed/" },
];
const dec = (s) => s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'").trim();
export function parseFeed(xml, source) {
  const items = [];
  const blocks = xml.match(/<item[\s\S]*?<\/item>|<entry[\s\S]*?<\/entry>/g) || [];
  for (const b of blocks) {
    const title = dec((b.match(/<title[^>]*>([\s\S]*?)<\/title>/) || [])[1] || "");
    let link = dec((b.match(/<link[^>]*>([\s\S]*?)<\/link>/) || [])[1] || "");
    if (!link) { const m = b.match(/<link[^>]*href="([^"]+)"/); if (m) link = m[1]; }
    const dateRaw = (b.match(/<(?:pubDate|published|updated|dc:date)>([\s\S]*?)<\/(?:pubDate|published|updated|dc:date)>/) || [])[1] || "";
    const date = new Date(dateRaw.trim());
    if (title && /^https?:\/\//.test(link)) items.push({ title, url: link, source, date: isNaN(date.getTime()) ? null : date.toISOString() });
  }
  return items;
}
let cache = { t: 0, items: null };
let inflight = null; // singleflight: one refresh shared by concurrent callers
let emptyUntil = 0; // negative cache: an all-feeds-down refresh is not retried per request
const CACHE_MS = 30 * 60 * 1000;
const EMPTY_CACHE_MS = 60 * 1000;
export async function getNews(fetchFn = fetch) {
  if (cache.items && Date.now() - cache.t < CACHE_MS) return cache.items;
  if (Date.now() < emptyUntil) return [];
  if (inflight) return inflight;
  inflight = (async () => {
    const all = [];
    for (const f of FEEDS) {
      try {
        // Bounded streamed read via egress-fetch (cancels past
        // MAX_RESPONSE_BYTES) instead of r.text() materialising a body of
        // any size inside the 12 s window; retries=0 keeps the old
        // no-retry behaviour, and a 304 revalidation costs headers only.
        const xml = await fetchTextCached(f.url, { redirect: "follow", signal: AbortSignal.timeout(12000), headers: { "User-Agent": "RadarPrice/1.0 (+https://radarprice.org)" } }, 0, fetchFn);
        all.push(...parseFeed(xml, f.source));
      } catch { /* one feed down (or oversize) must not sink the page */ }
    }
    all.sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")));
    const items = all.slice(0, 30);
    if (items.length) cache = { t: Date.now(), items };
    else emptyUntil = Date.now() + EMPTY_CACHE_MS;
    return items;
  })();
  try { return await inflight; } finally { inflight = null; }
}
