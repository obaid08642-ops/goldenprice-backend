// Internal-link integrity gate (Master Plan §14.1): every internal link in
// the built dist must resolve to a file in dist. Covers anchor hrefs and
// hreflang alternate hrefs (a broken alternate is a broken hreflang, §14.5).
// Cross-host links (the other build set's host, used by the language
// switchers) are external to this build and are skipped — registry-level
// consistency for them is check-wiring's job. Routes served by Pages
// Functions / the API rather than static files are listed in DYNAMIC on
// purpose: extend that list when adding a Function, never silence a real
// broken link by adding its page path here.
// Usage (from web/): node scripts/check-links.mjs [distDir]
import fs from "node:fs";
import path from "node:path";

const DIST = process.argv[2] || "dist";
const errs = [];
const fail = (page, msg) => { if (errs.length < 400) errs.push(`${page}: ${msg}`); };

if (!fs.existsSync(DIST)) { console.log(`check-links: no dist at ${DIST} — build first`); process.exit(1); }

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

let pages = 0, links = 0, checked = 0;
const broken = new Map();
for (const file of walk(DIST)) {
  const page = urlOf(file);
  const html = fs.readFileSync(file, "utf8");
  pages++;
  const hrefs = [];
  for (const m of html.matchAll(/<a\b[^>]*\bhref\s*=\s*"([^"]*)"/gi)) hrefs.push(m[1]);
  for (const m of html.matchAll(/<link\b[^>]*\brel\s*=\s*"alternate"[^>]*\bhref\s*=\s*"([^"]*)"/gi)) hrefs.push(m[1]);
  for (const m of html.matchAll(/<link\b[^>]*\bhref\s*=\s*"([^"]*)"[^>]*\brel\s*=\s*"alternate"/gi)) hrefs.push(m[1]);
  for (let h of hrefs) {
    links++;
    if (!h || h.startsWith("#") || /^(mailto|tel|sms|javascript|data):/i.test(h)) continue;
    let p = null;
    if (h.startsWith("/")) {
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
    checked++;
    if (!exists(p)) {
      const key = `${page} -> ${p}`;
      if (!broken.has(key)) { broken.set(key, 1); fail(page, `broken internal link: ${p}`); }
    }
  }
}

console.log(`check-links: ${pages} pages, ${links} hrefs scanned, ${checked} internal targets checked, ${broken.size} broken`);
if (errs.length) { console.log("FAIL\n" + errs.slice(0, 40).join("\n") + (errs.length > 40 ? `\n… and ${errs.length - 40} more` : "")); process.exit(1); }
console.log("OK");
