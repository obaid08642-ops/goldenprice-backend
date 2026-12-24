// Compare pages carry their verified CHECKED date as sitemap lastmod.
// The hub + 7 detail pages (en/ar = 16 URLs) print dateModified=CHECKED
// in JSON-LD, but the sitemap omitted lastmod for them while legal
// editorial pages carried EDITORIAL_DATE — a missing freshness signal
// against the file's own §7.2 policy.
// Run: node --test web/scripts/compare-lastmod.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const src = readFileSync(new URL("../src/pages/sitemap-[lang].xml.ts", import.meta.url), "utf8");

test("CHECKED is imported from comparisons data, not re-typed", () => {
  assert.match(src, /import \{ COMPARISONS, CHECKED \} from "\.\.\/data\/comparisons";/);
});

test("compare extra entries are dated by CHECKED", () => {
  assert.match(src, /lm\(e\.endsWith\("\/status\/"\) \? dataDay : \/\^\\\/\(en\|ar\)\\\/compare\\\//);
  assert.match(src, /\? CHECKED :/);
});

test("legal editorial and status dating unchanged; others still omitted", () => {
  assert.match(src, /EDITORIAL_DATE = "2026-12-17"/);
  assert.match(src, /about\|terms\|privacy\|disclaimer\|cookies\|contact\|methodology/);
  assert.match(src, /developers\/my-gold\/widget\/partners\/data-deletion copy is not/);
});
