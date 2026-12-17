// SEO surface checks (source-level): run from web/. Fails on any missing item.
// Verifies the templates/endpoints that generate the SEO surface for every page.
import fs from "node:fs";
let bad = 0;
const fail = (m) => { console.log("FAIL", m); bad++; };
const read = (p) => { try { return fs.readFileSync(p, "utf8"); } catch { return ""; } };
// Needles must be live code/markup, not comments: a commented-out canonical
// or verification meta previously satisfied every check below.
const stripComments = (s) => s.replace(/<!--[^]*?-->/g, "").replace(/\/\*[^]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
const readCode = (p) => stripComments(read(p));

const base = readCode("src/layouts/Base.astro");
for (const [label, needle] of [
  ["title element", "<title>"], ["meta description", 'name="description"'],
  ["canonical", 'rel="canonical"'], ["hreflang alternates", 'rel="alternate"'],
  ["og:title", 'property="og:title"'], ["og:description", 'property="og:description"'],
  ["og:image", 'property="og:image"'], ["twitter card", 'name="twitter:card"'],
  ["JSON-LD hook", "application/ld+json"], ["html lang", "lang={htmlLang}"],
  ["html lang self-hreflang derivation", "const htmlLang = selfAlt ? selfAlt.hreflang : bcpOf(lang)"],
  ["html dir", "dir={dirOf(lang)}"],
  ["google verification meta", "google-site-verification"],
  ["bing verification meta", "msvalidate.01"],
  ["yandex verification meta", "yandex-verification"],
]) if (!base.includes(needle)) fail(`Base.astro missing ${label}`);
// Baidu/Naver metas are added only if the owner registers with those consoles
// (deliberate decision when the real Google/Bing/Yandex codes shipped in #265).
// They are not required — but if one is ever added, it must carry a real code,
// never a placeholder value.
for (const name of ["baidu-site-verification", "naver-site-verification"]) {
  const m = base.match(new RegExp(`name="${name}" content="([^"]*)"`));
  if (m && (!m[1] || /placeholder/i.test(m[1]))) fail(`Base.astro ${name} meta carries a placeholder value`);
}

const asset = readCode("src/components/AssetPage.astro");
for (const [label, needle] of [
  ["BreadcrumbList JSON-LD", "BreadcrumbList"], ["FAQPage JSON-LD", "FAQPage"],
  ["Dataset JSON-LD", '"Dataset"'], ["direct-answer block", 'class="card ans"'],
  ["x-default alternate", '"x-default"'],
]) if (!asset.includes(needle)) fail(`AssetPage.astro missing ${label}`);

const robots = readCode("src/pages/robots.txt.ts");
for (const ua of ["Googlebot","Bingbot","Applebot","YandexBot","Baiduspider","Naverbot","Seznambot","DuckDuckBot","GPTBot","OAI-SearchBot","ClaudeBot","PerplexityBot","Google-Extended","CCBot"])
  if (!robots.includes(`"${ua}"`)) fail(`robots.txt.ts crawler list missing ${ua}`);
if (!robots.includes("Sitemap:")) fail("robots.txt.ts missing Sitemap line");

for (const f of ["src/pages/sitemap.xml.ts", "src/pages/sitemap-[lang].xml.ts", "src/pages/llms.txt.ts", "src/pages/llms-full.txt.ts"])
  if (!fs.existsSync(f)) fail(`missing endpoint ${f}`);
const sm = readCode("src/pages/sitemap-[lang].xml.ts");
if (!sm.includes("lastmod")) fail("per-language sitemap missing lastmod");
if (!sm.includes("x-default")) fail("per-language sitemap missing x-default hreflang");
// §7.2 gate: sitemap lastmod must be a data-derived content date, never the
// build date. Both sitemap endpoints derive it from the data snapshot
// (data.updated / per-item t) and neither may stamp the current date.
if (!sm.includes("data.updated")) fail("per-language sitemap lastmod is not derived from the data snapshot (§7.2)");
const smIndex = readCode("src/pages/sitemap.xml.ts");
if (!smIndex.includes("data.updated")) fail("sitemap index lastmod is not derived from the data snapshot (§7.2)");
for (const [f, src] of [["src/pages/sitemap-[lang].xml.ts", sm], ["src/pages/sitemap.xml.ts", smIndex]])
  if (/new Date\s*\(\s*\)|Date\.now\s*\(/.test(src)) fail(`${f} stamps the build date as lastmod (§7.2 forbids it)`);
// The real IndexNow key file ships in public/; a placeholder file must
// never be served again (no-placeholder rule, 2026-12-13 audit).
if (fs.existsSync("public/indexnow-placeholder.txt")) fail("stale IndexNow placeholder file is being served");
const keyFiles = fs.readdirSync("public").filter((f) => /^[0-9a-f]{32}\.txt$/.test(f));
if (!keyFiles.length) fail("missing real IndexNow key file in public/");
// IndexNow verifies ownership by fetching the key file: its body must be
// exactly the key (the filename stem), not merely a hex-named file.
for (const f of keyFiles)
  if (read(`public/${f}`).trim() !== f.slice(0, -4)) fail(`IndexNow key file public/${f} body does not equal its key`);
const headers = readCode("public/_headers");
for (const h of ["X-Content-Type-Options", "Cache-Control"]) if (!headers.includes(h)) fail(`_headers missing ${h}`);


// PageSpeed final pass 2026-12-17 guards (meta cap, hreflang reciprocity,
// table scope, source-map decision). Each fails the build on regression.
if (!base.includes("const metaDesc =")) fail("Base.astro missing 160-char meta description cap");
if (!base.includes('name="description" content={metaDesc}')) fail("meta description not using capped metaDesc");
if (!base.includes('property="og:description" content={metaDesc}')) fail("og:description not using capped metaDesc");
// Hub pages generated per build-set language exist across BOTH hosts, so
// their hreflang cluster must list ALL_LANGS; LANG_CODES (build set only)
// breaks reciprocity between the two hosts.
for (const f of ["src/pages/[lang]/currencies.astro", "src/pages/[lang]/developers.astro", "src/pages/[lang]/forecast/gold.astro", "src/pages/[lang]/my-gold.astro", "src/pages/[lang]/news.astro", "src/pages/[lang]/p/index.astro"]) {
  const src = read(f);
  if (!src.includes("ALL_LANGS.map")) fail(`${f} hreflang alternates must use ALL_LANGS (reciprocity across hosts)`);
  if (/alternates = \[\.\.\.LANG_CODES\.map/.test(src)) fail(`${f} hreflang alternates regressed to LANG_CODES`);
}
// City pages: full cluster incl. en, absolute on the world host, x-default.
for (const f of ["src/pages/[lang]/[country]/cities/index.astro", "src/pages/[lang]/[country]/cities/[city].astro"]) {
  const src = read(f);
  if (!src.includes("HOST_BASE.world + url(")) fail(`${f} city alternates must be absolute world-host URLs`);
  if (!src.includes('"x-default"')) fail(`${f} city alternates missing x-default`);
  if (src.includes('hostOf(l) === "world"')) fail(`${f} city alternates regressed to world-languages-only (breaks en self-reference)`);
}
// Root/404/manifest descriptions are static strings: cap them at 160 chars.
for (const f of ["src/pages/index.astro", "src/pages/404.astro"]) {
  for (const m of read(f).matchAll(/name="description" content="([^"]*)"|property="og:description" content="([^"]*)"/g))
    if ((m[1] ?? m[2]).length > 160) fail(`${f} static description exceeds 160 chars`);
}
try {
  const man = JSON.parse(read("public/manifest.webmanifest"));
  if ((man.description ?? "").length > 160) fail("manifest description exceeds 160 chars");
  if (man.background_color !== man.theme_color) fail("manifest background_color must match theme_color");
} catch { fail("manifest.webmanifest is not valid JSON"); }
// No public source maps (20,000-file cap + source exposure); the
// valid-source-maps diagnostic failure is accepted deliberately.
if (!read("astro.config.mjs").includes("sourcemap: false")) fail("astro.config.mjs must keep sourcemap: false explicit");
// Every table header cell carries scope (col/row) — td-has-header audit.
const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(`${dir}/${e.name}`) : [`${dir}/${e.name}`]);
for (const f of walk("src").filter((f) => /\.(astro|ts)$/.test(f)))
  for (const m of read(f).matchAll(/<th(?=[\s>])[^>]*>/g))
    if (!/\bscope=/.test(m[0])) fail(`${f} table header without scope: ${m[0].slice(0, 60)}`);

console.log(bad ? `check-seo: ${bad} problem(s)` : "check-seo: OK");
process.exit(bad ? 1 : 0);
