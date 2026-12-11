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
const seen = new Set();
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
console.log(errs.length ? "FAIL\n" + errs.join("\n") : `OK (${pages} administered/benchmark-asset country pages, assets: ${ADMIN.join(", ")})`);
process.exit(errs.length ? 1 : 0);
