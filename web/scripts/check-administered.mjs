// Administered/benchmark-price honesty gate (Phase B + other-assets audit
// 2026-12-10): a country page for an asset whose pricing class is
// "administered" (gasoline, heating-oil) or "benchmark" (the CORE wholesale
// commodity benchmarks — CBOT grains, Henry Hub gas, LME/COMEX metals…)
// must never present the converted benchmark as the country's local price.
// For every built country page of every such asset this gate fails when:
//   - the hero lacks the page language's benchmark-reference label
//     (ui.benchmark_reference), or
//   - the caption attached to the converted hero price ([data-price]) is
//     anything but that label, or
//   - a "local price" caption appears in the hero without a verified
//     local-fuel block (data-local-fuel, fed by the costs track) — the
//     local caption may only ever ride on the verified local price, or
//   - a verified local-fuel block (data-local-fuel) appears on any asset
//     other than gasoline (petrol95) / heating-oil (kerosene), the two
//     slug->field promotions render.ts performs, or without its local
//     caption; and at least one built page of each of those two assets
//     must carry the block (the promotion is exercised, not dead code —
//     gasoline via the costs track generally, heating-oil via Jordan
//     kerosene / EU heating gas oil).
// The covered set is read from catalog.js itself, so an asset is covered
// the day it is classified. Usage (from web/):
//   node scripts/check-administered.mjs [distDir]
//
// Second section (audit 2026-12-21): coins country pages
// (/{lang}/{cc}/coins/) carried a lone FAQPage JSON-LD node — no WebPage
// identity, breadcrumb or coin ItemList, and no layout Organization/
// WebSite (slug="coins") — structured data belonging to no named page,
// unlike every sibling country family. This gate already walks every
// built country page in the post-build pool, so it pins the coins nodes
// here: exactly one WebPage/BreadcrumbList/ItemList/FAQPage, WebPage
// url/name matching the built canonical/<title>, breadcrumb ending on the
// canonical, ItemList honest (numberOfItems = items, name-only, in
// order), every structured-data URL on the canonical origin (English is
// built on both hosts; the world copy must still name the apex), and no
// invented aggregateRating. A dist with no coins page fails — the pin
// must be exercised, not vacuous.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const DIST = process.argv[2] || "dist";
const WEB = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const errs = [];
const fail = (page, msg) => { if (errs.length < 400) errs.push(`${page}: ${msg}`); };

if (!fs.existsSync(DIST)) { console.log(`check-administered: no dist at ${DIST} — build first`); process.exit(1); }

const { CATALOG } = await import(new URL("../../catalog.js", import.meta.url));
for (const c of CATALOG) {
  if (c.pricing !== "market" && c.pricing !== "benchmark" && c.pricing !== "administered") { console.log(`check-administered: catalog asset "${c.slug}" has invalid pricing "${c.pricing}"`); process.exit(1); }
}
const ADMIN = CATALOG.filter((c) => c.pricing === "administered" || c.pricing === "benchmark").map((c) => c.slug);
const ORIGIN = Object.fromEntries(CATALOG.filter((c) => c.pricing === "benchmark").map((c) => [c.slug, c.benchmarkOrigin]));
if (!ADMIN.length) { console.log("check-administered: no administered/benchmark assets in the catalog — gate not exercised"); process.exit(1); }

// The label strings of every language, from the same dicts the site
// renders with (main set + world set).
const label = {};
for (const dir of ["src/i18n/lang", "src/i18n/lang-world"]) {
  for (const f of fs.readdirSync(path.join(WEB, dir))) {
    if (!f.endsWith(".json")) continue;
    const d = JSON.parse(fs.readFileSync(path.join(WEB, dir, f), "utf8"));
    label[f.slice(0, -5)] = { bench: d.ui?.benchmark_reference, local: d.ui?.local_price };
  }
}

const heroOf = (html) => {
  const a = html.indexOf('id="hero"');
  if (a < 0) return "";
  const b = html.indexOf('id="chartbox"', a);
  return html.slice(a, b > a ? b : a + 20000);
};

let pages = 0;
let coinsPages = 0;
const seen = new Set();

// Coins JSON-LD pin (header note). Reads only the built page itself:
// canonical and <title> are the ground truth the nodes must mirror.
const cp = (n, m) => Number.isInteger(n) && n > 0 && n <= 0x10ffff && !(n >= 0xd800 && n <= 0xdfff) ? String.fromCodePoint(n) : m;
const decodeEntities = (s) => s.replace(/&#x([0-9a-f]+);/gi, (m, h) => cp(parseInt(h, 16), m)).replace(/&#(\d+);/g, (m, d) => cp(Number(d), m)).replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
const checkCoins = (rel, html, lang, cc) => {
  const canon = html.match(/<link rel="canonical" href="([^"]+)"/)?.[1];
  if (!canon) { fail(rel, "coins page has no canonical link"); return; }
  let origin, pathname;
  try { ({ origin, pathname } = new URL(canon)); } catch { fail(rel, `coins canonical "${canon}" is not an absolute URL`); return; }
  if (!["https://radarprice.org", "https://world.radarprice.org"].includes(origin)) fail(rel, `coins canonical origin ${origin} is not a site host`);
  if (pathname !== `/${lang}/${cc}/coins/`) fail(rel, `coins canonical path ${pathname} does not match the built page /${lang}/${cc}/coins/`);
  const title = decodeEntities(html.match(/<title>([^<]*)<\/title>/)?.[1] ?? "");
  if (!title) fail(rel, "coins page has no <title>");
  const nodes = [];
  for (const m of html.matchAll(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)) {
    try { const v = JSON.parse(m[1]); nodes.push(...(Array.isArray(v) ? v : [v])); }
    catch { fail(rel, "coins page carries an unparseable JSON-LD block"); }
  }
  const byType = (t) => nodes.filter((n) => n && n["@type"] === t);
  for (const t of ["WebPage", "BreadcrumbList", "ItemList", "FAQPage"]) {
    if (byType(t).length !== 1) fail(rel, `coins page must carry exactly one ${t} JSON-LD node, found ${byType(t).length}`);
  }
  if (JSON.stringify(nodes).includes("aggregateRating")) fail(rel, "coins JSON-LD carries an aggregateRating — no rating is collected, never invent one");
  const wp = byType("WebPage")[0];
  if (wp) {
    if (wp.url !== canon) fail(rel, `coins WebPage url ${wp.url} != canonical ${canon}`);
    if (wp.name !== title) fail(rel, `coins WebPage name "${wp.name}" != <title> "${title}"`);
    if (typeof wp.inLanguage !== "string" || !wp.inLanguage.endsWith(`-${cc.toUpperCase()}`) || wp.inLanguage.length <= cc.length + 1) fail(rel, `coins WebPage inLanguage "${wp.inLanguage}" is not the page locale ending -${cc.toUpperCase()}`);
  }
  const bc = byType("BreadcrumbList")[0]?.itemListElement;
  if (bc) {
    if (!Array.isArray(bc) || bc.length !== 2) fail(rel, "coins BreadcrumbList must have exactly 2 items (country home, coins page)");
    else {
      if (bc[0].position !== 1 || bc[1].position !== 2) fail(rel, "coins BreadcrumbList positions must be 1,2");
      if (!bc[0].name) fail(rel, "coins BreadcrumbList country item has no name");
      if (bc[0].item !== `${origin}/${lang}/${cc}/`) fail(rel, `coins BreadcrumbList country item ${bc[0].item} != ${origin}/${lang}/${cc}/`);
      if (bc[1].item !== canon) fail(rel, `coins BreadcrumbList must end on the canonical ${canon}, found ${bc[1].item}`);
      if (bc[1].name !== title) fail(rel, `coins BreadcrumbList last name "${bc[1].name}" != <title> "${title}"`);
    }
  }
  const il = byType("ItemList")[0];
  if (il) {
    const items = il.itemListElement;
    if (!Array.isArray(items) || !items.length) fail(rel, "coins ItemList has no items");
    else {
      if (il.numberOfItems !== items.length) fail(rel, `coins ItemList numberOfItems ${il.numberOfItems} != ${items.length} items`);
      items.forEach((it, i) => {
        if (it.position !== i + 1) fail(rel, `coins ItemList item ${i + 1} position is ${it.position}`);
        if (typeof it.name !== "string" || !it.name) fail(rel, `coins ItemList item ${i + 1} has no name`);
        if (it.url || it.item) fail(rel, `coins ItemList item ${i + 1} carries a URL — coins have no pages of their own, items stay name-only`);
      });
    }
  }
  const faq = byType("FAQPage")[0]?.mainEntity;
  if (faq && (!Array.isArray(faq) || !faq.length || faq.some((q) => !q.name || !q.acceptedAnswer?.text))) fail(rel, "coins FAQPage must carry questions with answers");
  // Every structured-data URL lives on the canonical origin, never the
  // build host (the world build's English coins pages canonicalise to
  // the apex and their nodes must name the apex too).
  const walkUrls = (v) => {
    if (!v || typeof v !== "object") return;
    for (const [k, x] of Object.entries(v)) {
      if (["url", "item", "logo"].includes(k) && typeof x === "string" && /^https?:\/\//.test(x) && !x.startsWith(origin + "/")) fail(rel, `coins JSON-LD ${k} ${x} is not on the canonical origin ${origin}`);
      else walkUrls(x);
    }
  };
  walkUrls(nodes);
};
const LOCAL_FUEL_SLUGS = ["gasoline", "heating-oil"];
const seenLocal = new Set();
const walk = (dir) => {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { walk(p); continue; }
    if (e.name !== "index.html") continue;
    const rel = path.relative(DIST, p).split(path.sep).join("/");
    const seg = rel.split("/");
    // Country pages are /{lang}/{cc}/{slug}/index.html. Tail pages
    // (/{lang}/p/{slug}/) are global pages, out of this gate's scope.
    if (seg.length !== 4) continue;
    const slug = seg[2];
    if (slug === "coins") { coinsPages++; checkCoins(rel, fs.readFileSync(p, "utf8"), seg[0], seg[1]); continue; }
    if (!ADMIN.includes(slug)) continue;
    const lang = seg[0];
    const L = label[lang];
    if (!L?.bench || !L?.local) { fail(rel, `no dict labels for language "${lang}"`); continue; }
    pages++; seen.add(slug);
    const hero = heroOf(fs.readFileSync(p, "utf8"));
    if (!hero) { fail(rel, "hero block not found"); continue; }
    if (!hero.includes(L.bench)) fail(rel, "hero lacks the benchmark-reference label");
    if (ORIGIN[slug] && !hero.includes(ORIGIN[slug])) fail(rel, `hero does not name its benchmark origin "${ORIGIN[slug]}"`);
    // The caption attached to the converted hero price itself: the first
    // price-label span after the [data-price] element must be the
    // benchmark-reference label.
    const dp = hero.indexOf("data-price");
    const cap = dp >= 0 ? hero.slice(dp, dp + 1200).match(/<span class="plabel (bench|loc)">([^<]*)<\/span>/) : null;
    if (!cap) fail(rel, "no price caption found after the converted hero price");
    else if (cap[1] !== "bench" || cap[2] !== L.bench) fail(rel, `converted hero price is captioned "${cap[2]}" instead of the benchmark-reference label`);
    // A local-price caption may only ever ride on the verified
    // local-fuel block.
    if (hero.includes(`<span class="plabel loc">${L.local}</span>`) && !hero.includes("data-local-fuel")) fail(rel, "local-price caption present without a verified local-fuel block");
    if (hero.includes("data-local-fuel")) {
      if (!LOCAL_FUEL_SLUGS.includes(slug)) fail(rel, `verified local-fuel block on "${slug}" — only gasoline/heating-oil promote a local fuel price`);
      else seenLocal.add(slug);
      if (!hero.includes(`<span class="plabel loc">${L.local}</span>`)) fail(rel, "verified local-fuel block without its local-price caption");
    }
  }
};
walk(DIST);
for (const s of ADMIN) if (!seen.has(s)) fail(s, "no built country pages found — gate not exercised for this asset");
for (const s of LOCAL_FUEL_SLUGS) if (ADMIN.includes(s) && !seenLocal.has(s)) fail(s, "no built country page carries the verified local-fuel block — local promotion not exercised");
if (!coinsPages) fail("coins", "no built /{lang}/{cc}/coins/ page found — coins JSON-LD pin not exercised");
console.log(errs.length ? "FAIL\n" + errs.join("\n") : `OK (${pages} administered/benchmark-asset country pages, assets: ${ADMIN.join(", ")}; ${coinsPages} coins pages, JSON-LD pin)`);
process.exit(errs.length ? 1 : 0);
