// Internal-link integrity gate (Master Plan §14.1): every internal link in
// the built dist must resolve to a file in dist. Covers anchor hrefs and
// hreflang alternate hrefs (a broken alternate is a broken hreflang, §14.5).
// Cross-host links (the other build set's host, used by the language
// switchers) are external to this build and are skipped — registry-level
// consistency for them is check-wiring's job. That skip covers both
// absolute other-host URLs and root-relative paths whose first segment
// is a language the registry (src/data/languages.ts) assigns to the
// other host: the catalogue is one site split across two builds, so a
// foreign-language path's target lives in the sister build's dist,
// which this gate cannot see (the world build, e.g., carries Arabic
// fallback pages whose chrome links at Arabic paths served by the
// apex). Own-host language paths and all non-language paths must still
// resolve in this dist, at full strength. Routes served by Pages
// Functions / the API rather than static files are listed in DYNAMIC on
// purpose: extend that list when adding a Function, never silence a real
// broken link by adding its page path here.
// Usage (from web/): node scripts/check-links.mjs [distDir]
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const DIST = process.argv[2] || "dist";
const errs = [];
const fail = (page, msg) => { if (errs.length < 400) errs.push(`${page}: ${msg}`); };

if (!fs.existsSync(DIST)) { console.log(`check-links: no dist at ${DIST} — build first`); process.exit(1); }

// --- language registry: the canonical host of every language ---
// Parsed out of src/data/languages.ts exactly as in check-pages: each
// language's fixed `host` plus the HOST_BASE hostnames. If the registry
// cannot be read, fail loudly rather than guess which paths are
// cross-host.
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
  console.log(`check-links: cannot read the language registry (${e.message}) — run from the repo checkout`);
  process.exit(1);
}

// Touch-target leftovers (2026-12-21): the 48px floor lives in
// global.css, but page/component-local styles and inline styles can
// undercut it — an inline width/height beats the stylesheet rule
// outright (the chart-expand button shipped inline 44px over the
// global 48px), and local selectors the floor never names
// (.cb-trade-a, .partner-small .partner-cta, the partners badge)
// sat at 44–46px. Pin the fixed source files: no sub-48px
// width/height/min-height declaration may return to any of them.
{
  const TOUCH48_FILES = [
    "src/components/AssetPage.astro",
    "src/components/PartnerCard.astro",
    "src/pages/[lang]/crypto.astro",
    "src/pages/[lang]/currencies.astro",
    "src/pages/[lang]/partners.astro",
    "src/data/partners.ts",
  ];
  const WEB = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
  for (const rel of TOUCH48_FILES) {
    let src;
    try { src = fs.readFileSync(path.join(WEB, rel), "utf8"); }
    catch { console.log(`check-links: cannot read ${rel} for the touch-48 pin — run from the repo checkout`); process.exit(1); }
    for (const m of src.matchAll(/(?:min-height|height|width):\s*4[0-7]px/g))
      fail(rel, `sub-48px touch declaration returned: ${m[0]} (48px floor, global.css)`);
  }
}

// Pages Functions / proxied API surfaces — not static files.
const DYNAMIC = [/^\/api(\/|$)/, /^\/v1(\/|$)/, /^\/embed(\/|$)/, /^\/mcp$/, /^\/widget\.js$/];

function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else if (e.name.endsWith(".html")) out.push(p);
  }
  return out;
}
const urlOf = (file) => {
  let rel = path.relative(DIST, file).split(path.sep).join("/");
  if (rel === "index.html") return "/";
  if (rel.endsWith("/index.html")) return "/" + rel.slice(0, -"index.html".length);
  return "/" + rel;
};
const exists = (p) => {
  const c = [path.join(DIST, p), path.join(DIST, p, "index.html"), path.join(DIST, p + ".html")];
  return c.some((x) => fs.existsSync(x) && fs.statSync(x).isFile());
};

// Hosts of this build: learn them from the canonicals/sitemap in dist so the
// main and world builds each treat only their own host as internal.
const hosts = new Set();
{
  const idx = path.join(DIST, "sitemap.xml");
  if (fs.existsSync(idx)) for (const m of fs.readFileSync(idx, "utf8").matchAll(/<loc>(https?:\/\/[^/<]+)/g)) hosts.add(m[1]);
}
const thisHost = hosts.size === 1 ? new URL([...hosts][0]).hostname : null;

let pages = 0, links = 0, checked = 0, crossHost = 0;
const broken = new Map();
for (const file of walk(DIST)) {
  const page = urlOf(file);
  // Strip script/style bodies before scanning: href="..." inside a JS
  // template string (e.g. the embed-snippet generator on /widget/) is
  // code that builds a snippet for other sites, not a link on this page.
  // Real anchors outside scripts remain checked at full strength.
  const html = fs.readFileSync(file, "utf8")
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, "");
  pages++;
  const hrefs = [];
  // Both quote styles; (?<![-\w]) keeps data-href= out of the scan.
  for (const m of html.matchAll(/<a\b[^>]*?(?<![-\w])href\s*=\s*"([^"]*)"/gi)) hrefs.push(m[1]);
  for (const m of html.matchAll(/<a\b[^>]*?(?<![-\w])href\s*=\s*'([^']*)'/gi)) hrefs.push(m[1]);
  for (const m of html.matchAll(/<link\b[^>]*?(?<![-\w])rel\s*=\s*["']alternate["'][^>]*?(?<![-\w])href\s*=\s*"([^"]*)"/gi)) hrefs.push(m[1]);
  for (const m of html.matchAll(/<link\b[^>]*?(?<![-\w])rel\s*=\s*["']alternate["'][^>]*?(?<![-\w])href\s*=\s*'([^']*)'/gi)) hrefs.push(m[1]);
  for (const m of html.matchAll(/<link\b[^>]*?(?<![-\w])href\s*=\s*"([^"]*)"[^>]*?(?<![-\w])rel\s*=\s*["']alternate["']/gi)) hrefs.push(m[1]);
  for (const m of html.matchAll(/<link\b[^>]*?(?<![-\w])href\s*=\s*'([^']*)'[^>]*?(?<![-\w])rel\s*=\s*["']alternate["']/gi)) hrefs.push(m[1]);
  for (let h of hrefs) {
    h = h.trim().replace(/&amp;/gi, "&");
    links++;
    if (!h || h.startsWith("#") || /^(mailto|tel|sms|javascript|data):/i.test(h)) continue;
    let p = null;
    if (h.startsWith("//")) {
      // Protocol-relative: external unless it names one of our own hosts —
      // reducing it to a pathname would check an external path as internal.
      try { const u = new URL(`https:${h}`); if (hosts.has(u.origin)) p = u.pathname; } catch { fail(page, `unparseable href: ${h}`); }
    }
    else if (h.startsWith("/")) {
      // Root-relative href: reduce to a pure pathname like the other two
      // branches (which go through URL parsing). A fragment or query is
      // not part of the target file's path — checking for a file literally
      // named "#cat-…" made every in-page anchor link a false positive.
      try { p = new URL(h, "https://local.invalid").pathname; } catch { fail(page, `unparseable href: ${h}`); }
    }
    else if (/^https?:\/\//i.test(h)) {
      try { const u = new URL(h); if (hosts.has(u.origin)) p = u.pathname; } catch { fail(page, `unparseable href: ${h}`); }
    } else {
      // relative href — resolve against the page's own URL
      try { p = new URL(h, `https://local.invalid${page}`).pathname; } catch { fail(page, `unparseable href: ${h}`); }
    }
    if (p === null) continue;
    try { p = decodeURIComponent(p); } catch { /* keep raw path */ }
    if (DYNAMIC.some((re) => re.test(p))) continue;
    // Cross-host by design: the path's language belongs to the sister
    // build, so its target is a file in the sister dist, not this one.
    const segHost = langHost.get(p.split("/").filter(Boolean)[0] || "");
    if (segHost && thisHost && segHost !== thisHost) { crossHost++; continue; }
    checked++;
    if (!exists(p)) {
      const key = `${page} -> ${p}`;
      if (!broken.has(key)) { broken.set(key, 1); fail(page, `broken internal link: ${p}`); }
    }
  }
}

// My-gold JSON-LD pin (audit 2026-12-21): /{lang}/my-gold/ is built for
// every language and carried a lone WebPage node — no BreadcrumbList,
// unlike the compare/widget, p-index and coins families. It now emits
// WebPage + BreadcrumbList (language home -> page, last name = the exact
// page title) with every URL on the language's canonical host
// (absLangUrl, never the build host: English is built on both hosts, so
// the world copy must name the apex). This gate already walks every
// built page and parses the language registry's canonical hosts, so the
// pin lands here: exactly one WebPage and one BreadcrumbList per built
// my-gold page, canonical on the registry host for that language with
// the page's own path, WebPage name = <title> and url = canonical,
// breadcrumb exactly language-home -> canonical, every URL in those two
// nodes on the canonical origin, and no aggregateRating/dateModified in
// them (no rating exists to claim; the page prints no checked date).
// The layout Organization/WebSite nodes are out of scope here — their
// host is pinned by check-schema. A dist with no my-gold page fails:
// both builds emit the route, so the pin cannot pass vacuously.
{
  const decode = (s) => s.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#0*39;|&apos;/g, "'");
  let myGoldPages = 0;
  for (const file of walk(DIST)) {
    const page = urlOf(file);
    const m = page.match(/^\/([a-z-]+)\/my-gold\/$/);
    if (!m) continue;
    const lang = m[1];
    myGoldPages++;
    const html = fs.readFileSync(file, "utf8");
    const titleM = html.match(/<title>([\s\S]*?)<\/title>/i);
    const title = titleM ? decode(titleM[1]).trim() : "";
    if (!title) fail(page, "my-gold page has no <title>");
    const canonM = html.match(/<link\b[^>]*\brel=["']canonical["'][^>]*\bhref=["']([^"']*)["']/i)
      || html.match(/<link\b[^>]*\bhref=["']([^"']*)["'][^>]*\brel=["']canonical["']/i);
    const canon = canonM ? decode(canonM[1]) : null;
    if (!canon) { fail(page, "my-gold page has no canonical link"); continue; }
    let origin, pathname;
    try { ({ origin, pathname } = new URL(canon)); } catch { fail(page, `my-gold canonical "${canon}" is not an absolute URL`); continue; }
    const regHost = langHost.get(lang);
    if (!regHost) fail(page, `my-gold language "${lang}" is not in the language registry`);
    else if (origin !== `https://${regHost}`) fail(page, `my-gold canonical origin ${origin} is not the canonical host https://${regHost} for "${lang}"`);
    if (pathname !== page) fail(page, `my-gold canonical path ${pathname} does not match the built page ${page}`);
    const nodes = [];
    for (const b of html.matchAll(/<script\b[^>]*\btype=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
      try {
        const parsed = JSON.parse(b[1]);
        for (const n of Array.isArray(parsed) ? parsed : [parsed]) {
          if (n && Array.isArray(n["@graph"])) nodes.push(...n["@graph"]);
          else if (n) nodes.push(n);
        }
      } catch { fail(page, "my-gold page carries an unparseable JSON-LD block"); }
    }
    const ofType = (t) => nodes.filter((n) => n["@type"] === t);
    const webPages = ofType("WebPage");
    const crumbs = ofType("BreadcrumbList");
    if (webPages.length !== 1) fail(page, `my-gold page has ${webPages.length} WebPage JSON-LD nodes, expected exactly 1`);
    if (crumbs.length !== 1) fail(page, `my-gold page has ${crumbs.length} BreadcrumbList JSON-LD nodes, expected exactly 1`);
    const pinned = [...webPages, ...crumbs];
    const raw = JSON.stringify(pinned);
    if (raw.includes("aggregateRating")) fail(page, "my-gold WebPage/BreadcrumbList carries an aggregateRating — no rating exists to claim");
    if (raw.includes("dateModified")) fail(page, "my-gold WebPage/BreadcrumbList carries a dateModified — the page prints no checked date to mirror");
    for (const u of raw.matchAll(/https?:\/\/[^"\\\s]+/g)) {
      if (u[0] === "https://schema.org") continue;
      let o; try { o = new URL(u[0]).origin; } catch { fail(page, `my-gold JSON-LD URL "${u[0]}" is unparseable`); continue; }
      if (o !== origin) fail(page, `my-gold JSON-LD URL ${u[0]} is not on the canonical origin ${origin}`);
    }
    if (webPages.length === 1) {
      if (webPages[0].name !== title) fail(page, `my-gold WebPage name "${webPages[0].name}" is not the page title "${title}"`);
      if (webPages[0].url !== canon) fail(page, `my-gold WebPage url ${webPages[0].url} is not the canonical ${canon}`);
    }
    if (crumbs.length === 1) {
      const items = Array.isArray(crumbs[0].itemListElement) ? crumbs[0].itemListElement : [];
      const home = `${origin}/${lang}/`;
      if (items.length !== 2) fail(page, `my-gold BreadcrumbList has ${items.length} items, expected exactly 2 (language home -> page)`);
      else {
        if (items[0].position !== 1 || items[0].item !== home || !items[0].name)
          fail(page, `my-gold breadcrumb item 1 must be a named language home ${home}, got position=${items[0].position} name="${items[0].name}" item=${items[0].item}`);
        if (items[1].position !== 2 || items[1].item !== canon || items[1].name !== title)
          fail(page, `my-gold breadcrumb item 2 must end on the canonical with the page title as its name, got position=${items[1].position} name="${items[1].name}" item=${items[1].item}`);
      }
    }
  }
  if (!myGoldPages) fail("dist", "no /{lang}/my-gold/ page in dist — the my-gold JSON-LD pin was not exercised");
  else console.log(`check-links: my-gold JSON-LD pin exercised on ${myGoldPages} page(s)`);
}

if (!pages) { console.log("check-links: no pages found — gate not exercised"); process.exit(1); } // 0320: empty dist passed OK
console.log(`check-links: ${pages} pages, ${links} hrefs scanned, ${checked} internal targets checked, ${crossHost} cross-host targets skipped (sister build's catalogue), ${broken.size} broken`);
if (errs.length) { console.log("FAIL\n" + errs.slice(0, 40).join("\n") + (errs.length > 40 ? `\n… and ${errs.length - 40} more` : "")); process.exit(1); }
console.log("OK");
