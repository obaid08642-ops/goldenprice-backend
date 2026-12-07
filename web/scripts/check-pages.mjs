// Page-quality census gate (Master Plan §14.1): validates every HTML page
// in the built dist — the render-level checks the source-level check-seo
// cannot make. Fails when a content page has: a missing/empty <title>, a
// duplicate <title> shared with another page, an <h1> count other than 1,
// a missing meta description, a missing canonical, a canonical that is not
// an absolute https URL, a canonical that does not point at the page itself
// (self-referencing rule, §1.6/§3.2), or a noindex conflict (a page that is
// both noindex and listed in a sitemap). Also fails on sitemap
// inconsistencies: a sitemap URL with no file in dist, and an indexable
// content page missing from every sitemap.
// Redirect stubs (meta refresh) and the 404 page are a separate class: they
// are exempt from the content rules but must NOT appear in any sitemap.
// JSON-LD validity is check-schema's job (§6.4); internal-link targets are
// check-links' job (§14.1). Usage (from web/): node scripts/check-pages.mjs [distDir]
import fs from "node:fs";
import path from "node:path";

const DIST = process.argv[2] || "dist";
const errs = [];
const fail = (page, msg) => { if (errs.length < 400) errs.push(`${page}: ${msg}`); };

if (!fs.existsSync(DIST)) { console.log(`check-pages: no dist at ${DIST} — build first`); process.exit(1); }

function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else if (e.name.endsWith(".html")) out.push(p);
  }
  return out;
}
// dist/en/eg/gold/index.html -> /en/eg/gold/ ; dist/index.html -> /
const urlOf = (file) => {
  let rel = path.relative(DIST, file).split(path.sep).join("/");
  if (rel === "index.html") return "/";
  if (rel.endsWith("/index.html")) return "/" + rel.slice(0, -"index.html".length);
  return "/" + rel;
};

// --- sitemap URLs (pathnames only; the two build sets use different hosts) ---
const sitemapUrls = new Set();
function collectSitemaps(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) collectSitemaps(p);
    else if (/^sitemap.*\.xml$/.test(e.name)) {
      const xml = fs.readFileSync(p, "utf8");
      for (const m of xml.matchAll(/<loc>([^<]+)<\/loc>/g)) {
        try { sitemapUrls.add(new URL(m[1]).pathname); } catch { fail(p, `unparseable sitemap loc: ${m[1]}`); }
      }
    }
  }
}
collectSitemaps(DIST);

const attr = (tag, name) => {
  const m = tag.match(new RegExp(`${name}\\s*=\\s*"([^"]*)"`, "i")) || tag.match(new RegExp(`${name}\\s*=\\s*'([^']*)'`, "i"));
  return m ? m[1] : null;
};

const titles = new Map();
let pages = 0, stubs = 0;
for (const file of walk(DIST)) {
  const url = urlOf(file);
  const html = fs.readFileSync(file, "utf8");
  const is404 = url === "/404.html" || url.endsWith("/404.html");
  const isStub = /http-equiv\s*=\s*"refresh"/i.test(html);
  if (is404 || isStub) {
    stubs++;
    if (sitemapUrls.has(url)) fail(url, "redirect/404 page is listed in a sitemap");
    continue;
  }
  pages++;
  const titleM = html.match(/<title>([\s\S]*?)<\/title>/i);
  const title = titleM ? titleM[1].replace(/\s+/g, " ").trim() : "";
  if (!title) fail(url, "missing or empty <title>");
  else {
    if (titles.has(title)) fail(url, `duplicate <title> also used by ${titles.get(title)}: "${title.slice(0, 80)}"`);
    else titles.set(title, url);
  }
  const h1s = (html.match(/<h1[\s>]/gi) || []).length;
  if (h1s !== 1) fail(url, `expected exactly 1 <h1>, found ${h1s}`);
  const metaTags = html.match(/<meta\b[^>]*>/gi) || [];
  let hasDesc = false, noindex = false;
  for (const t of metaTags) {
    if ((attr(t, "name") || "").toLowerCase() === "description" && (attr(t, "content") || "").trim()) hasDesc = true;
    if ((attr(t, "name") || "").toLowerCase() === "robots" && /noindex/i.test(attr(t, "content") || "")) noindex = true;
  }
  if (!hasDesc) fail(url, "missing meta description");
  const linkTags = html.match(/<link\b[^>]*>/gi) || [];
  let canonical = null;
  for (const t of linkTags) if ((attr(t, "rel") || "").toLowerCase() === "canonical") canonical = attr(t, "href");
  if (!canonical) fail(url, "missing canonical");
  else {
    let cpath = null;
    try { const u = new URL(canonical); if (u.protocol !== "https:") fail(url, `canonical is not https: ${canonical}`); cpath = u.pathname; }
    catch { fail(url, `canonical is not an absolute URL: ${canonical}`); }
    if (cpath && cpath !== url) fail(url, `canonical points elsewhere: ${cpath}`);
  }
  if (noindex && sitemapUrls.has(url)) fail(url, "noindex page is listed in a sitemap (noindex conflict)");
  if (!noindex && !sitemapUrls.has(url)) fail(url, "indexable page is missing from every sitemap");
}
for (const u of sitemapUrls) {
  const candidates = [path.join(DIST, u), path.join(DIST, u, "index.html"), path.join(DIST, u + ".html")];
  if (!candidates.some((c) => fs.existsSync(c) && fs.statSync(c).isFile())) fail(u, "sitemap URL has no file in dist");
}

console.log(`check-pages: ${pages} content pages, ${stubs} stub/404 pages, ${sitemapUrls.size} sitemap URLs, ${titles.size} unique titles`);
if (errs.length) { console.log("FAIL\n" + errs.slice(0, 40).join("\n") + (errs.length > 40 ? `\n… and ${errs.length - 40} more` : "")); process.exit(1); }
console.log("OK");
