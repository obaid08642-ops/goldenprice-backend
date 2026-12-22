// combined122 — parseFeed must stay linear on hostile feed XML and decode
// the entities real feeds emit. The old block regex rescanned the tail for
// every unclosed <item (280 KB of them blocked ~1.6 s; the 8 MiB body cap
// made that minutes of event-loop stall from one feed), numeric/named
// entities were republished literally, and the 300-char title slice could
// split a surrogate pair, emitting a lone surrogate.
import test from "node:test";
import assert from "node:assert/strict";
import { parseFeed } from "../news.js";

const NOW = Date.parse("2026-12-22T00:00:00Z");
const item = (title, link = "https://example.com/a", date = "Mon, 21 Dec 2026 00:00:00 GMT") =>
  `<item><title>${title}</title><link>${link}</link><pubDate>${date}</pubDate></item>`;

test("unclosed items do not stall the parser (linear scan)", () => {
  const xml = "<item><title>x".repeat(20000); // 280 KB, no closing tag
  const t0 = Date.now();
  assert.deepEqual(parseFeed(xml, "s", NOW), []);
  assert.ok(Date.now() - t0 < 500, `parse took ${Date.now() - t0}ms`);
  // A valid item after hostile junk is still found.
  const mixed = "<item><title>x".repeat(5000) + item("Gold");
  const r = parseFeed(mixed, "s", NOW);
  assert.equal(r.length, 1);
  assert.equal(r[0].title, "Gold");
});

test("numeric, hex and common named entities decode; bogus ones stay literal", () => {
  const r = parseFeed(item("Gold &#8217;s &#x201C;rise&#8221; &hellip; &mdash; caf&eacute; &#x1F600; &#xD800; &#99999999; &nosuch;"), "s", NOW);
  assert.equal(r[0].title, "Gold ’s “rise” … — café 😀 &#xD800; &#99999999; &nosuch;");
  // Entity-encoded scheme is decoded before URL validation, so it is rejected.
  assert.deepEqual(parseFeed(item("x", "&#106;avascript:alert(1)"), "s", NOW), []);
  // &amp; in a link still decodes exactly once.
  assert.equal(parseFeed(item("x", "https://example.com/?a=1&amp;b=2"), "s", NOW)[0].url, "https://example.com/?a=1&b=2");
});

test("title slice never splits a surrogate pair", () => {
  const r = parseFeed(item("x" + "😀".repeat(200)), "s", NOW);
  assert.ok(r[0].title.length <= 300);
  assert.ok(!/[\uD800-\uDBFF]$/.test(r[0].title), "no lone high surrogate at the cut");
  assert.equal([...r[0].title].length, 150);
});

test("normal RSS and Atom items parse exactly as before", () => {
  const rss = `<rss><channel>${item("Gold &amp; silver")}${item("Copper", "https://example.com/b")}</channel></rss>`;
  const r = parseFeed(rss, "s", NOW);
  assert.deepEqual(r.map((i) => i.title), ["Gold & silver", "Copper"]);
  assert.equal(r[0].date, "2026-12-21T00:00:00.000Z");
  const atom = `<feed><entry><title>Silver</title><link href="https://example.com/s"/><updated>2026-12-21T00:00:00Z</updated></entry></feed>`;
  const a = parseFeed(atom, "s", NOW);
  assert.equal(a.length, 1);
  assert.equal(a[0].url, "https://example.com/s");
  // Duplicate links and credentialed links still drop.
  assert.equal(parseFeed(item("a") + item("b"), "s", NOW).length, 1);
  assert.deepEqual(parseFeed(item("a", "https://user:pass@example.com/"), "s", NOW), []);
});
