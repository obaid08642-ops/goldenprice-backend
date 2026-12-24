// news-age: dated headlines older than 180 days are archive, not market
// news — live /api/news served a 2018 item in its top 30 (2026-12-24)
// because parseFeed bounded count/title/link/future dates but not age.
import test from "node:test";
import assert from "node:assert/strict";
import { parseFeed } from "../news.js";

const NOW = Date.parse("2026-12-24T00:00:00Z");
const NEWS_MAX_AGE_MS = 180 * 24 * 60 * 60 * 1000;
const item = (title, link, pubDate) =>
  `<item><title>${title}</title><link>${link}</link>${pubDate ? `<pubDate>${pubDate}</pubDate>` : ""}</item>`;

test("news-age drops dated items older than 180 days, keeps recent ones", () => {
  const xml = `<rss>
    ${item("Old", "https://example.com/old", "Thu, 18 Oct 2018 09:54:59 GMT")}
    ${item("Recent", "https://example.com/recent", "Tue, 22 Dec 2026 15:10:22 GMT")}
    ${item("Boundary", "https://example.com/boundary", new Date(NOW - NEWS_MAX_AGE_MS).toUTCString())}
    ${item("JustOld", "https://example.com/just-old", new Date(NOW - NEWS_MAX_AGE_MS - 1000).toUTCString())}
  </rss>`;
  const items = parseFeed(xml, "S", NOW);
  assert.deepEqual(items.map((i) => i.title), ["Recent", "Boundary"]);
});

test("news-age keeps undated and far-future items with null date (existing contract)", () => {
  const xml = `<rss>
    ${item("Undated", "https://example.com/undated", "")}
    ${item("Future", "https://example.com/future", "Mon, 21 Dec 2999 00:00:00 GMT")}
  </rss>`;
  const items = parseFeed(xml, "S", NOW);
  assert.deepEqual(items.map((i) => i.title), ["Undated", "Future"]);
  assert.deepEqual(items.map((i) => i.date), [null, null]);
});
