// news.test.mjs — /api/news upstream bounds: capped body read, singleflight
// refresh, and negative caching. Regression tests for the defect where
// getNews() materialised each feed body unbounded via r.text(), every
// concurrent caller on a cold/expired cache refetched all 3 feeds, and an
// all-feeds-down result was refetched on every single request.
import test from "node:test";
import assert from "node:assert/strict";
import { MAX_RESPONSE_BYTES } from "../egress-fetch.js";

// Fresh module per test: cache/inflight/negative-cache state is module-level.
let seq = 0;
const freshNews = () => import(`../news.js?case=${++seq}`);

const enc = new TextEncoder();
const item = (title, date) =>
  `<item><title>${title}</title><link>https://example.com/${title}</link><pubDate>${date}</pubDate></item>`;
const feedXml = (title, date) => `<rss><channel>${item(title, date)}</channel></rss>`;

// Streamed response double: text() throws, so a pass proves the bounded
// streamed reader (not r.text()) consumed the body.
function streamResponse(chunks, { status = 200, onCancel } = {}) {
  let i = 0;
  return {
    status,
    ok: status >= 200 && status < 300,
    headers: new Headers(),
    body: {
      getReader: () => ({
        read: async () => (i < chunks.length ? { done: false, value: chunks[i++] } : { done: true }),
        cancel: async () => { onCancel?.(); },
      }),
    },
    text: async () => { throw new Error("text() must not be used when a stream exists"); },
  };
}
const xmlResponse = (xml) => streamResponse([enc.encode(xml)]);

test("oversize feed bodies are cancelled at the cap, never materialised or retried", async () => {
  const { getNews } = await freshNews();
  let calls = 0, cancelled = 0;
  const chunk = new Uint8Array(1024 * 1024).fill(120);
  const chunks = Array.from({ length: MAX_RESPONSE_BYTES / chunk.byteLength + 4 }, () => chunk);
  const fetchFn = async () => { calls++; return streamResponse(chunks, { onCancel: () => { cancelled++; } }); };
  assert.deepEqual(await getNews(fetchFn), [], "oversize feeds yield no items, not an OOM/throw");
  assert.equal(calls, 3, "one attempt per feed, no retry re-download");
  assert.equal(cancelled, 3, "each oversize stream is cancelled at the cap");
});

test("concurrent callers on a cold cache share one refresh (singleflight)", async () => {
  const { getNews } = await freshNews();
  let calls = 0;
  const fetchFn = async () => {
    calls++;
    await new Promise((r) => setTimeout(r, 30));
    return xmlResponse(feedXml("Gold", "Mon, 21 Dec 2026 00:00:00 GMT"));
  };
  const results = await Promise.all(Array.from({ length: 10 }, () => getNews(fetchFn)));
  assert.equal(calls, 3, "10 concurrent getNews() fetch the 3 feeds once, not 30 times");
  for (const items of results) assert.equal(items.length, 3);
});

test("all feeds down: result is negative-cached instead of refetched per request", async () => {
  const { getNews } = await freshNews();
  let calls = 0;
  const fetchFn = async () => { calls++; throw new Error("down"); };
  for (let i = 0; i < 5; i++) assert.deepEqual(await getNews(fetchFn), []);
  assert.equal(calls, 3, "5 sequential calls during an outage fetch the 3 feeds once");
});

test("one feed down or non-200 does not sink the others; success is cached", async () => {
  const { getNews } = await freshNews();
  let calls = 0;
  const fetchFn = async (url) => {
    calls++;
    if (url.includes("gold.org")) throw new Error("down");
    if (url.includes("lbma")) return streamResponse([], { status: 500 });
    return xmlResponse(feedXml("Silver", "Mon, 21 Dec 2026 00:00:00 GMT"));
  };
  const items = await getNews(fetchFn);
  assert.equal(items.length, 1);
  assert.equal(items[0].source, "Silver Institute");
  assert.equal(items[0].url, "https://example.com/Silver");
  assert.equal(calls, 3);
  assert.deepEqual(await getNews(fetchFn), items, "fresh cache serves without refetching");
  assert.equal(calls, 3);
});
