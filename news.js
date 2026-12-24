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
// Entity decoding: real feeds emit numeric (&#8217;), hex (&#x201C;) and
// named (&hellip;) entities, which used to be republished literally in
// headlines. Decode in ONE pass (so &amp;#8217; stays literal text, never
// double-decodes), accept only valid scalar values (surrogates and
// out-of-range code points stay literal), and know a bounded set of the
// named entities headline feeds actually use — unknown names stay literal.
// Decoding runs before URL validation, so an entity-encoded scheme
// (&#106;avascript:) is seen and rejected as what it is.
const NAMED_ENTITIES = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ",
  hellip: "…", mdash: "—", ndash: "–", lsquo: "‘", rsquo: "’",
  ldquo: "“", rdquo: "”", laquo: "«", raquo: "»", copy: "©",
  reg: "®", trade: "™", deg: "°", middot: "·", bull: "•",
  euro: "€", pound: "£", yen: "¥", cent: "¢", curren: "¤",
  eacute: "é", egrave: "è", agrave: "à", aacute: "á", ouml: "ö",
  uuml: "ü", auml: "ä", ccedil: "ç", ntilde: "ñ", szlig: "ß",
  times: "×", divide: "÷", plusmn: "±", minus: "−", le: "≤", ge: "≥",
};
const dec = (s) => s
  .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
  .replace(/&(#x[0-9a-fA-F]+|#\d+|[a-zA-Z][a-zA-Z0-9]*);/g, (m, body) => {
    if (body[0] === "#") {
      const cp = body[1] === "x" ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10);
      return Number.isInteger(cp) && cp > 0 && cp <= 0x10ffff && !(cp >= 0xd800 && cp <= 0xdfff)
        ? String.fromCodePoint(cp) : m;
    }
    return Object.hasOwn(NAMED_ENTITIES, body) ? NAMED_ENTITIES[body] : m;
  })
  .trim();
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
// Headlines are news, not an archive: the sparse industry feeds carry
// years-old items (live /api/news served a 2018 item in its top 30 on
// 2026-12-24), and with no age bound they fill the market-news list
// whenever recent items are few. A dated item older than 180 days is
// dropped; undated/far-future items keep the existing null-date
// treatment (sorted last, never pinned to the top).
export const NEWS_MAX_AGE_MS = 180 * 24 * 60 * 60 * 1000;

// Linear block scan: the old /<item[\s\S]*?<\/item>/ match rescanned the
// tail for every unclosed <item, so 280 KB of them blocked the event loop
// ~1.6 s and a body at the 8 MiB cap would stall it for minutes — one
// hostile or broken feed freezing every other request. indexOf scanning
// visits each byte a bounded number of times: an unclosed block is skipped
// by advancing past its opening tag, and a valid item after hostile junk is
// still found. Field extraction inside a block is indexOf-based for the
// same reason (a block can itself be megabytes of unclosed <title tags).
function* feedBlocks(xml) {
  let pos = 0;
  // Cached next-close positions: without them, each restart at an inner
  // opening would rescan to the same closing tag (quadratic again).
  const closeCache = { item: -2, entry: -2 };
  const nextClose = (tag, from) => {
    if (closeCache[tag] === -2 || (closeCache[tag] !== -1 && closeCache[tag] < from))
      closeCache[tag] = xml.indexOf(`</${tag}>`, from);
    return closeCache[tag];
  };
  // Same for openings: searching for an absent <entry from every <item
  // restart rescans the whole tail each time.
  const openCache = { item: -2, entry: -2 };
  const nextOpen = (tag, from) => {
    if (openCache[tag] === -2 || (openCache[tag] !== -1 && openCache[tag] < from))
      openCache[tag] = xml.indexOf(`<${tag}`, from);
    return openCache[tag];
  };
  while (pos < xml.length) {
    const iItem = nextOpen("item", pos);
    const iEntry = nextOpen("entry", pos);
    let start, tag;
    if (iEntry === -1 || (iItem !== -1 && iItem < iEntry)) { start = iItem; tag = "item"; }
    else { start = iEntry; tag = "entry"; }
    if (start === -1) return;
    const after = xml[start + tag.length + 1];
    if (after !== ">" && after !== "/" && !/\s/.test(after || "")) { pos = start + tag.length + 1; continue; }
    const close = `</${tag}>`;
    const end = nextClose(tag, start);
    if (end === -1) { pos = start + tag.length + 1; continue; }
    // Another block opening before this one closes means this opening was
    // never closed (items do not nest): restart at the inner opening so a
    // valid item after hostile junk parses as itself, not as junk content.
    const innerItem = nextOpen("item", start + tag.length + 1);
    const innerEntry = nextOpen("entry", start + tag.length + 1);
    const inner = innerItem === -1 ? innerEntry : innerEntry === -1 ? innerItem : Math.min(innerItem, innerEntry);
    if (inner !== -1 && inner < end) { pos = inner; continue; }
    yield xml.slice(start, end + close.length);
    pos = end + close.length;
  }
}
function fieldText(block, tag) {
  const open = block.indexOf(`<${tag}`);
  if (open === -1) return "";
  const gt = block.indexOf(">", open);
  if (gt === -1) return "";
  const end = block.indexOf(`</${tag}>`, gt);
  return end === -1 ? "" : block.slice(gt + 1, end);
}
const sliceTitle = (s) => {
  const cut = s.slice(0, NEWS_MAX_TITLE_CHARS);
  // Never split a surrogate pair: a lone high surrogate at the cut is
  // invalid text for JSON consumers and renderers.
  return /[\uD800-\uDBFF]$/.test(cut) ? cut.slice(0, -1) : cut;
};

export function parseFeed(xml, source, now = Date.now()) {
  const items = [];
  const seenLinks = new Set();
  for (const b of feedBlocks(String(xml || ""))) {
    if (items.length >= NEWS_MAX_ITEMS_PER_FEED) break;
    const title = sliceTitle(dec(fieldText(b, "title"))
      .replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim());
    let link = dec(fieldText(b, "link"));
    if (!link) {
      // Atom <link href="..."/>: scan link tags by indexOf (a regex over a
      // megabyte block of unclosed <link tags rescans quadratically).
      for (let p = b.indexOf("<link"); p !== -1 && !link; p = b.indexOf("<link", p + 5)) {
        const gt = b.indexOf(">", p);
        if (gt === -1) break;
        const m = b.slice(p, gt).match(/href="([^"]+)"/);
        if (m) link = dec(m[1]);
      }
    }
    if (!title || !link || link.length > NEWS_MAX_LINK_CHARS || seenLinks.has(link)) continue;
    let url;
    try { url = new URL(link); } catch { continue; }
    if ((url.protocol !== "https:" && url.protocol !== "http:") || url.username || url.password) continue;
    const dateRaw = fieldText(b, "pubDate") || fieldText(b, "published") || fieldText(b, "updated") || fieldText(b, "dc:date");
    const date = new Date(dateRaw.trim());
    const t = date.getTime();
    const nowMs = Number.isFinite(now) ? now : Date.now();
    if (!Number.isNaN(t) && t < nowMs - NEWS_MAX_AGE_MS) continue;
    seenLinks.add(link);
    items.push({
      title, url: link, source,
      date: Number.isNaN(t) || t > nowMs + NEWS_MAX_FUTURE_MS ? null : date.toISOString(),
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
