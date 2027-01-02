// Language/country switcher preservation + catalogue completeness
// (audit 2027-01-01). The language-only families pass slug "" to Base,
// so switcherHref() alone dropped readers of /en/crypto/,
// /ar/karat-converter/, legal pages etc. onto a country home instead
// of the same page in the picked language; city pages (world only)
// likewise fell back home although the same cities index/detail exists
// in the country's other world languages and in English (on the world
// host — absolutising English to the apex would 404). Footer cross-host
// links also went to language homes, dropping asset/country/page.
// switcherHrefForPath() in lib/paths.ts is the fix; this test pins the
// catalogue denominators (97 = 49 apex + 48 world, 215 countries, 8 RTL),
// the route-file <-> page-family sets, and the Base wiring.
// Run: node --test web/scripts/lang-switcher-preserve.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const web = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => readFileSync(join(web, p), "utf8");

const langsSrc = read("src/data/languages.ts");
const entries = [...langsSrc.matchAll(/\{ code: "([^"]+)", native: "[^"]+", dir: "(ltr|rtl)", bcp: "[^"]+", host: "(main|world)" \}/g)]
  .map((m) => ({ code: m[1], dir: m[2], host: m[3] }));
const uniq = [...new Map(entries.map((e) => [e.code, e])).values()];
const main = uniq.filter((e) => e.host === "main");
const world = uniq.filter((e) => e.host === "world");

test("catalogue: 97 languages = 49 apex + 48 world, en the only overlap", () => {
  assert.equal(main.length, 49);
  assert.equal(world.length, 48);
  assert.equal(uniq.length, 97);
  // WORLD_LANGS repeats en (canonical host main) for the world build.
  assert.equal((langsSrc.match(/code: "en"/g) || []).length, 2);
});

test("RTL set is exactly ar/fa/ur/he/ps (apex) + bal/sd/ckb (world)", () => {
  assert.deepEqual(uniq.filter((e) => e.dir === "rtl").map((e) => e.code).sort(),
    ["ar", "bal", "ckb", "fa", "he", "ps", "sd", "ur"]);
});

test("dictionaries: 49 apex + 48 world files, key-complete vs en", () => {
  const apexFiles = readdirSync(join(web, "src/i18n/lang")).filter((f) => f.endsWith(".json"));
  const worldFiles = readdirSync(join(web, "src/i18n/lang-world")).filter((f) => f.endsWith(".json"));
  assert.equal(apexFiles.length, 49);
  assert.equal(worldFiles.length, 48);
  assert.deepEqual(apexFiles.map((f) => f.slice(0, -5)).sort(), main.map((e) => e.code).sort());
  assert.deepEqual(worldFiles.map((f) => f.slice(0, -5)).sort(), world.map((e) => e.code).sort());
  const en = JSON.parse(read("src/i18n/lang/en.json"));
  for (const [dir, files] of [["src/i18n/lang", apexFiles], ["src/i18n/lang-world", worldFiles]])
    for (const f of files) {
      const dict = JSON.parse(read(join(dir, f)));
      for (const sec of Object.keys(en))
        for (const k of Object.keys(en[sec]))
          assert.ok(dict[sec] && dict[sec][k] !== undefined && dict[sec][k] !== "", `${f} ${sec}.${k}`);
    }
});

test("215 unique countries", () => {
  const codes = [...read("src/data/countries.ts").matchAll(/\{ code: "([A-Z]{2})", cur:/g)].map((m) => m[1]);
  assert.equal(codes.length, 215);
  assert.equal(new Set(codes).size, 215);
});

const paths = read("src/lib/paths.ts");
const setOf = (name) => [...paths.match(new RegExp(`${name} = \\[([^\\]]+)\\]`))[1].matchAll(/"([^"]+)"/g)].map((m) => m[1]);

test("language-only all-language families match LANG_CODES routes", () => {
  const all = setOf("LANG_ONLY_ALL");
  assert.equal(all.length, 14); // 7 legal + crypto/currencies/developers/forecast-gold/history/my-gold/news
  for (const page of all) {
    if (["about", "terms", "privacy", "disclaimer", "cookies", "contact", "methodology"].includes(page)) continue;
    const file = `src/pages/[lang]/${page}.astro`;
    assert.ok(existsSync(join(web, file)), file);
    assert.match(read(file), /LANG_CODES\.map/, file);
  }
  assert.match(read("src/pages/[lang]/[legal].astro"), /LANG_CODES\.flatMap/);
});

test("en/ar-only families match their routes (compare detail included)", () => {
  const enAr = setOf("LANG_ONLY_EN_AR");
  assert.deepEqual(enAr.sort(), ["compare", "data-deletion", "gold-savings", "karat-converter", "partners", "status", "widget"]);
  for (const page of enAr) {
    const file = page === "compare" ? "src/pages/[lang]/compare/index.astro" : `src/pages/[lang]/${page}.astro`;
    assert.match(read(file), /\["en", "ar"\]/, file);
  }
  assert.match(read("src/pages/[lang]/compare/[cmp].astro"), /\["en", "ar"\]/);
  assert.ok(paths.includes('rest.startsWith("compare/radar-price-vs-")'));
});

test("Base wiring: switcher, footer and country dropdown preserve the page", () => {
  const base = read("src/layouts/Base.astro");
  assert.ok(base.includes("switcherHrefForPath(l.code, country, slug, allSlugs, tail, tailSlug, path, hasCities(country.code))"));
  // Footer cross-host links reuse the switcher target for that language.
  assert.ok(base.includes("href: langOpts.find((o) => o.code === l.code)!.href"));
  // Country dropdown on a cities page keeps the cities index (world host).
  assert.ok(base.includes('slug === "cities" && hasCities(c.code) ? HOST_BASE.world + url(hasCityPage(lang, c.code) ? lang : ("en" as Lang), c.code, "cities")'));
  // Search matches English + page-language names, derived client-side.
  // Cross-host pref URLs are origin-stripped first (#946), then the
  // country-page pattern gates what may be remembered.
  assert.ok(base.includes("a?.dataset.pref?.replace(/^https:\\/\\/(?:world\\.)?radarprice\\.org(?=\\/)/"), "pref origin stripped");
  assert.ok(base.includes("/^\\/[a-z-]+\\/[a-z]{2}\\//.test(prefPath)"), "pref only for country-page targets");
  assert.ok(base.includes('dn("language", [cur || "en"])') && base.includes('dn("language", ["en"])') && base.includes('dn("region", ["en"])'));
});

test("dropdowns stay compact panels, never full-screen sheets", () => {
  const css = read("src/styles/global.css");
  assert.match(css, /\.dd-p\{position:absolute;[^}]*width:min\(264px,calc\(100vw - 24px\)\);max-height:min\(68vh,470px\);overflow:auto/);
  assert.ok(css.includes(".dd-p{top:calc(100% + 8px);inset-inline-end:12px;width:min(300px,calc(100vw - 24px));max-height:min(52dvh,420px)"));
  const ux = read("src/scripts/ux-motion.ts");
  assert.ok(!/querySelectorAll\([^)]*\.dd-p/.test(ux), "initSheets must not sheet the dropdowns");
});

// Functional mirror of switcherHrefForPath's new branches (paths.ts
// cannot be imported in node: it pulls dataset modules with
// import.meta.glob). Fixtures: hosts + allLangsFor for EG/ID/GE.
const HOST = { en: "main", ar: "main", fr: "main", ka: "world", jv: "world", id: "main" };
const ALL = setOf("LANG_ONLY_ALL"), ENAR = setOf("LANG_ONLY_EN_AR");
const href = (l, cc, path, hasCities, fallback) => {
  const seg = path.split("/").filter(Boolean);
  if (seg.length >= 3 && seg[2] === "cities" && hasCities) {
    const pubs = { ID: ["id", "jv", "ka", "en"], GE: ["ka", "en"] }[cc] || [];
    if ((HOST[l] === "world" || l === "en") && pubs.includes(l))
      return `https://world.radarprice.org/${l}/${cc.toLowerCase()}/cities/${seg[3] ? seg[3] + "/" : ""}`;
    return fallback;
  }
  const rest = seg.slice(1).join("/");
  if (ALL.includes(rest)) return `${HOST[l] === "world" ? "https://world.radarprice.org" : ""}/${l}/${rest}/`;
  if ((l === "en" || l === "ar") && (ENAR.includes(rest) || rest.startsWith("compare/radar-price-vs-")))
    return `/${l}/${rest}/`;
  return fallback;
};

test("mirror: language-only and cities targets preserve the page", () => {
  assert.equal(href("fr", "US", "/en/crypto/", false, "FB"), "/fr/crypto/");
  assert.equal(href("ka", "EG", "/ar/about/", false, "FB"), "https://world.radarprice.org/ka/about/");
  assert.equal(href("ar", "US", "/en/karat-converter/", false, "FB"), "/ar/karat-converter/");
  assert.equal(href("en", "EG", "/ar/compare/radar-price-vs-x/", false, "FB"), "/en/compare/radar-price-vs-x/");
  assert.equal(href("fr", "US", "/en/karat-converter/", false, "FB"), "FB"); // no fr page exists
  assert.equal(href("en", "ID", "/jv/id/cities/jakarta/", true, "FB"), "https://world.radarprice.org/en/id/cities/jakarta/");
  assert.equal(href("jv", "ID", "/en/id/cities/", true, "FB"), "https://world.radarprice.org/jv/id/cities/");
  assert.equal(href("ar", "ID", "/en/id/cities/", true, "FB"), "FB"); // no ar city page
  assert.equal(href("fr", "EG", "/ar/eg/gold/", false, "FB"), "FB"); // country pages delegate
});
