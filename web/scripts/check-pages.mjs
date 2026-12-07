// Page-quality census gate (Master Plan §14.1): validates every HTML page
// in the built dist — the render-level checks the source-level check-seo
// cannot make. Fails when a content page has: a missing/empty <title>, a
// duplicate <title> shared with another page IN THE SAME LANGUAGE (the
// real defect class; identical titles across different languages are
// usually the correct translation or a cognate — "Kontakt", "Contact",
// Malay≈Indonesian legal terms — and are reported as a warning count
// only), an <h1> count other than 1, a missing meta description, a
// missing canonical, a canonical that is not an absolute https URL, a
// canonical that does not point at the page itself (self-referencing
// rule, §1.6/§3.2), or a noindex conflict (a page that is both noindex
// and listed in a sitemap). Pages carrying a noindex robots meta
// (utility pages such as the offline fallback) are exempt from the meta
// description, canonical and sitemap-presence requirements — they must
// stay OUT of every sitemap instead. Also fails on sitemap
// inconsistencies: a sitemap URL with no file in dist, and an indexable
// content page missing from every sitemap.
// Expanded census (same gate, wider field): duplicate meta descriptions
// within one language fail (cross-language twins are warnings, same
// policy as titles); a canonical whose host is not the canonical host
// of the page's language — the host that language's own sitemap uses —
// fails (host-mix defect class); a language sitemap mixing hosts fails;
// an <img> with no alt attribute at all fails (an explicit alt="" for
// decorative images is fine). Title length over 70 chars is a warning
// count only. The h1-count and empty-title/empty-description rules
// above already cover those defect classes at full strength.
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
const sitemapHosts = new Set();
const langHosts = new Map(); // language code -> Set of hosts its sitemap uses
function collectSitemaps(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) collectSitemaps(p);
    else if (/^sitemap.*\.xml$/.test(e.name)) {
      const xml = fs.readFileSync(p, "utf8");
      const langM = e.name.match(/^sitemap-([a-z-]+)\.xml$/);
      for (const m of xml.matchAll(/<loc>([^<]+)<\/loc>/g)) {
        try {
          const u = new URL(m[1]);
          sitemapUrls.add(u.pathname);
          sitemapHosts.add(u.host);
          if (langM) {
            if (!langHosts.has(langM[1])) langHosts.set(langM[1], new Set());
            langHosts.get(langM[1]).add(u.host);
          }
        } catch { fail(p, `unparseable sitemap loc: ${m[1]}`); }
      }
    }
  }
}
collectSitemaps(DIST);
for (const [lang, hosts] of langHosts) {
  if (hosts.size > 1) fail(`sitemap-${lang}.xml`, `language sitemap mixes hosts: ${[...hosts].join(", ")}`);
}

const attr = (tag, name) => {
  const m = tag.match(new RegExp(`${name}\\s*=\\s*"([^"]*)"`, "i")) || tag.match(new RegExp(`${name}\\s*=\\s*'([^']*)'`, "i"));
  return m ? m[1] : null;
};

const titles = new Map();       // same-language registry: "lang\ntitle" -> first url
const titlesGlobal = new Map(); // title -> first url, any language
const descs = new Map();        // same-language registry: "lang\ndescription" -> first url
const descsGlobal = new Map();  // description -> first url, any language
let crossLangDups = 0, crossLangDescDups = 0, longTitles = 0, noindexPages = 0;
const langOf = (url) => url.split("/").filter(Boolean)[0] || "";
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
    if (title.length > 70) longTitles++;
    const key = langOf(url) + "\n" + title;
    if (titles.has(key)) fail(url, `duplicate <title> also used by ${titles.get(key)}: "${title.slice(0, 80)}"`);
    else {
      titles.set(key, url);
      if (titlesGlobal.has(title)) crossLangDups++;
      else titlesGlobal.set(title, url);
    }
  }
  const h1s = (html.match(/<h1[\s>]/gi) || []).length;
  if (h1s !== 1) fail(url, `expected exactly 1 <h1>, found ${h1s}`);
  for (const t of html.match(/<img\b[^>]*>/gi) || []) {
    if (!/\balt\s*=/i.test(t)) fail(url, `<img> without alt attribute: ${t.slice(0, 80)}`);
  }
  const metaTags = html.match(/<meta\b[^>]*>/gi) || [];
  let hasDesc = false, noindex = false, desc = "";
  for (const t of metaTags) {
    if ((attr(t, "name") || "").toLowerCase() === "description" && (attr(t, "content") || "").trim()) { hasDesc = true; desc = attr(t, "content").replace(/\s+/g, " ").trim(); }
    if ((attr(t, "name") || "").toLowerCase() === "robots" && /noindex/i.test(attr(t, "content") || "")) noindex = true;
  }
  if (noindex) noindexPages++;
  if (!noindex) {
    if (!hasDesc) fail(url, "missing meta description");
    else {
      const dkey = langOf(url) + "\n" + desc;
      if (descs.has(dkey)) fail(url, `duplicate meta description also used by ${descs.get(dkey)}: "${desc.slice(0, 80)}"`);
      else {
        descs.set(dkey, url);
        if (descsGlobal.has(desc)) crossLangDescDups++;
        else descsGlobal.set(desc, url);
      }
    }
    const linkTags = html.match(/<link\b[^>]*>/gi) || [];
    let canonical = null;
    for (const t of linkTags) if ((attr(t, "rel") || "").toLowerCase() === "canonical") canonical = attr(t, "href");
    if (!canonical) fail(url, "missing canonical");
    else {
      let cpath = null, chost = null;
      try { const u = new URL(canonical); if (u.protocol !== "https:") fail(url, `canonical is not https: ${canonical}`); cpath = u.pathname; chost = u.host; }
      catch { fail(url, `canonical is not an absolute URL: ${canonical}`); }
      if (cpath && cpath !== url) fail(url, `canonical points elsewhere: ${cpath}`);
      if (chost) {
        const langHostsForPage = langHosts.get(langOf(url));
        const expected = langHostsForPage && langHostsForPage.size === 1 ? [...langHostsForPage][0]
          : sitemapHosts.size === 1 ? [...sitemapHosts][0] : null;
        if (expected && chost !== expected) fail(url, `canonical host ${chost} is not this language's canonical host (${expected})`);
      }
    }
  }
  if (noindex && sitemapUrls.has(url)) fail(url, "noindex page is listed in a sitemap (noindex conflict)");
  if (!noindex && !sitemapUrls.has(url)) fail(url, "indexable page is missing from every sitemap");
}
for (const u of sitemapUrls) {
  const candidates = [path.join(DIST, u), path.join(DIST, u, "index.html"), path.join(DIST, u + ".html")];
  if (!candidates.some((c) => fs.existsSync(c) && fs.statSync(c).isFile())) fail(u, "sitemap URL has no file in dist");
}

console.log(`check-pages: ${pages} content pages, ${stubs} stub/404 pages, ${sitemapUrls.size} sitemap URLs, ${titlesGlobal.size} unique titles, ${crossLangDups} cross-language duplicate titles (warning only), ${crossLangDescDups} cross-language duplicate descriptions (warning only), ${longTitles} titles over 70 chars (warning only), ${noindexPages} noindex utility pages`);
if (errs.length) { console.log("FAIL\n" + errs.slice(0, 40).join("\n") + (errs.length > 40 ? `\n… and ${errs.length - 40} more` : "")); process.exit(1); }
console.log("OK");
