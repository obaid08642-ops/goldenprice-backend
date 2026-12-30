// Phase 2 slice B guards: GEO/AEO capsule+speakable+schema+.md twins.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { htmlToMarkdown, onRequestGet } from "../web/functions/md/[[path]].js";

const read = (p) => fs.readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const asset = read("web/src/components/AssetPage.astro");
const base = read("web/src/layouts/Base.astro");
const app = read("web/src/data/app.ts");

test("generic direct-answer capsule on asset pages without a pocket", () => {
  assert.ok(asset.includes('id={pocket ? undefined : "direct-answer"}'));
  assert.ok(asset.includes('id="direct-answer">{pocket.capsule}'));
  // heading from harvested/structured keyword corpus, no stuffing surface added
  assert.ok(asset.includes("kwSearch ??"));
  assert.ok(asset.includes("__structured"));
});

test("speakable + author/reviewedBy on asset WebPage schema", () => {
  assert.ok(asset.includes('"SpeakableSpecification"'));
  assert.ok(asset.includes('cssSelector: ["#direct-answer"]'));
  assert.ok(asset.includes("reviewedBy:"));
  assert.ok(asset.includes("author: {"));
});

test("Organization schema on all families, WebSite only home", () => {
  assert.ok(!base.includes('{slug === "" && !tail && <script type="application/ld+json"'));
  assert.ok(base.includes('"@type": "Organization", "@id": "https://radarprice.org/#organization"'));
  assert.ok(base.includes('...(slug === "" && !tail ? [{ "@context": "https://schema.org", "@type": "WebSite"'));
});

test("sameAs only real profiles incl. telegram bot", () => {
  assert.ok(app.includes("SOCIAL_LINKS.telegramBot"));
  assert.ok(app.includes("https://t.me/RadarPriceGoldBot"));
  assert.ok(app.includes("https://www.wikidata.org/wiki/Q142381375"));
});

test("markdown twin alternate advertised, zero dist files", () => {
  assert.ok(base.includes('type="text/markdown"'));
  assert.ok(base.includes("href={`/md${path}`}"));
});

test("htmlToMarkdown extracts title, answer, tables", () => {
  const html = `<html><head><title>Gold price in Egypt today</title><meta name="description" content="Live &amp; local"></head>
  <body><h1>Gold</h1><p id="direct-answer">21k gram is 3,500 EGP today.</p>
  <h2>Karats</h2><table><tr><th>Karat</th><th>Price</th></tr><tr><td>21</td><td>3,500</td></tr></table>
  <script>alert(1)</script></body></html>`;
  const md = htmlToMarkdown(html, "https://radarprice.org/en/eg/gold/");
  assert.ok(md.startsWith("# Gold price in Egypt today"));
  assert.ok(md.includes("21k gram is 3,500 EGP today."));
  assert.ok(md.includes("| Karat | Price |"));
  assert.ok(md.includes("| 21 | 3,500 |"));
  assert.ok(!md.includes("alert"));
  assert.ok(md.includes("Canonical page: https://radarprice.org/en/eg/gold/"));
});

test("md function serves twin via ASSETS, 404s bad paths", async () => {
  const env = { ASSETS: { fetch: async (u) => new Response(`<title>T</title><link rel="canonical" href="https://radarprice.org/ar/eg/gold/"><p id="direct-answer">A</p>`, { status: String(u).includes("/ar/eg/gold/") ? 200 : 404 }) } };
  const ok = await onRequestGet({ request: new Request("https://radarprice.org/md/ar/eg/gold/"), env });
  assert.equal(ok.status, 200);
  assert.match(ok.headers.get("content-type"), /text\/markdown/);
  assert.equal(ok.headers.get("x-robots-tag"), "noindex");
  assert.ok((await ok.text()).includes("## Direct answer"));
  const bad = await onRequestGet({ request: new Request("https://radarprice.org/md/../secret"), env });
  assert.equal(bad.status, 404);
  const missing = await onRequestGet({ request: new Request("https://radarprice.org/md/xx/yy/zz/"), env });
  assert.equal(missing.status, 404);
});
