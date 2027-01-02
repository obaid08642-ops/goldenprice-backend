// Regression guard (owner report 2026-12-05): og:image / twitter:image must
// NEVER point at the backend origin — shares must show the site domain.
// Scans the built HTML and fails the build if any card meta leaks it.
//
// The old scan was one regex requiring the exact byte shape
//   og:image" content="https://goldenprice-backend
// so a swapped attribute order, single quotes, an extra attribute between
// property and content, http://, a protocol-relative URL, or the
// og:image:url / twitter:image:src variants all leaked past it. Meta tags
// are now parsed attribute-by-attribute in any order/quoting, and the walk
// follows symlinked directories (Dirent.isDirectory() is false for them,
// so a symlinked dist subtree was never scanned) with a realpath set
// against cycles and double scans.
//
// Second section (audit 2026-12-21): the en/ar-only compare and widget
// families carried no page-owned JSON-LD at all (only the layout
// Organization/WebSite nodes). They now emit WebPage + BreadcrumbList
// (compare hub also ItemList) built from absLangUrl — the language's
// canonical host. This pins it in the built HTML of both builds: every
// such page must carry those nodes, every site-host URL inside them
// must sit on the page's canonical origin (en/ar canonicalise to the
// apex even in the world build, where both languages are also built),
// and the breadcrumb must end on the canonical URL itself. The layout
// Organization/WebSite nodes are excluded here — they are Base.astro's
// and still build-host based (named follow-up, other lane).
import { existsSync, readdirSync, readFileSync, realpathSync, statSync } from "node:fs";
import { join } from "node:path";
const dist = process.argv[2] || new URL("../dist", import.meta.url).pathname;
// 0320: vacuous-pass refusal (the datasets/cities/a11y/filecount pattern) —
// a missing/empty dist used to scan zero pages and print OK, so the one
// guard standing between share cards and the backend origin could be
// silently unexercised by a wrong working directory or an empty build.
if (!existsSync(dist)) { console.error(`check-card-domain: no dist at ${dist} — build first`); process.exit(1); }
let scanned = 0;
const CARD_PROPS = new Set(["og:image", "og:image:url", "og:image:secure_url", "twitter:image", "twitter:image:src"]);
// Compiled-regex cache (speed, 2027-01-02): attr() used to compile a
// fresh RegExp per call over ~19.9k pages. Pattern unchanged.
const attrRes = new Map();
const attr = (tag, name) => {
  let re = attrRes.get(name);
  if (!re) {
    re = new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, "i");
    attrRes.set(name, re);
  }
  const m = re.exec(tag);
  return m ? (m[1] ?? m[2] ?? m[3] ?? "") : null;
};
const leaks = (html) => {
  for (const m of html.matchAll(/<meta\b[^>]*>/gi)) {
    const prop = (attr(m[0], "property") || attr(m[0], "name") || "").toLowerCase();
    if (!CARD_PROPS.has(prop)) continue;
    const content = attr(m[0], "content") || "";
    if (/^(?:https?:)?\/\/[^/]*goldenprice-backend/i.test(content.trim())) return true;
  }
  return false;
};
const bad = [];
const family = [];
const FAMILY = /^(en|ar)\/(compare\/(radar-price-vs-[^/]+\/)?|widget\/)index\.html$/;
const seen = new Set();
(function walk(d, rel = "") {
  let real;
  try { real = realpathSync(d); } catch { return; }
  if (seen.has(real)) return;
  seen.add(real);
  for (const e of readdirSync(d, { withFileTypes: true })) {
    const p = join(d, e.name);
    let isDir = e.isDirectory();
    if (!isDir && e.isSymbolicLink()) { try { isDir = statSync(p).isDirectory(); } catch { continue; } }
    if (isDir) walk(p, rel + e.name + "/");
    else if (e.name.endsWith(".html")) {
      scanned++;
      const html = readFileSync(p, "utf8");
      if (leaks(html)) bad.push(p);
      if (FAMILY.test(rel + e.name)) family.push({ rel: rel + e.name, html });
    }
  }
})(dist);
if (!scanned) { console.error(`check-card-domain: no HTML pages under ${dist} — gate not exercised`); process.exit(1); }
if (bad.length) { console.error("check-card-domain: backend domain leaked into share cards:\n" + bad.slice(0, 5).join("\n")); process.exit(1); }
const famErrs = [];
{
  const have = new Set(family.map((x) => x.rel));
  for (const req of ["en/compare/index.html", "ar/compare/index.html", "en/widget/index.html", "ar/widget/index.html"])
    if (!have.has(req)) famErrs.push(`${req}: page missing from dist (compare/widget JSON-LD gate not exercised)`);
  for (const lang of ["en", "ar"])
    if (!family.some((x) => x.rel.startsWith(`${lang}/compare/radar-price-vs-`)))
      famErrs.push(`${lang}/compare/radar-price-vs-*/: no comparison detail page in dist (gate not exercised)`);
  for (const { rel, html } of family) {
    const page = "/" + rel.replace(/index\.html$/, "");
    const canonTag = [...html.matchAll(/<link\b[^>]*>/gi)].map((m) => m[0]).find((t) => (attr(t, "rel") || "").toLowerCase() === "canonical");
    const canonical = canonTag ? attr(canonTag, "href") : null;
    let origin = null;
    try { origin = new URL(canonical).origin; } catch { famErrs.push(`${page}: no absolute canonical link to compare JSON-LD against`); continue; }
    const nodes = [];
    for (const m of html.matchAll(/<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/gi)) {
      try { const v = JSON.parse(m[1]); nodes.push(...(Array.isArray(v) ? v : [v])); }
      catch { famErrs.push(`${page}: unparseable JSON-LD block`); }
    }
    const own = nodes.filter((n) => n && n["@type"] !== "Organization" && n["@type"] !== "WebSite");
    const types = own.map((n) => n["@type"]);
    for (const t of ["WebPage", "BreadcrumbList", ...(rel.endsWith("compare/index.html") ? ["ItemList"] : [])])
      if (!types.includes(t)) famErrs.push(`${page}: page-owned JSON-LD missing ${t} (has: ${types.join(", ") || "none"})`);
    const walkUrls = (v, trail) => {
      if (typeof v === "string") {
        if (/^https:\/\/(?:world\.)?radarprice\.org(?:\/|$)/.test(v) && !v.startsWith(origin + "/") && v !== origin)
          famErrs.push(`${page}: JSON-LD URL on the wrong host at ${trail}: ${v} (canonical origin is ${origin})`);
        return;
      }
      if (Array.isArray(v)) return v.forEach((x, i) => walkUrls(x, `${trail}[${i}]`));
      if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) walkUrls(x, `${trail}.${k}`);
    };
    for (const n of own) walkUrls(n, n["@type"] ?? "?");
    const crumb = own.find((n) => n["@type"] === "BreadcrumbList");
    const last = crumb?.itemListElement?.[crumb.itemListElement.length - 1];
    if (crumb && last?.item !== canonical) famErrs.push(`${page}: BreadcrumbList ends at ${last?.item}, canonical is ${canonical}`);
    const list = own.find((n) => n["@type"] === "ItemList");
    if (list && (!(list.numberOfItems > 0) || list.itemListElement?.length !== list.numberOfItems))
      famErrs.push(`${page}: ItemList numberOfItems ${list.numberOfItems} != ${list.itemListElement?.length} items`);
  }
}
if (famErrs.length) { console.error("check-card-domain: compare/widget JSON-LD:\n" + famErrs.slice(0, 10).join("\n")); process.exit(1); }
console.log(`check-card-domain: OK (${scanned} pages, all share cards on the site domain; ${family.length} compare/widget pages carry canonical-host JSON-LD)`);
