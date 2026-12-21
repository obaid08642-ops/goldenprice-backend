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
// content page whose canonical host is THIS build's host missing from
// every sitemap. The catalogue is one multilingual site split across
// two hosts (see src/data/languages.ts): each build also emits pages
// whose canonical lives on the OTHER host — the world build builds
// English and the en/ar-only routes for the apex, and world-only city
// pages self-canonicalise to the world host via Base's canonicalHost
// override (the only override in the codebase). A foreign-canonical
// page is absent from this build's sitemaps by design, and listing one
// would be the real host-mix defect; presence is therefore judged
// against the page's own canonical host, and the canonical host itself
// against the language registry parsed below — never against a host
// derived from the sitemaps, whose per-language files list this build's
// host by construction (the §7.2/#406 city block) and so cannot testify
// about a language's canonical host.
// Expanded census (same gate, wider field): duplicate meta descriptions
// within one language fail (cross-language twins are warnings, same
// policy as titles); a canonical whose host is not the canonical host
// the language registry assigns to the page's language (city pages:
// the world host, per the canonicalHost override) fails (host-mix
// defect class); a language sitemap mixing hosts fails;
// an <img> with no alt attribute at all fails (an explicit alt="" for
// decorative images is fine). Title length over 70 chars is a warning
// count only. The h1-count and empty-title/empty-description rules
// above already cover those defect classes at full strength.
// Redirect stubs (meta refresh) and the 404 page are a separate class: they
// are exempt from the content rules but must NOT appear in any sitemap.
// JSON-LD validity is check-schema's job (§6.4); internal-link targets are
// check-links' job (§14.1). One named exception (audit 2026-12-21): the
// all-language long-tail index /<lang>/p/ carried no page-owned JSON-LD at
// all (its tail flag also suppresses the layout Organization/WebSite
// nodes), so this census pins its WebPage/BreadcrumbList/ItemList
// presence, WebPage name = <title>, and every site-host URL inside those
// nodes on the page's canonical origin — the same canonical-host rule the
// census already enforces for the canonical link itself. Second named
// exception (audit 2026-12-21): the crypto/currencies/forecast/news
// families were the last all-language families whose WebPage identity
// node declared no inLanguage (and forecast's Dataset neither), while
// every sibling family declares inLanguage: lang — the raw language
// code the hreflang cluster and <html lang> carry. This census pins
// exactly one WebPage with inLanguage = the URL language and url =
// canonical on those four families, plus the Dataset language where
// the family carries one (currencies/forecast; crypto deliberately
// carries no Dataset and news none either).
// Third named exception (audit 2026-12-21): .tbl wrappers scroll
// sideways on narrow screens (overflow-x:auto in global.css) but were
// plain unfocusable <div>s, and most renderer tables contain no link
// or control — a keyboard-only visitor could not scroll off-screen
// columns into view (axe scrollable-region-focusable). lib/render.ts
// (tblRegion) and MandiTable now emit every such wrapper as a labelled
// focusable region. This census pins the tables only those renderers
// emit — table.ptbl / table.mk must sit immediately inside a
// tabindex="0" role="region" wrapper with a non-empty aria-label, as
// must the mandi table when its snapshot renders — and any .tbl that
// claims role="region" or a tabindex must carry the full trio, so a
// half-applied region fails instead of passing silently. Plain .tbl
// wrappers from page templates outside those renderers are not pinned
// here (their fix belongs to their own templates); the census line
// reports how many labelled regions were seen.
// Usage (from web/): node scripts/check-pages.mjs [distDir]
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const DIST = process.argv[2] || "dist";
const errs = [];
const fail = (page, msg) => { if (errs.length < 400) errs.push(`${page}: ${msg}`); };

if (!fs.existsSync(DIST)) { console.log(`check-pages: no dist at ${DIST} — build first`); process.exit(1); }

// --- language registry: the canonical host of every language ---
// The single source of truth is src/data/languages.ts: each language
// carries a fixed canonical `host` ("main" | "world") in the language
// tables, and HOST_BASE maps the two host keys to hostnames. Both are
// parsed out of the source so this gate enforces the registry itself
// and cannot drift from it. The build chain always runs inside the
// repo checkout; if the registry cannot be read, fail loudly rather
// than let the canonical-host gate pass silently.
const REGISTRY = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "src", "data", "languages.ts");
const hostBase = {}; // "main" | "world" -> hostname
const langHost = new Map(); // language code -> canonical hostname
try {
  const src = fs.readFileSync(REGISTRY, "utf8");
  const hb = src.match(/HOST_BASE[^=]*=\s*\{\s*main:\s*"https:\/\/([^"/]+)",\s*world:\s*"https:\/\/([^"/]+)"/);
  if (!hb) throw new Error("HOST_BASE not parsed");
  hostBase.main = hb[1]; hostBase.world = hb[2];
  for (const m of src.matchAll(/\{\s*code:\s*"([a-z-]+)",[^}]*?host:\s*"(main|world)"/g)) {
    const host = hostBase[m[2]];
    if (langHost.has(m[1]) && langHost.get(m[1]) !== host) throw new Error(`language "${m[1]}" is assigned to two hosts`);
    langHost.set(m[1], host);
  }
  if (!langHost.size) throw new Error("no language entries parsed");
} catch (e) {
  console.log(`check-pages: cannot read the language registry (${e.message}) — run from the repo checkout`);
  process.exit(1);
}
// City pages are the one class that overrides its language's canonical
// host: the two city routes pass canonicalHost="world" to Base (they
// exist only in the world build), so their expected host is the world
// host whatever their language's registry host is.
const isCityPath = (url) => /^\/[^/]+\/[^/]+\/cities(\/|$)/.test(url);
const expectedHostOf = (url) => isCityPath(url) ? hostBase.world : langHost.get(langOf(url));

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
const fileHosts = new Map(); // child sitemap filename -> Set of hosts its <loc>s use
function collectSitemaps(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) collectSitemaps(p);
    else if (/^sitemap.*\.xml$/.test(e.name)) {
      const xml = fs.readFileSync(p, "utf8");
      const childM = e.name.match(/^sitemap-.+\.xml$/);
      for (const m of xml.matchAll(/<loc>([^<]+)<\/loc>/g)) {
        try {
          const u = new URL(m[1]);
          sitemapUrls.add(u.pathname);
          sitemapHosts.add(u.host);
          if (childM) {
            if (!fileHosts.has(e.name)) fileHosts.set(e.name, new Set());
            fileHosts.get(e.name).add(u.host);
          }
        } catch { fail(p, `unparseable sitemap loc: ${m[1]}`); }
      }
    }
  }
}
collectSitemaps(DIST);
for (const [file, hosts] of fileHosts) {
  if (hosts.size > 1) fail(file, `sitemap child mixes hosts: ${[...hosts].join(", ")}`);
}
// Every <loc> in a build's per-language sitemaps sits on this build's
// own host by construction (own-host sections plus the world build's
// city block), so their union also names the build host — the
// reference for the sitemap-presence rule below. (The sitemap INDEX is
// a pointer file built from the deployment's SITE base, not a page
// census, so it plays no part here.) A per-language census spanning
// two hosts (or none) is itself a host-mix defect.
const langLocHosts = new Set([...fileHosts.values()].flatMap((s) => [...s]));
if (langLocHosts.size !== 1) fail("sitemaps", `sitemap child <loc>s span ${langLocHosts.size} hosts (${[...langLocHosts].join(", ") || "none"}) — one build's sitemap children must use exactly one host`);
const buildHost = langLocHosts.size === 1 ? [...langLocHosts][0] : null;

const attr = (tag, name) => {
  // (?<![-\w]) so data-name=/data-rel=/data-href= never satisfy name/rel/href.
  const m = tag.match(new RegExp(`(?<![-\\w])${name}\\s*=\\s*"([^"]*)"`, "i")) || tag.match(new RegExp(`(?<![-\\w])${name}\\s*=\\s*'([^']*)'`, "i"));
  return m ? m[1] : null;
};

const titles = new Map();       // same-language registry: "lang\ntitle" -> first url
const titlesGlobal = new Map(); // title -> first url, any language
const descs = new Map();        // same-language registry: "lang\ndescription" -> first url
const descsGlobal = new Map();  // description -> first url, any language
let crossLangDups = 0, crossLangDescDups = 0, longTitles = 0, noindexPages = 0;
const langOf = (url) => url.split("/").filter(Boolean)[0] || "";
let pages = 0, stubs = 0, pIndexPages = 0, tblRegions = 0, pinnedTables = 0, mandiRegions = 0;
const inLangPages = { crypto: 0, currencies: 0, news: 0, "forecast/gold": 0 };
for (const file of walk(DIST)) {
  const url = urlOf(file);
  const html = fs.readFileSync(file, "utf8");
  // Best Practices 2026-12-19 (doctype quirks): every emitted document,
  // stubs and 404 included, must open with the standards doctype as its
  // very first bytes — anything before it flips quirks mode.
  if (!/^<!doctype html>/i.test(html)) fail(url, "document does not start with <!doctype html> (quirks mode)");
  // 2026-12-19 live defect: "{{/* comment */}}" in a template is an Astro
  // expression interpolating an empty object literal, so every Base page
  // rendered the literal text "[object Object]" (4x, incl. before the
  // Cloudflare beacon). No rendered page may ever contain it — checked on
  // every HTML file, stubs and 404 included, before the stub exemption.
  // Script/style bodies are stripped first: the news pages' inline script
  // legitimately mentions the string in a code comment (49 pages), and
  // only visible markup/attribute text is the defect.
  const visibleHtml = html.replace(/<script\b[\s\S]*?<\/script>/gi, "").replace(/<style\b[\s\S]*?<\/style>/gi, "");
  const objectLeaks = visibleHtml.split("[object Object]").length - 1;
  if (objectLeaks) fail(url, `rendered "[object Object]" x${objectLeaks} (template expression interpolated an object — check for "{{/*" comments)`);
  const is404 = url === "/404.html" || url.endsWith("/404.html");
  const isStub = /http-equiv\s*=\s*["']\s*refresh\s*["']/i.test(html);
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
    if (attr(t, "alt") === null) fail(url, `<img> without alt attribute: ${t.slice(0, 80)}`);
  }
  // Scrollable table regions (header note): a .tbl claiming to be a
  // region must be the full labelled focusable trio; the renderer-only
  // table classes (ptbl/mk) and the mandi table must sit inside one.
  const checkTblRegion = (tag, what) => {
    if (attr(tag, "tabindex") !== "0") fail(url, `${what} scrollable table region is not keyboard-focusable (tabindex="0" missing): ${tag.slice(0, 100)}`);
    if ((attr(tag, "role") || "").toLowerCase() !== "region") fail(url, `${what} scrollable table region lacks role="region": ${tag.slice(0, 100)}`);
    if (!(attr(tag, "aria-label") || "").trim()) fail(url, `${what} scrollable table region has no aria-label: ${tag.slice(0, 100)}`);
  };
  for (const m of visibleHtml.matchAll(/<div\b[^>]*>/gi)) {
    const tag = m[0];
    if (!((attr(tag, "class") || "").split(/\s+/).includes("tbl"))) continue;
    if ((attr(tag, "role") || "").toLowerCase() === "region" || attr(tag, "tabindex") !== null) {
      tblRegions++;
      checkTblRegion(tag, ".tbl");
    }
  }
  for (const m of visibleHtml.matchAll(/<div\b([^>]*)>\s*<table\b[^>]*\bclass="(ptbl|mk)"/gi)) {
    pinnedTables++;
    checkTblRegion(`<div${m[1]}>`, `table.${m[2]}`);
  }
  const mandiM = visibleHtml.match(/<section\b[^>]*\bid="mandi"[\s>][\s\S]*?<div\b([^>]*)>\s*<table\b/i);
  if (mandiM) { mandiRegions++; checkTblRegion(`<div${mandiM[1]}>`, "mandi"); }
  const metaTags = html.match(/<meta\b[^>]*>/gi) || [];
  let hasDesc = false, noindex = false, desc = "";
  for (const t of metaTags) {
    if ((attr(t, "name") || "").toLowerCase() === "description" && (attr(t, "content") || "").trim()) { hasDesc = true; desc = attr(t, "content").replace(/\s+/g, " ").trim(); }
    if ((attr(t, "name") || "").toLowerCase() === "robots" && /noindex/i.test(attr(t, "content") || "")) noindex = true;
  }
  if (noindex) noindexPages++;
  let pageCanonicalHost = null, pageCanonical = null;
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
    let canonical = null, canonicalCount = 0;
    for (const t of linkTags) if ((attr(t, "rel") || "").toLowerCase().split(/\s+/).includes("canonical")) { canonical = attr(t, "href"); canonicalCount++; }
    if (canonicalCount > 1) fail(url, `${canonicalCount} canonical links (exactly one allowed)`);
    if (!canonical) fail(url, "missing canonical");
    else {
      let cpath = null, chost = null;
      try { const u = new URL(canonical); if (u.protocol !== "https:") fail(url, `canonical is not https: ${canonical}`); cpath = u.pathname; chost = u.host; }
      catch { fail(url, `canonical is not an absolute URL: ${canonical}`); }
      if (cpath && cpath !== url) fail(url, `canonical points elsewhere: ${cpath}`);
      if (chost) {
        pageCanonicalHost = chost;
        pageCanonical = canonical;
        const expected = expectedHostOf(url);
        if (expected && chost !== expected) fail(url, `canonical host ${chost} is not the registry canonical host of "${langOf(url)}" (${expected})`);
      }
    }
  }
  if (noindex && sitemapUrls.has(url)) fail(url, "noindex page is listed in a sitemap (noindex conflict)");
  // Long-tail index JSON-LD pin (header note): /<lang>/p/ in every
  // language must carry exactly one page-owned WebPage, BreadcrumbList
  // and ItemList; the WebPage name is the page <title>, its url and the
  // breadcrumb's last item are the canonical URL itself, the ItemList
  // enumerates the tail assets' /<lang>/p/<slug>/ pages in order with a
  // truthful numberOfItems, and no site-host URL inside the three nodes
  // may sit on the sister host (English is built on both hosts but
  // canonicalises to the apex; world languages canonicalise to world).
  // No aggregateRating may appear — none is collected, so any would be
  // invented.
  if (!noindex && /^\/[^/]+\/p\/$/.test(url)) {
    pIndexPages++;
    const lang = langOf(url);
    const nodes = [];
    for (const m of html.matchAll(/<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
      try {
        const parsed = JSON.parse(m[1]);
        for (const n of Array.isArray(parsed) ? parsed : [parsed]) {
          if (n && Array.isArray(n["@graph"])) nodes.push(...n["@graph"]);
          else if (n) nodes.push(n);
        }
      } catch { fail(url, "unparseable JSON-LD block on long-tail index"); }
    }
    const ofType = (type) => nodes.filter((n) => n["@type"] === type);
    const decode = (s) => String(s ?? "").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/\s+/g, " ").trim();
    const siteHosts = new Set(Object.values(hostBase));
    const walkNode = (v, type) => {
      if (typeof v === "string") {
        let u = null;
        try { u = new URL(v); } catch { /* not a URL string */ }
        if (u && siteHosts.has(u.host) && pageCanonicalHost && u.host !== pageCanonicalHost)
          fail(url, `${type} JSON-LD URL on wrong host ${u.host} (canonical host ${pageCanonicalHost}): ${v}`);
      } else if (Array.isArray(v)) v.forEach((x) => walkNode(x, type));
      else if (v && typeof v === "object") {
        if ("aggregateRating" in v) fail(url, `${type} JSON-LD carries aggregateRating (none is collected — invented rating)`);
        Object.values(v).forEach((x) => walkNode(x, type));
      }
    };
    for (const type of ["WebPage", "BreadcrumbList", "ItemList"]) {
      const found = ofType(type);
      if (found.length !== 1) fail(url, `long-tail index must carry exactly one ${type} JSON-LD node, found ${found.length}`);
      found.forEach((n) => walkNode(n, type));
    }
    const [webPage] = ofType("WebPage");
    if (webPage) {
      if (pageCanonical && webPage.url !== pageCanonical) fail(url, `WebPage JSON-LD url ${webPage.url} != canonical ${pageCanonical}`);
      if (decode(webPage.name) !== decode(title)) fail(url, `WebPage JSON-LD name "${decode(webPage.name).slice(0, 80)}" != page title "${decode(title).slice(0, 80)}"`);
    }
    const [crumbs] = ofType("BreadcrumbList");
    if (crumbs) {
      const els = Array.isArray(crumbs.itemListElement) ? crumbs.itemListElement : [];
      if (els.length < 2) fail(url, `BreadcrumbList JSON-LD has ${els.length} items (expected home + index)`);
      els.forEach((el, i) => { if (el?.position !== i + 1) fail(url, `BreadcrumbList item ${i} position is ${el?.position}, expected ${i + 1}`); });
      const last = els[els.length - 1];
      if (pageCanonical && last && last.item !== pageCanonical) fail(url, `BreadcrumbList last item ${last.item} != canonical ${pageCanonical}`);
      const first = els[0];
      if (first) {
        let firstPath = null;
        try { firstPath = new URL(first.item).pathname; } catch { /* walkNode/host rules already report shape */ }
        if (firstPath !== `/${lang}/`) fail(url, `BreadcrumbList first item ${first.item} is not the language home /${lang}/`);
      }
    }
    const [itemList] = ofType("ItemList");
    if (itemList) {
      const els = Array.isArray(itemList.itemListElement) ? itemList.itemListElement : [];
      if (!els.length) fail(url, "ItemList JSON-LD enumerates no tail assets");
      if (itemList.numberOfItems !== els.length) fail(url, `ItemList numberOfItems ${itemList.numberOfItems} != ${els.length} enumerated items`);
      const seenUrls = new Set();
      els.forEach((el, i) => {
        if (el?.position !== i + 1) fail(url, `ItemList item ${i} position is ${el?.position}, expected ${i + 1}`);
        if (!decode(el?.name)) fail(url, `ItemList item ${i + 1} has no name`);
        let u = null;
        try { u = new URL(el?.url); } catch { fail(url, `ItemList item ${i + 1} url is not absolute: ${el?.url}`); }
        if (u) {
          if (!new RegExp(`^/${lang}/p/[^/]+/$`).test(u.pathname)) fail(url, `ItemList item ${i + 1} url path ${u.pathname} is not a /${lang}/p/<slug>/ tail page`);
          if (seenUrls.has(u.href)) fail(url, `ItemList repeats ${u.href}`);
          seenUrls.add(u.href);
        }
      });
    }
  }

  // inLanguage pin (header note): crypto/currencies/news/forecast-gold
  // in every language must carry exactly one WebPage node declaring
  // inLanguage = the URL language (the raw code hreflang/<html lang>
  // carry) with url = canonical; Dataset nodes (currencies/forecast
  // exactly one, crypto/news none by design) must declare the same
  // language. No aggregateRating — none is collected.
  const inLangFam = !noindex && (url.match(/^\/[^/]+\/(crypto|currencies|news)\/$/)?.[1]
    || (/^\/[^/]+\/forecast\/gold\/$/.test(url) ? "forecast/gold" : null));
  if (inLangFam) {
    inLangPages[inLangFam]++;
    const lang = langOf(url);
    const nodes = [];
    for (const m of html.matchAll(/<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
      try {
        const parsed = JSON.parse(m[1]);
        for (const n of Array.isArray(parsed) ? parsed : [parsed]) {
          if (n && Array.isArray(n["@graph"])) nodes.push(...n["@graph"]);
          else if (n) nodes.push(n);
        }
      } catch { fail(url, `unparseable JSON-LD block on ${inLangFam} page`); }
    }
    const webPages = nodes.filter((n) => n["@type"] === "WebPage");
    if (webPages.length !== 1) fail(url, `${inLangFam} page must carry exactly one WebPage JSON-LD node, found ${webPages.length}`);
    for (const n of webPages) {
      if (n.inLanguage !== lang) fail(url, `WebPage JSON-LD inLanguage ${JSON.stringify(n.inLanguage)} != page language "${lang}"`);
      if (pageCanonical && n.url !== pageCanonical) fail(url, `WebPage JSON-LD url ${n.url} != canonical ${pageCanonical}`);
      if ("aggregateRating" in n) fail(url, "WebPage JSON-LD carries aggregateRating (none is collected — invented rating)");
    }
    const faqs = nodes.filter((n) => n["@type"] === "FAQPage");
    const wantFaqs = inLangFam === "forecast/gold" ? 1 : 0;
    if (faqs.length !== wantFaqs) fail(url, `${inLangFam} page must carry exactly ${wantFaqs} FAQPage JSON-LD node(s), found ${faqs.length}`);
    for (const n of faqs) {
      if (n.inLanguage !== lang) fail(url, `FAQPage JSON-LD inLanguage ${JSON.stringify(n.inLanguage)} != page language "${lang}"`);
      if ("aggregateRating" in n) fail(url, "FAQPage JSON-LD carries aggregateRating (none is collected — invented rating)");
    }
    const datasets = nodes.filter((n) => n["@type"] === "Dataset");
    const wantDatasets = inLangFam === "currencies" || inLangFam === "forecast/gold" ? 1 : 0;
    if (datasets.length !== wantDatasets) fail(url, `${inLangFam} page must carry exactly ${wantDatasets} Dataset JSON-LD node(s), found ${datasets.length}`);
    for (const n of datasets) {
      if (n.inLanguage !== lang) fail(url, `Dataset JSON-LD inLanguage ${JSON.stringify(n.inLanguage)} != page language "${lang}"`);
      if ("aggregateRating" in n) fail(url, "Dataset JSON-LD carries aggregateRating (none is collected — invented rating)");
    }
  }
  if (!noindex) {
    if (pageCanonicalHost && buildHost && pageCanonicalHost !== buildHost) {
      // Foreign-canonical page: its canonical lives on the other host,
      // so it is absent from this build's sitemaps by design — but
      // being listed here would hand this host's sitemap a URL whose
      // canonical belongs elsewhere (the real host-mix defect).
      if (sitemapUrls.has(url)) fail(url, `page canonicalises to ${pageCanonicalHost} but is listed in this build's sitemap (host mix)`);
    } else if (!sitemapUrls.has(url)) fail(url, "indexable page is missing from every sitemap");
  }
}
for (const u of sitemapUrls) {
  const candidates = [path.join(DIST, u), path.join(DIST, u, "index.html"), path.join(DIST, u + ".html")];
  if (!candidates.some((c) => fs.existsSync(c) && fs.statSync(c).isFile())) fail(u, "sitemap URL has no file in dist");
}

// Root no-JS fallback: the meta-refresh target must be the absolute
// canonical URL, never a root-relative path. The same shell ships on both
// hosts and en is a main-host language, so url=/en/us/ on the world build
// is a 301 handover chain — the exact chain the root canonical fix
// removed, left behind in the noscript refresh.
{
  const rootFile = path.join(DIST, "index.html");
  if (!fs.existsSync(rootFile)) fail("/", "root index.html missing from dist");
  else {
    const rootHtml = fs.readFileSync(rootFile, "utf8");
    const refresh = rootHtml.match(/http-equiv=["']refresh["'][^>]*content=["'][^"']*url=([^"']+)["']/i)
      || rootHtml.match(/content=["'][^"']*url=([^"']+)["'][^>]*http-equiv=["']refresh["']/i);
    const canonical = rootHtml.match(/rel=["']canonical["'][^>]*href=["']([^"']+)["']/i);
    if (!refresh) fail("/", "root noscript meta refresh missing");
    else if (!/^https:\/\//i.test(refresh[1].trim()))
      fail("/", `root meta refresh target is not absolute: ${refresh[1].trim()} (host-shared shell — relative target chains through the sister host)`);
    else if (canonical && refresh[1].trim() !== canonical[1].trim())
      fail("/", `root meta refresh target ${refresh[1].trim()} != canonical ${canonical[1].trim()}`);
  }
}

if (!pages) { console.log("check-pages: no content pages found — gate not exercised"); process.exit(1); } // 0320: empty dist passed OK
// Both builds emit /<lang>/p/ (English on both, plus each build's own
// languages), so a dist with none means the route vanished or the census
// pointed at the wrong tree — never let the pin above pass vacuously.
if (!pIndexPages) fail("sitemaps", "no /<lang>/p/ long-tail index page found in dist — JSON-LD pin not exercised");
// Both builds emit crypto/currencies/news/forecast-gold in every build
// language (English on both), so a dist missing a family means the
// route vanished or the census pointed at the wrong tree — never let
// the inLanguage pin above pass vacuously for that family.
for (const [fam, n] of Object.entries(inLangPages))
  if (!n) fail("sitemaps", `no /<lang>/${fam}/ page found in dist — inLanguage pin not exercised`);
// Both builds emit gold/markets pages carrying table.ptbl/table.mk, so a
// dist with none means those renderers vanished or the census pointed at
// the wrong tree — never let the scrollable-region pin pass vacuously.
// (The mandi table renders only with a fresh snapshot, so its count is
// reported, not floored.)
if (!pinnedTables) fail("sitemaps", "no table.ptbl/table.mk found in dist — scrollable-region pin not exercised");
console.log(`check-pages: ${pages} content pages, ${stubs} stub/404 pages, ${sitemapUrls.size} sitemap URLs, ${titlesGlobal.size} unique titles, ${crossLangDups} cross-language duplicate titles (warning only), ${crossLangDescDups} cross-language duplicate descriptions (warning only), ${longTitles} titles over 70 chars (warning only), ${noindexPages} noindex utility pages, ${pIndexPages} long-tail index pages with pinned JSON-LD, inLanguage-pinned pages ${Object.entries(inLangPages).map(([f, n]) => `${f}=${n}`).join(" ")}, ${tblRegions} labelled scrollable table regions (${pinnedTables} pinned ptbl/mk tables, ${mandiRegions} mandi)`);
if (errs.length) { console.log("FAIL\n" + errs.slice(0, 40).join("\n") + (errs.length > 40 ? `\n… and ${errs.length - 40} more` : "")); process.exit(1); }
console.log("OK");
