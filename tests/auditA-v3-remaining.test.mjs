import test from "node:test"; import assert from "node:assert"; import fs from "node:fs";
import { activeTab } from "../web/src/lib/app-feel-core.js";
const css = fs.readFileSync("web/src/styles/global.css", "utf8");
const base = fs.readFileSync("web/src/layouts/Base.astro", "utf8");
const chart = fs.readFileSync("web/src/scripts/chart.ts", "utf8");
const bnavLabels = fs.readFileSync("web/src/lib/bnav-labels.ts", "utf8");

test("bottom nav: More button contrast + SSR active + V3 short labels", () => {
  assert.match(css, /\.bnav a,\.bnav button\{color:var\(--mut\)\}/);
  assert.match(base, /data-tab="home" class:list=\{\{ on: slug === "" && !tail \}\}/);
  assert.match(bnavLabels, /مراقبتي/); assert.match(bnavLabels, /"تنبيهات"/);
  assert.equal(activeTab("/ar/eg/"), "home");
  assert.equal(activeTab("/ar/eg/gold/"), "markets");
  assert.equal(activeTab("/zh-tw/tw/"), "home");
  assert.equal(activeTab("/ar/my-gold/"), "watch");
});

test("top nav: dropdowns escape the scrollable nav clip; mobile one row", () => {
  assert.match(base, /panel\.classList\.add\("rp-fixed"\)/);
  assert.match(css, /\.nvd\.rp-fixed\{position:fixed/);
  assert.match(css, /\.hd \.mnav\{display:none\}/);
  assert.match(css, /\.dd-cc \.dd-bt\{display:none\}/);
});

test("price duo equal boxes; asset card V3 sizes; ticker track full width", () => {
  assert.match(css, /\.prices:has\(>:nth-child\(2\)\)\{grid-template-columns:1fr 1fr\}/);
  assert.match(css, /\.htile \.tp\{font-size:var\(--fs5\);font-weight:800/);
  assert.match(css, /\.tk-in\{min-width:100%/);
});

test("chart: crosshair label contrast both themes; expand no overlap", () => {
  assert.doesNotMatch(chart, /labelBackgroundColor: p\.mut/);
  assert.equal((chart.match(/labelBackgroundColor: "#141d33"/g) || []).length, 4);
  assert.match(css, /\.chartbox \.rg\{padding-inline-end:56px\}/);
});

test("empty ads: rail track collapses when all rail units empty, slots collapse", () => {
  assert.match(css, /:has\(>\.adrail \.adslot:not\(\[data-ad-empty="1"\]\):is\(\[data-ad-filled="1"\],\[data-ad-pending="1"\]\)\)\{/);
  assert.match(css, /\.adslot\[data-ad-empty="1"\]:not\(\[data-ad-filled="1"\]\)\{display:none\}/);
  assert.doesNotMatch(base + fs.readFileSync("web/src/data/app.ts", "utf8"), /whatsapp\.com|wa\.me/i);
});
