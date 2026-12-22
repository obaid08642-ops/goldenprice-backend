// Package 160: child sitemap lastmod unified on sitemapLastmodDay.
// The children's local dayOf only rejected non-finite values, so a
// poisoned numeric stamp emitted a future <lastmod> (9999-12-31) or a
// pre-1970 one (negative ms) that engines distrust, while the index
// (package 159) omitted the same value — index and children
// disagreeing. §7.2: an unusable date is omitted, never invented.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { sitemapLastmodDay } from "../web/src/lib/sitemap-chunks.ts";

let passed = 0;
const ok = (name, cond) => { assert.ok(cond, name); passed++; };

const NOW = Date.UTC(2026, 11, 22, 6, 0, 0); // 2026-12-22T06:00Z
const day = (v) => sitemapLastmodDay(v, NOW);

// Normal data/item timestamps pass unchanged (UTC day).
ok("today passes", day(Date.UTC(2026, 11, 22, 1, 30)) === "2026-12-22");
ok("yesterday passes", day(Date.UTC(2026, 11, 21, 23, 59)) === "2026-12-21");
ok("old-but-plausible passes", day(Date.UTC(2025, 0, 15)) === "2025-01-15");
ok("small clock skew passes", day(NOW + 3600e3) === "2026-12-22");

// Poisoned values the old dayOf emitted are now omitted.
ok("future year omitted (dayOf emitted it)", day(Date.UTC(2027, 5, 1)) === "");
ok("far future omitted (dayOf emitted 9999-12-31)", day(Date.UTC(9999, 11, 31)) === "");
ok("negative omitted (dayOf emitted pre-1970)", day(-86400e3) === "");
ok("pre-2020 omitted (dayOf emitted it)", day(Date.UTC(2019, 11, 31)) === "");
ok("true omitted", day(true) === "");
ok("ISO string omitted", day("2026-12-22T01:00:00Z") === "");
ok("null omitted", day(null) === "");
ok("undefined omitted", day(undefined) === "");
ok("zero omitted", day(0) === "");
ok("NaN omitted", day(NaN) === "");
ok("Infinity omitted", day(Infinity) === "");
ok("out-of-range omitted, no throw", day(8.64e15 + 1) === "");

// Wiring: children derive both lastmod sources via the shared helper,
// no local dayOf remains (check-seo §7.2 keeps its data.updated literal).
const child = readFileSync(new URL("../web/src/pages/sitemap-[lang].xml.ts", import.meta.url), "utf8");
ok("child imports helper", child.includes("sitemapLastmodDay } from \"../lib/sitemap-chunks\""));
ok("child dataDay via helper", child.includes("sitemapLastmodDay(data.updated)"));
ok("child assetDay via helper", child.includes("sitemapLastmodDay(data.items[a.sym]?.t)"));
ok("child no local dayOf", !child.includes("dayOf"));

console.log(`combined160 sitemap-child-lastmod: ${passed}/${passed} passed`);
