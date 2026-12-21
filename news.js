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
// Retained-item bounds: the download is byte-capped upstream, but what
// parseFeed RETURNS is cached and re-served on every /api/news request,
// so an item's title/link and the item count need their own caps — one
// feed with 500 items and 100k-char titles used to be retained whole
// (getNews only slices to 30 after parsing). A far-future pubDate is
// likewise not trusted: it pinned a bogus item to the top of the
// date-sorted list for the whole cache life. Links carrying credentials
// are dropped rather than republished.
export const NEWS_MAX_ITEMS_PER_FEED = 100;
export const NEWS_MAX_TITLE_CHARS = 300;
export const NEWS_MAX_LINK_CHARS = 2048;
const NEWS_MAX_FUTURE_MS = 48 * 60 * 60 * 1000; // clock-skew allowance

export function parseFeed(xml, source, now = Date.now()) {
  const items = [];
  const seenLinks = new Set();
  const blocks = String(xml || "").match(/<item[\s\S]*?<\/item>|<entry[\s\S]*?<\/entry>/g) || [];
  for (const b of blocks) {
    if (items.length >= NEWS_MAX_ITEMS_PER_FEED) break;
    const title = dec((b.match(/<title[^>]*>([\s\S]*?)<\/title>/) || [])[1] || "")
      .replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim()
      .slice(0, NEWS_MAX_TITLE_CHARS);
    let link = dec((b.match(/<link[^>]*>([\s\S]*?)<\/link>/) || [])[1] || "");
    if (!link) { const m = b.match(/<link[^>]*href="([^"]+)"/); if (m) link = dec(m[1]); }
    if (!title || !link || link.length > NEWS_MAX_LINK_CHARS || seenLinks.has(link)) continue;
    let url;
    try { url = new URL(link); } catch { continue; }
    if ((url.protocol !== "https:" && url.protocol !== "http:") || url.username || url.password) continue;
    const dateRaw = (b.match(/<(?:pubDate|published|updated|dc:date)>([\s\S]*?)<\/(?:pubDate|published|updated|dc:date)>/) || [])[1] || "";
    const date = new Date(dateRaw.trim());
    const t = date.getTime();
    seenLinks.add(link);
    items.push({
      title, url: link, source,
      date: Number.isNaN(t) || t > now + NEWS_MAX_FUTURE_MS ? null : date.toISOString(),
    });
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
