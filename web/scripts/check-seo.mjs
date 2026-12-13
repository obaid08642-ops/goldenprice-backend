// SEO surface checks (source-level): run from web/. Fails on any missing item.
// Verifies the templates/endpoints that generate the SEO surface for every page.
import fs from "node:fs";
let bad = 0;
const fail = (m) => { console.log("FAIL", m); bad++; };
const read = (p) => { try { return fs.readFileSync(p, "utf8"); } catch { return ""; } };

const base = read("src/layouts/Base.astro");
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

const asset = read("src/components/AssetPage.astro");
for (const [label, needle] of [
  ["BreadcrumbList JSON-LD", "BreadcrumbList"], ["FAQPage JSON-LD", "FAQPage"],
  ["Dataset JSON-LD", '"Dataset"'], ["direct-answer block", 'class="card ans"'],
  ["x-default alternate", '"x-default"'],
]) if (!asset.includes(needle)) fail(`AssetPage.astro missing ${label}`);

const robots = read("src/pages/robots.txt.ts");
for (const ua of ["Googlebot","Bingbot","Applebot","YandexBot","Baiduspider","Naverbot","Seznambot","DuckDuckBot","GPTBot","OAI-SearchBot","ClaudeBot","PerplexityBot","Google-Extended","CCBot"])
  if (!robots.includes(`"${ua}"`)) fail(`robots.txt.ts crawler list missing ${ua}`);
if (!robots.includes("Sitemap:")) fail("robots.txt.ts missing Sitemap line");

for (const f of ["src/pages/sitemap.xml.ts", "src/pages/sitemap-[lang].xml.ts", "src/pages/llms.txt.ts", "src/pages/llms-full.txt.ts"])
  if (!fs.existsSync(f)) fail(`missing endpoint ${f}`);
const sm = read("src/pages/sitemap-[lang].xml.ts");
if (!sm.includes("lastmod")) fail("per-language sitemap missing lastmod");
if (!sm.includes("x-default")) fail("per-language sitemap missing x-default hreflang");
// §7.2 gate: sitemap lastmod must be a data-derived content date, never the
// build date. Both sitemap endpoints derive it from the data snapshot
// (data.updated / per-item t) and neither may stamp the current date.
if (!sm.includes("data.updated")) fail("per-language sitemap lastmod is not derived from the data snapshot (§7.2)");
const smIndex = read("src/pages/sitemap.xml.ts");
if (!smIndex.includes("data.updated")) fail("sitemap index lastmod is not derived from the data snapshot (§7.2)");
for (const [f, src] of [["src/pages/sitemap-[lang].xml.ts", sm], ["src/pages/sitemap.xml.ts", smIndex]])
  if (src.includes("new Date().toISOString()")) fail(`${f} stamps the build date as lastmod (§7.2 forbids it)`);
// The real IndexNow key file ships in public/; a placeholder file must
// never be served again (no-placeholder rule, 2026-12-13 audit).
if (fs.existsSync("public/indexnow-placeholder.txt")) fail("stale IndexNow placeholder file is being served");
if (!fs.readdirSync("public").some((f) => /^[0-9a-f]{32}\.txt$/.test(f))) fail("missing real IndexNow key file in public/");
const headers = read("public/_headers");
for (const h of ["X-Content-Type-Options", "Cache-Control"]) if (!headers.includes(h)) fail(`_headers missing ${h}`);

console.log(bad ? `check-seo: ${bad} problem(s)` : "check-seo: OK");
process.exit(bad ? 1 : 0);
