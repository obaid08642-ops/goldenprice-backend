// Package 159: sitemap index lastmod — data.updated is unvalidated
// backend JSON. The index fed it straight to `new Date(...)`, so a
// poisoned/future value emitted a future <lastmod> (engines distrust
// it), `true` emitted 1970-01-01, and an ISO string emitted a date
// the child sitemaps (numeric-ms dayOf) omitted — index and children
// disagreeing. §7.2: an unusable date is omitted, never invented.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { sitemapLastmodDay, SITEMAP_CHUNKS, sitemapChunkIds } from "../web/src/lib/sitemap-chunks.ts";

let passed = 0;
const ok = (name, cond) => { assert.ok(cond, name); passed++; };

const NOW = Date.UTC(2026, 11, 22, 6, 0, 0); // 2026-12-22T06:00Z
const day = (v) => sitemapLastmodDay(v, NOW);

// Normal snapshot timestamps pass unchanged (UTC day).
ok("today passes", day(Date.UTC(2026, 11, 22, 1, 30)) === "2026-12-22");
ok("yesterday passes", day(Date.UTC(2026, 11, 21, 23, 59)) === "2026-12-21");
ok("old-but-plausible passes", day(Date.UTC(2025, 0, 15)) === "2025-01-15");
ok("small clock skew passes", day(NOW + 3600e3) === "2026-12-22");

// Poisoned / unusable values are omitted, never emitted.
ok("future year omitted", day(Date.UTC(2027, 5, 1)) === "");
ok("far future omitted", day(Date.UTC(9999, 11, 31)) === "");
ok("true omitted (was 1970-01-01)", day(true) === "");
ok("ISO string omitted (children omit it too)", day("2026-12-22T01:00:00Z") === "");
ok("numeric string omitted", day(String(NOW)) === "");
ok("array omitted", day([2026]) === "");
ok("object omitted", day({}) === "");
ok("null omitted", day(null) === "");
ok("undefined omitted", day(undefined) === "");
ok("zero omitted", day(0) === "");
ok("negative omitted", day(-86400e3) === "");
ok("pre-2020 omitted", day(Date.UTC(2019, 11, 31)) === "");
ok("NaN omitted", day(NaN) === "");
ok("Infinity omitted", day(Infinity) === "");
ok("out-of-range omitted, no throw", day(8.64e15 + 1) === "");

// Chunk contract untouched.
ok("chunks still 4", SITEMAP_CHUNKS === 4 && sitemapChunkIds().join() === "1,2,3,4");

// Wiring: index derives lastmod from data.updated via the helper
// (check-seo §7.2 gate keeps its literal), no raw new Date(updated).
const idx = readFileSync(new URL("../web/src/pages/sitemap.xml.ts", import.meta.url), "utf8");
ok("index uses helper on data.updated", idx.includes("sitemapLastmodDay(data.updated)"));
ok("index no raw Date(updated)", !idx.includes("new Date(data.updated)"));

console.log(`combined159 sitemap-index-lastmod: ${passed}/${passed} passed`);
