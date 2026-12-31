import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
const read = (p) => fs.readFileSync(new URL("../" + p, import.meta.url), "utf8");

// Apex sitemap-langs totalUrls was 19,861 vs 19,863 actual <loc>s:
// the en/ar editorial extras in sitemap-[lang].xml.ts are
// compare index + COMPARISONS + data-deletion + widget + status +
// karat-converter + gold-savings + partners = COMPARISONS + 7,
// but the counter added only +6 (one short each for en and ar).
test("counter en/ar extras = COMPARISONS + 7, matching sitemap source", () => {
  const counter = read("web/src/pages/sitemap-langs.json.ts");
  assert.match(counter, /COMPARISONS\.length \+ 7/);
  assert.doesNotMatch(counter, /COMPARISONS\.length \+ 6/);
  const sitemap = read("web/src/pages/sitemap-[lang].xml.ts");
  // Derive the extras count from the sitemap source arrays themselves:
  // cmpExtra (compare index + COMPARISONS), delExtra 1, svcExtra 4, ptnExtra 1.
  assert.match(sitemap, /cmpExtra = lang === "en" \|\| lang === "ar" \? \[`\/\$\{lang\}\/compare\/`, \.\.\.COMPARISONS\.map/);
  assert.match(sitemap, /delExtra = lang === "en" \|\| lang === "ar" \? \[`\/\$\{lang\}\/data-deletion\/`\] : \[\]/);
  const svc = sitemap.match(/svcExtra = lang === "en" \|\| lang === "ar" \? \[([^\]]+)\]/);
  assert.ok(svc, "svcExtra array present");
  assert.equal((svc[1].match(/`\/\$\{lang\}\//g) || []).length, 4);
  assert.match(sitemap, /ptnExtra = lang === "en" \|\| lang === "ar" \? \[`\/\$\{lang\}\/partners\/`\] : \[\]/);
  // 1 (compare index) + 1 + 4 + 1 = 7 beyond COMPARISONS.length.
});

test("counter base editorial = 3 + 7 (developers/my-gold/history + legal)", () => {
  const counter = read("web/src/pages/sitemap-langs.json.ts");
  assert.match(counter, /\? 3 \+ 7/);
  const sitemap = read("web/src/pages/sitemap-[lang].xml.ts");
  assert.match(sitemap, /const extra = \[`\/\$\{lang\}\/developers\/`, `\/\$\{lang\}\/my-gold\/`, `\/\$\{lang\}\/history\/`, \.\.\.\["about", "terms", "privacy", "disclaimer", "cookies", "contact", "methodology"\]/);
});
