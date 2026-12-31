import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";

const root = new URL("../", import.meta.url);
const read = (p) => readFileSync(new URL(p, root), "utf8");
const dictFiles = ["web/src/i18n/lang", "web/src/i18n/lang-world"].flatMap((dir) =>
  readdirSync(new URL(dir, root)).filter((x) => x.endsWith(".json")).map((f) => `${dir}/${f}`));

test("legal network list: no Monetag in any of 97 dicts, current list in 95", () => {
  assert.equal(dictFiles.length, 97);
  let updated = 0;
  for (const f of dictFiles) {
    const d = JSON.parse(read(f));
    const legal = JSON.stringify(d.legal);
    assert.ok(!legal.includes("Monetag"), `${f} still names Monetag (cancelled 2026-12-24)`);
    if (legal.includes("Adsterra, Adcash, HilltopAds, Google AdSense")) updated++;
  }
  assert.equal(updated, 95); // en/ar carry the authored longer wording
});

test("history page: all languages via existing dict keys present in 97/97", () => {
  const page = read("web/src/pages/[lang]/history.astro");
  assert.match(page, /LANG_CODES\.map/);
  assert.match(page, /ALL_LANGS\.map/);
  for (const key of ["hist_title", "hist_date", "history_note", "p_1y", "p_5y", "search_btn"])
    for (const f of dictFiles)
      assert.ok(key in JSON.parse(read(f)).ui, `${f} missing ui.${key}`);
  assert.match(read("web/src/pages/sitemap-[lang].xml.ts"), /`\/\$\{lang\}\/history\/`/);
});

test("editorial: 14 packs (16/97 with en/ar), MT flagged, placeholders intact", () => {
  const mod = read("web/src/lib/editorial-top8.ts");
  const langs = ["es", "fr", "de", "pt", "hi", "tr", "ru", "id", "zh", "ja", "ko", "vi", "th", "it"];
  for (const lang of langs) {
    assert.match(mod, new RegExp(`^  ${lang}: \\{`, "m"), `${lang} pack`);
    const pack = mod.split(new RegExp(`^  ${lang}: \\{`, "m"))[1].split(/^  [a-z-]+: \{/m)[0];
    for (const view of ["home", "rates", "calc", "compare", "markets", "tail", "alert"])
      assert.ok(pack.includes(`${view}: { head:`), `${lang}.${view} missing`);
    assert.ok(pack.includes("{cn}") && pack.includes("{cur}"), `${lang} placeholders`);
  }
  assert.match(mod, /FLAGGED for native review/);
  assert.match(mod, /16\/97/);
});
