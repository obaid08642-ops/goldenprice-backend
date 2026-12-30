// Phase 2 slice C: Arabic local terms, PluralRules pluralization,
// per-language numeral policy, skip/footer 97/97, identical-string ratchet.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const here = dirname(fileURLToPath(import.meta.url));
const read = (p) => readFileSync(join(here, "..", p), "utf8");

test("ar local terms pack covers EG/SA/AE/KW/MA/IQ + Levant/Gulf/Maghreb", () => {
  const src = read("src/data/ar-local-terms.ts");
  for (const cc of ["EG", "SA", "AE", "KW", "MA", "IQ", "JO", "LB", "SY", "DZ", "TN", "LY", "QA", "BH", "OM", "YE", "PS", "SD"])
    assert.match(src, new RegExp(`^  ${cc}:`, "m"), cc);
  for (const term of ["الجنيه الذهب", "الليرة الذهب", "المثقال", "السبيكة", "المصنعية", "بنزين 80 و92", "الغازوال", "الهللة", "الفلس"])
    assert.ok(src.includes(term), term);
  const page = read("src/components/AssetPage.astro");
  assert.ok(page.includes("arGoldTitleSuffix(country.code)"), "title wired");
  assert.ok(page.includes("arLocalFaq(country.code, cn, a.slug)"), "FAQ wired");
});

test("plural forms selected by CLDR category (ar 6, ru/pl few-many)", () => {
  const src = read("src/lib/plural.ts");
  assert.ok(src.includes("Intl.PluralRules"), "PluralRules framework");
  for (const lang of ["ar", "ru", "uk", "pl", "cs", "sk", "hr", "sr", "bg", "en"])
    assert.match(src, new RegExp(`^    ${lang}:`, "m"), lang);
  // Category truth the authored forms rely on:
  const ar = new Intl.PluralRules("ar");
  assert.deepEqual([0, 1, 2, 3, 11, 100].map((n) => ar.select(n)),
    ["zero", "one", "two", "few", "many", "other"]);
  const ru = new Intl.PluralRules("ru");
  assert.deepEqual([1, 3, 5].map((n) => ru.select(n)), ["one", "few", "many"]);
  const pl = new Intl.PluralRules("pl");
  assert.deepEqual([1, 3, 5].map((n) => pl.select(n)), ["one", "few", "many"]);
  assert.ok(read("src/lib/render.ts").includes('tp(lang, "retail_basis"'), "render wired");
  assert.ok(read("src/scripts/mygold.ts").includes("tpForm(lang"), "mygold wired");
});

test("numeral policy: fa/ur/ps native, ar-EG/MA eastern, ar-Gulf latin", () => {
  const src = read("src/lib/format.ts");
  assert.ok(src.includes('fa: "arabext"') && src.includes('ur: "arabext"') && src.includes('ps: "arabext"'));
  assert.ok(src.includes('"EG", "MA"'), "eastern-digit countries");
  // Intl truth behind the policy:
  assert.match(new Intl.NumberFormat("fa-u-nu-arabext").format(21), /۲۱/);
  assert.match(new Intl.NumberFormat("ar-EG-u-nu-arab").format(21), /٢١/);
  assert.equal(new Intl.NumberFormat("ar-SA-u-nu-latn").format(21), "21");
});

test("skip_to_content + footer_nav present and translated 97/97", () => {
  const files = [
    ...readdirSync(join(here, "..", "src/i18n/lang")).map((f) => `src/i18n/lang/${f}`),
    ...readdirSync(join(here, "..", "src/i18n/lang-world")).map((f) => `src/i18n/lang-world/${f}`),
  ].filter((f) => f.endsWith(".json"));
  assert.equal(files.length, 97);
  for (const f of files) {
    const d = JSON.parse(read(f));
    assert.ok(d.ui.skip_to_content?.trim(), f);
    assert.ok(d.ui.footer_nav?.trim(), f);
    if (!f.endsWith("/en.json")) assert.notEqual(d.ui.skip_to_content, "Skip to content", f);
  }
  const base = read("src/layouts/Base.astro");
  assert.ok(base.includes('t(lang, "skip_to_content")'));
  assert.ok(base.includes('t(lang, "footer_nav")'));
  assert.ok(!base.includes('aria-label="Footer"'));
});

test("identical-to-English ratchet gate exists with measured ceilings", () => {
  const src = read("scripts/check-i18n.mjs");
  assert.ok(src.includes("IDENTICAL_CEILING"));
  assert.ok(src.includes('"ceb":81') && src.includes('"hil":81') && src.includes('"ilo":79'));
});
