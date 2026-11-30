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
  ["JSON-LD hook", "application/ld+json"], ["html lang", "lang={bcpOf(lang)}"],
  ["html dir", "dir={dirOf(lang)}"],
  ["google verification placeholder", "google-site-verification"],
  ["bing verification placeholder", "msvalidate.01"],
  ["yandex verification placeholder", "yandex-verification"],
  ["baidu verification placeholder", "baidu-site-verification"],
  ["naver verification placeholder", "naver-site-verification"],
]) if (!base.includes(needle)) fail(`Base.astro missing ${label}`);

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
const hasIndexNow = fs.readdirSync("public").some((f) => /^[0-9a-f]{32}\.txt$/.test(f)) || fs.existsSync("public/indexnow-placeholder.txt");
if (!hasIndexNow) fail("missing IndexNow key file");
const headers = read("public/_headers");
for (const h of ["X-Content-Type-Options", "Cache-Control"]) if (!headers.includes(h)) fail(`_headers missing ${h}`);

console.log(bad ? `check-seo: ${bad} problem(s)` : "check-seo: OK");
process.exit(bad ? 1 : 0);
