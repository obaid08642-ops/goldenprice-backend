// Accessible-name gate (Phase 14 §14.4 follow-up): the SiteOne Run B
// census counted hundreds of unnamed icon controls and unlabelled inputs
// in the rendered site; the defects concentrated in a handful of shared
// templates and are fixed there. This gate keeps them fixed: it walks
// every built HTML page and fails when
//   - a <button> or an <a href> has no accessible name (no non-empty
//     aria-label / aria-labelledby, no text content — an <img alt>
//     inside counts as text — and no non-empty title fallback), or
//   - a focusable element (a[href], button, input, select, textarea, or
//     tabindex >= 0) sits inside an aria-hidden="true" subtree without
//     tabindex="-1" (the marquee ticker duplicate shipped exactly this:
//     aria-hidden links still in the tab order), or
//   - an <input>, <select> or <textarea> has no programmatic label
//     (no aria-label / aria-labelledby, no <label for> pointing at its
//     id, and no wrapping <label> with real text — a label containing
//     only "&nbsp;" is not a label; a placeholder is not a label).
// Exempt by construction: type="hidden" inputs and aria-hidden="true"
// honeypots (not interactive), and redirect stubs (no controls).
//   - the built CSS lacks the global [hidden]{display:none!important}
//     rule: component display rules (.wl-star, .form label, .chk)
//     outrank the UA [hidden] rule, so elements JS hides (watchlist
//     star, push bell, form rows) rendered anyway (0250), or
//   - a built-CSS [aria-*] state selector names an attribute that
//     appears in no built HTML page and no built JS bundle — a dead
//     selector that can never match (0340: .dd-i[aria-selected] while
//     the dropdowns mark the current item aria-current, so the current
//     country/language never got its highlight). JS-set attributes
//     (aria-busy & co.) are evidenced by the bundle text, so only
//     selectors nothing can ever produce fail.
//   - a built coins/costs/cities/city/p-index page whose WebPage (and
//     Dataset/FAQPage, where the family carries one) inLanguage is not
//     the exact locale Base.astro puts in <html lang> for that family
//     (locale inLanguage pin, audit 2026-12-21, at the end of this
//     file), or
//   - any hreflang value (HTML or sitemap XML) or <html lang> that is
//     not a valid BCP 47 tag — the zh-tw-HK stacked-region defect
//     (BCP 47 pin, audit 2026-12-21, at the end of this file), or
//   - a built /{lang}/partners/ page lacks its page-owned WebPage +
//     BreadcrumbList JSON-LD, or either node leaves the language's
//     canonical host (partners pin, audit 2026-12-21, at the end of
//     this file: this gate is the free post-build guard that already
//     walks every built page; check-schema/check-pages/check-card-
//     domain/check-administered/check-links are held by open PRs).
// Client-side JS re-renders the same shared templates (render.ts /
// live.ts), so the server-rendered census this gate checks is the same
// markup the browser ends up with. Usage (from web/):
//   node scripts/check-a11y.mjs [distDir]
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { availableParallelism } from "node:os";
import { fileURLToPath } from "node:url";

const DIST = process.argv[2] || "dist";
if (!fs.existsSync(DIST)) { console.log(`check-a11y: no dist at ${DIST} — build first`); process.exit(1); }

// Speed (2027-01-02, apex build exceeded the Pages time limit with this
// guard at 458s of 462s of post-build guards): every check below is the
// same check with the same pass/fail semantics; only redundant work is
// removed — compiled-regex caching, identical inline-<style> dedupe,
// one dist walk/read per page instead of four (the partners, locale and
// BCP 47 pins used to re-walk and re-read all ~19.9k pages), and reuse
// of per-page scans (ids, labels, meta/link tags) instead of recomputing
// them. No page, element, or rule is skipped.
const decode = (s) => (!s.includes("&") ? s : s
  .replace(/&nbsp;|&#0*160;|&#x0*a0;/gi, " ")
  .replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
  .replace(/&quot;/g, '"').replace(/&#0*39;|&apos;/g, "'")
  // 0150: an out-of-range numeric entity (&#999999999;) made fromCodePoint
  // throw RangeError and crash the gate instead of failing the page.
  .replace(/&#(\d+);/g, (m, n) => (+n <= 0x10ffff ? String.fromCodePoint(+n) : m))
  .replace(/&#x([0-9a-f]+);/gi, (m, n) => (parseInt(n, 16) <= 0x10ffff ? String.fromCodePoint(parseInt(n, 16)) : m)));
// attr() used to compile two fresh RegExps per call — tens of millions
// of compilations over ~19.9k pages. Cache the compiled pair per name;
// the patterns (and therefore the matches) are unchanged.
const attrRes = new Map();
const attr = (tag, name) => {
  let res = attrRes.get(name);
  if (!res) {
    res = [new RegExp(`\\b${name}\\s*=\\s*"([^"]*)"`, "i"), new RegExp(`\\b${name}\\s*=\\s*'([^']*)'`, "i")];
    attrRes.set(name, res);
  }
  const m = tag.match(res[0]) || tag.match(res[1]);
  return m ? decode(m[1]) : null;
};
const textOf = (html) => (!html.includes("<") && !html.includes("&")
  ? html.replace(/\s+/g, " ").trim()
  : decode(
      html.replace(/<img\b[^>]*\balt\s*=\s*"([^"]*)"[^>]*>/gi, " $1 ")
          .replace(/<img\b[^>]*\balt\s*=\s*'([^']*)'[^>]*>/gi, " $1 ")
          .replace(/<[^>]+>/g, " ")
    ).replace(/\s+/g, " ").trim());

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

const failures = new Map(); // signature -> {count, example, order}
let currentFileIndex = 0, failSeq = 0;
const fail = (sig, url) => {
  const cur = failures.get(sig) || { count: 0, example: url, order: [currentFileIndex, failSeq++] };
  cur.count++;
  failures.set(sig, cur);
};
const sigOf = (tag, attrs, kind) => {
  const id = attr(attrs, "id"), cls = attr(attrs, "class");
  return `${tag}${id ? "#" + id : cls ? "." + cls.split(/\s+/)[0] : ""} — ${kind}`;
};

// 0250: the global hidden rule may ship in a bundled .css file or, if the
// bundler inlines styles, in a page <style> block — accept either. The
// minifier's exact spacing is not assumed; whitespace is stripped first.
const hasHiddenRule = (css) => /\[hidden\]\{display:none!important;?\}/.test(css.replace(/\s+/g, ""));
let hiddenRuleFound = false;
// 0340: aria-* attributes named by built-CSS state selectors vs the
// aria-* attributes built HTML/JS can actually produce (see header).
const cssAriaAttrs = new Set();
const liveAriaAttrs = new Set();
const collectCssAria = (css) => {
  // Comments stripped first: a comment naming the dead selector it
  // replaced must not re-register it (unminified CSS keeps comments).
  for (const m of css.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/\[(aria-[a-z-]+)/gi))
    cssAriaAttrs.add(m[1].toLowerCase());
};
const collectLiveAria = (text) => {
  for (const m of text.matchAll(/\baria-[a-z-]+/gi)) liveAriaAttrs.add(m[0].toLowerCase());
};
const walkCss = (dir) => {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walkCss(p);
    else if (e.name.endsWith(".css")) {
      const css = fs.readFileSync(p, "utf8");
      if (!hiddenRuleFound) hiddenRuleFound = hasHiddenRule(css);
      collectCssAria(css);
    } else if (e.name.endsWith(".js")) collectLiveAria(fs.readFileSync(p, "utf8"));
  }
};
walkCss(DIST);

// The partners, locale-inLanguage and BCP 47 pins (full rationale in
// their blocks below) used to re-walk and re-read every built page
// after the main census — three extra full-dist passes. They now run
// inside the main loop on the page already in memory, with identical
// checks; only their closing assertions/logs run after the loop.
// Partners JSON-LD pin (audit 2026-12-21): /{lang}/partners/ (en/ar
// only) was the remaining language family with no page-owned
// structured data — only the layout Organization/WebSite nodes —
// unlike its compare/widget siblings. It now emits WebPage (name =
// the partners title, the <title> minus its " – SITE_NAME" suffix;
// description = the page intro; inLanguage = lang) + BreadcrumbList
// (language home -> page, last name = the WebPage name), every URL
// built with absLangUrl on the language's canonical host (apex for
// en/ar, never the build host: en/ar are built on both hosts, so the
// world copies must still name the apex). This gate already walks
// every built page and is free of the open PRs holding check-schema/
// check-pages/check-card-domain/check-administered/check-links, so
// the pin lands here, additive: exactly one WebPage and one
// BreadcrumbList per built partners page, canonical on the registry
// host for that language with the page's own path, WebPage url =
// canonical, breadcrumb exactly language-home -> canonical, every
// URL in those two nodes on the canonical origin, and no
// aggregateRating/dateModified in them (no rating exists to claim;
// the page prints no checked date to mirror). The layout
// Organization/WebSite nodes are out of scope here — their host is
// pinned by check-schema. A dist with no partners page fails: both
// builds emit the en/ar route, so the pin cannot pass vacuously.
  // Language registry: canonical host per language, parsed out of
  // src/data/languages.ts exactly as in check-links. If it cannot be
  // read, fail loudly rather than guess the canonical host.
  const langHost = new Map();
  try {
    const registry = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "src", "data", "languages.ts");
    const src = fs.readFileSync(registry, "utf8");
    const hb = src.match(/HOST_BASE[^=]*=\s*\{\s*main:\s*"https:\/\/([^"/]+)",\s*world:\s*"https:\/\/([^"/]+)"/);
    if (!hb) throw new Error("HOST_BASE not parsed");
    const hostBase = { main: hb[1], world: hb[2] };
    for (const m of src.matchAll(/\{\s*code:\s*"([a-z-]+)",[^}]*?host:\s*"(main|world)"/g)) {
      const host = hostBase[m[2]];
      if (langHost.has(m[1]) && langHost.get(m[1]) !== host) throw new Error(`language "${m[1]}" is assigned to two hosts`);
      langHost.set(m[1], host);
    }
    if (!langHost.size) throw new Error("no language entries parsed");
  } catch (e) {
    console.log(`check-a11y: cannot read the language registry (${e.message}) — run from the repo checkout`);
    process.exit(1);
  }
  let partnersPages = 0;
const checkPartnersPage = (pageUrl, rawHtml) => {
  const page = pageUrl;
  const m = page.match(/^\/([a-z-]+)\/partners\/$/);
  if (!m) return;
  const lang = m[1];
  partnersPages++;
  const html = rawHtml;
  const titleM = html.match(/<title>([\s\S]*?)<\/title>/i);
  const title = titleM ? decode(titleM[1]).trim() : "";
  if (!title) fail("partners page has no <title>", page);
  const canonM = html.match(/<link\b[^>]*\brel=["']canonical["'][^>]*\bhref=["']([^"']*)["']/i)
    || html.match(/<link\b[^>]*\bhref=["']([^"']*)["'][^>]*\brel=["']canonical["']/i);
  const canon = canonM ? decode(canonM[1]) : null;
  if (!canon) { fail("partners page has no canonical link", page); return; }
  let origin, pathname;
  try { ({ origin, pathname } = new URL(canon)); } catch { fail(`partners canonical "${canon}" is not an absolute URL`, page); return; }
  const regHost = langHost.get(lang);
  if (!regHost) fail(`partners language "${lang}" is not in the language registry`, page);
  else if (origin !== `https://${regHost}`) fail(`partners canonical origin ${origin} is not the canonical host https://${regHost} for "${lang}"`, page);
  if (pathname !== page) fail(`partners canonical path ${pathname} does not match the built page ${page}`, page);
  const nodes = [];
  for (const b of html.matchAll(/<script\b[^>]*\btype=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      const parsed = JSON.parse(b[1]);
      for (const n of Array.isArray(parsed) ? parsed : [parsed]) {
        if (n && Array.isArray(n["@graph"])) nodes.push(...n["@graph"]);
        else if (n) nodes.push(n);
      }
    } catch { fail("partners page carries an unparseable JSON-LD block", page); }
  }
  const ofType = (t) => nodes.filter((n) => n["@type"] === t);
  const webPages = ofType("WebPage");
  const crumbs = ofType("BreadcrumbList");
  if (webPages.length !== 1) fail(`partners page has ${webPages.length} WebPage JSON-LD nodes, expected exactly 1`, page);
  if (crumbs.length !== 1) fail(`partners page has ${crumbs.length} BreadcrumbList JSON-LD nodes, expected exactly 1`, page);
  const pinned = [...webPages, ...crumbs];
  const raw = JSON.stringify(pinned);
  if (raw.includes("aggregateRating")) fail("partners WebPage/BreadcrumbList carries an aggregateRating — no rating exists to claim", page);
  if (raw.includes("dateModified")) fail("partners WebPage/BreadcrumbList carries a dateModified — the page prints no checked date to mirror", page);
  for (const u of raw.matchAll(/https?:\/\/[^"\\\s]+/g)) {
    if (u[0] === "https://schema.org") continue;
    let o; try { o = new URL(u[0]).origin; } catch { fail(`partners JSON-LD URL "${u[0]}" is unparseable`, page); continue; }
    if (o !== origin) fail(`partners JSON-LD URL ${u[0]} is not on the canonical origin ${origin}`, page);
  }
  if (webPages.length === 1) {
    const wp = webPages[0];
    if (!wp.name || !(title === wp.name || title.startsWith(`${wp.name} – `)))
      fail(`partners WebPage name "${wp.name}" is not the page title "${title}" minus its site suffix`, page);
    if (!wp.description) fail("partners WebPage has no description", page);
    if (wp.inLanguage !== lang) fail(`partners WebPage inLanguage "${wp.inLanguage}" is not "${lang}"`, page);
    if (wp.url !== canon) fail(`partners WebPage url ${wp.url} is not the canonical ${canon}`, page);
  }
  if (crumbs.length === 1) {
    const items = Array.isArray(crumbs[0].itemListElement) ? crumbs[0].itemListElement : [];
    // Visibility audit 2026-12-23: breadcrumb home is the final
    // home-country page, not the redirecting /{lang}/ hub.
    const homeRe = new RegExp(`^${origin}/${lang}/[a-z]{2}/$`);
    if (items.length !== 2) fail(`partners BreadcrumbList has ${items.length} items, expected exactly 2 (language home -> page)`, page);
    else {
      if (items[0].position !== 1 || !homeRe.test(items[0].item || "") || !items[0].name)
        fail(`partners breadcrumb item 1 must be a named language home-country page ${origin}/${lang}/<cc>/, got position=${items[0].position} name="${items[0].name}" item=${items[0].item}`, page);
      if (items[1].position !== 2 || items[1].item !== canon || (webPages.length === 1 && items[1].name !== webPages[0].name))
        fail(`partners breadcrumb item 2 must end on the canonical with the WebPage name, got position=${items[1].position} name="${items[1].name}" item=${items[1].item}`, page);
    }
  }
};

// Locale inLanguage pin (audit 2026-12-21): Base.astro puts the page's
// self-hreflang locale in <html lang> (region-qualified `${lang}-${CC}`
// on country families, the raw language code on language-only families),
// but five families' JSON-LD disagreed with their own document language:
// coins declared `${bcpOf(lang)}-${CC}` (zh-CN-EG vs html zh-EG, two
// region subtags for zh/zh-tw; sr/no likewise), costs and cities/city
// declared bare `lang` (less specific than html `${lang}-${CC}` on every
// world-language city page; English city pages are the exception — their
// self-alternate is an absolute world URL Base does not match, so their
// <html lang> is bare "en"), and the p index declared bcpOf(lang)
// (zh-CN vs html zh). The coins/costs FAQPage nodes declared no
// language at all, unlike the forecast/developers FAQPage nodes.
// Structured data must name the same language the document declares, so
// this pin requires, on every built page of those five families:
// <html lang> equals the family locale derived from the URL, exactly
// one WebPage node with inLanguage = that locale and url = canonical,
// a Dataset exactly where the family carries one (costs, city) and a
// FAQPage exactly where the family carries one (coins, costs), each
// with the same inLanguage and none where it does not, and no
// aggregateRating in any of those nodes. This gate already walks every
// built page in the post-build pool and is free of the open PRs holding
// check-links/check-kw2, so the pin lands here, additive; the partners
// pin above is untouched.
// coins/costs/p-index are built on both hosts, so a dist missing any of
// them fails (no vacuous pass); cities/city exist only on the world
// build, detected by a built /ka/ page (ka is world-only), and are
// required exactly then. AssetPage families (country home, country
// asset/rates/calculators/compare pages, tail /p/<slug>/) were the
// named remainder: they declared `${bcpOf(lang)}-${CC}` (zh-CN-EG /
// zh-TW-HK — invalid BCP 47) and an FAQPage with no language. Closed
// 2026-12-23: AssetPage now declares pageLocale, the exact <html lang>
// Base emits (raw code on tail, regionLocale on primary country
// pages, bcpOf on non-primary light pages), so those families pin
// inLanguage = <html lang> directly (locale: null below) with
// Dataset/FAQPage counts left variable (datasets/faqs: null — a
// Dataset rides only priced asset views, an FAQ only views with one).
  // regionLocale mirror (src/data/languages.ts): zh-tw + country stacks
  // two region subtags (zh-tw-HK — invalid BCP 47); the valid tag is
  // zh-Hant-<CC>; sr is Latin-script (sr-Latn-<CC>) and no is Bokmål
  // (nb-<CC>). Every other code takes the plain `${lang}-${CC}`.
  const regionLocale = (lang, cc) => (lang === "zh-tw" ? `zh-Hant-${cc.toUpperCase()}` : lang === "sr" ? `sr-Latn-${cc.toUpperCase()}` : lang === "no" ? `nb-${cc.toUpperCase()}` : `${lang}-${cc.toUpperCase()}`);
  const families = [
    { name: "coins", re: /^\/([a-z-]+)\/([a-z]{2})\/coins\/$/, datasets: 0, faqs: 1,
      locale: regionLocale },
    { name: "costs", re: /^\/([a-z-]+)\/([a-z]{2})\/costs\/$/, datasets: 1, faqs: 1,
      locale: regionLocale },
    { name: "cities", re: /^\/([a-z-]+)\/([a-z]{2})\/cities\/$/, datasets: 0, faqs: 0,
      locale: (lang, cc) => (lang === "en" ? "en" : regionLocale(lang, cc)) },
    { name: "city", re: /^\/([a-z-]+)\/([a-z]{2})\/cities\/[^/]+\/$/, datasets: 1, faqs: 0,
      locale: (lang, cc) => (lang === "en" ? "en" : regionLocale(lang, cc)) },
    { name: "p-index", re: /^\/([a-z-]+)\/p\/$/, datasets: 0, faqs: 0,
      locale: (lang) => lang },
    // AssetPage families (2026-12-23): locale/datasets/faqs null = pin
    // inLanguage to the page's own <html lang>, counts variable. The
    // asset pattern runs after coins/costs/cities above, so those
    // families keep their exact-count pins.
    { name: "country-home", re: /^\/([a-z-]+)\/([a-z]{2})\/$/, datasets: null, faqs: null,
      locale: null },
    { name: "country-asset", re: /^\/([a-z-]+)\/([a-z]{2})\/[a-z0-9-]+\/$/, datasets: null, faqs: null,
      locale: null },
    { name: "tail", re: /^\/([a-z-]+)\/p\/[^/]+\/$/, datasets: null, faqs: null,
      locale: null },
  ];
  const counts = Object.fromEntries(families.map((f) => [f.name, 0]));
  let worldBuild = false;
const checkLocalePage = (pageUrl, rawHtml) => {
  const page = pageUrl;
  if (page.startsWith("/ka/")) worldBuild = true;
  const fam = families.find((f) => f.re.test(page));
  if (!fam) return;
  const [, lang, cc] = page.match(fam.re);
  counts[fam.name]++;
  const html = rawHtml;
  const htmlLang = html.match(/<html\b[^>]*\blang=["']([^"']*)["']/i)?.[1] ?? null;
  // locale: null families (AssetPage) pin inLanguage to <html lang>
  // itself; the rest derive the expected locale from the URL.
  const want = fam.locale ? fam.locale(lang, cc) : htmlLang;
  if (!want)
    fail(`${fam.name} page has no <html lang> to pin inLanguage against`, page);
  else if (htmlLang !== want)
    fail(`${fam.name} page <html lang> "${htmlLang}" is not the family locale "${want}"`, page);
  const canonM = html.match(/<link\b[^>]*\brel=["']canonical["'][^>]*\bhref=["']([^"']*)["']/i)
    || html.match(/<link\b[^>]*\bhref=["']([^"']*)["'][^>]*\brel=["']canonical["']/i);
  const canon = canonM ? decode(canonM[1]) : null;
  if (!canon) { fail(`${fam.name} page has no canonical link`, page); return; }
  const nodes = [];
  for (const b of html.matchAll(/<script\b[^>]*\btype=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      const parsed = JSON.parse(b[1]);
      for (const n of Array.isArray(parsed) ? parsed : [parsed]) {
        if (n && Array.isArray(n["@graph"])) nodes.push(...n["@graph"]);
        else if (n) nodes.push(n);
      }
    } catch { fail(`${fam.name} page carries an unparseable JSON-LD block`, page); }
  }
  const webPages = nodes.filter((n) => n["@type"] === "WebPage");
  const datasets = nodes.filter((n) => n["@type"] === "Dataset");
  const faqs = nodes.filter((n) => n["@type"] === "FAQPage");
  if (webPages.length !== 1)
    fail(`${fam.name} page has ${webPages.length} WebPage JSON-LD nodes, expected exactly 1`, page);
  if (fam.datasets !== null && datasets.length !== fam.datasets)
    fail(`${fam.name} page has ${datasets.length} Dataset JSON-LD nodes, expected exactly ${fam.datasets}`, page);
  if (fam.faqs !== null && faqs.length !== fam.faqs)
    fail(`${fam.name} page has ${faqs.length} FAQPage JSON-LD nodes, expected exactly ${fam.faqs}`, page);
  for (const n of [...webPages, ...datasets, ...faqs]) {
    if (n.inLanguage !== want)
      fail(`${fam.name} ${n["@type"]} inLanguage "${n.inLanguage}" is not the document locale "${want}"`, page);
    if ("aggregateRating" in n)
      fail(`${fam.name} ${n["@type"]} carries an aggregateRating — no rating exists to claim`, page);
  }
  if (webPages.length === 1 && webPages[0].url !== canon)
    fail(`${fam.name} WebPage url ${webPages[0].url} is not the canonical ${canon}`, page);
};

// BCP 47 validity pin (audit 2026-12-21, zh-tw-HK follow-up): every
// hreflang value in built HTML and sitemap XML, and every <html lang>,
// must be a parseable language tag. The defect: country alternates were
// built as `${lang}-${CC}` for every language, and zh-tw — the one
// hyphenated code, already carrying region tw — produced zh-tw-HK /
// zh-tw-TW / zh-tw-MO, two stacked region subtags. Intl throws on those
// tags and search engines drop the alternate (and the same string rode
// <html lang> via Base's self-alternate derivation and JSON-LD
// inLanguage on coins/costs). Fixed form: zh-Hant-<CC> (regionLocale in
// src/data/languages.ts; Base.astro also normalises at emission, which
// covers AssetPage-built clusters). This pin validates the distinct
// values actually shipped — x-default exempt — and requires a
// zh-Hant-<CC> alternate to be present so the pin cannot pass vacuously
// on a dist whose HK/TW/MO clusters went missing (both builds carry
// them: main builds the zh-tw pages, world lists them as alternates).
  const seen = new Map(); // tag -> first page carrying it
  let zhHant = 0;
  const collect = (text, page) => {
    for (const m of text.matchAll(/\bhreflang=["']([^"']+)["']/gi)) {
      if (!seen.has(m[1])) seen.set(m[1], [page, currentFileIndex]);
      if (/^zh-Hant-[A-Z]{2}$/.test(m[1])) zhHant++;
    }
  };
const collectBcpPage = (pageUrl, rawHtml) => {
  const html = rawHtml;
  const page = pageUrl;
  collect(html, page);
  const langM = html.match(/<html\b[^>]*\blang=["']([^"']*)["']/i);
  if (langM && langM[1] && !seen.has(langM[1])) seen.set(langM[1], [page, currentFileIndex]);
};

let pages = 0, buttons = 0, links = 0, fields = 0;
// Sharding (speed, 2027-01-02): on a full dist the census below is
// split into contiguous chunks across child processes of this same
// script (A11Y_WORKERS overrides; default min(4, cores)), each running
// the identical per-page checks on its chunk and returning its state
// as JSON. The merge is deterministic — counts sum, sets union, and
// each signature keeps its first example in walk order via the order
// key fail() records — so the verdict, counts and examples are the
// single-process ones. Small dists (synthetic tests) run inline.
// A shard that crashes or returns no state fails the gate loudly.
const SHARD_COUNT = Number.parseInt(process.env.A11Y_SHARD_COUNT ?? "", 10);
const SHARD_INDEX = Number.parseInt(process.env.A11Y_SHARD_INDEX ?? "", 10);
const IS_SHARD = Number.isInteger(SHARD_COUNT) && SHARD_COUNT > 1 && Number.isInteger(SHARD_INDEX);
const allFiles = walk(DIST);
const parsedWorkers = Number.parseInt(process.env.A11Y_WORKERS ?? "", 10);
const WORKERS = Number.isFinite(parsedWorkers) ? Math.min(8, Math.max(1, parsedWorkers)) : Math.min(4, availableParallelism());
const chunkOf = (files, i, n) => files.slice(Math.floor((i * files.length) / n), Math.floor(((i + 1) * files.length) / n));
let censusFiles = allFiles, censusStart = 0;
if (IS_SHARD) {
  censusFiles = chunkOf(allFiles, SHARD_INDEX, SHARD_COUNT);
  censusStart = Math.floor((SHARD_INDEX * allFiles.length) / SHARD_COUNT);
}
const runShards = async (n) => {
  const script = fileURLToPath(import.meta.url);
  const states = await Promise.all(Array.from({ length: n }, (_, i) => new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [script, DIST], {
      env: { ...process.env, A11Y_SHARD_INDEX: String(i), A11Y_SHARD_COUNT: String(n) },
    });
    let out = "", err = "";
    child.stdout.on("data", (c) => { out += c; });
    child.stderr.on("data", (c) => { err += c; });
    child.on("error", reject);
    child.on("close", (code) => {
      const line = out.split("\n").find((l) => l.startsWith("A11Y_SHARD_STATE "));
      if (code !== 0 || !line) reject(new Error(`check-a11y shard ${i}/${n} failed (exit ${code}): ${err || out}`));
      else resolve(JSON.parse(line.slice("A11Y_SHARD_STATE ".length)));
    });
  })));
  for (const st of states) {
    pages += st.pages; buttons += st.buttons; links += st.links; fields += st.fields;
    hiddenRuleFound = hiddenRuleFound || st.hiddenRuleFound;
    for (const a of st.cssAriaAttrs) cssAriaAttrs.add(a);
    for (const a of st.liveAriaAttrs) liveAriaAttrs.add(a);
    partnersPages += st.partnersPages;
    for (const k of Object.keys(counts)) counts[k] += st.counts[k] || 0;
    worldBuild = worldBuild || st.worldBuild;
    zhHant += st.zhHant;
    for (const [tag, page, idx] of st.seen) {
      const cur = seen.get(tag);
      if (!cur || idx < cur[1]) seen.set(tag, [page, idx]);
    }
    for (const [sig, count, example, order] of st.failures) {
      const cur = failures.get(sig);
      if (!cur) failures.set(sig, { count, example, order });
      else {
        cur.count += count;
        if (order[0] < cur.order[0] || (order[0] === cur.order[0] && order[1] < cur.order[1])) {
          cur.example = example; cur.order = order;
        }
      }
    }
  }
  // Restore single-process first-occurrence order for the FAIL listing.
  const ordered = [...failures.entries()].sort((a, b) => a[1].order[0] - b[1].order[0] || a[1].order[1] - b[1].order[1]);
  failures.clear();
  for (const [sig, v] of ordered) failures.set(sig, v);
  for (const [tag, v] of seen) seen.set(tag, v[0]);
};
// Inline <style> blocks are the same ~68KB global CSS on nearly every
// page; collecting its aria selectors once per distinct block (instead
// of once per page) yields the identical cssAriaAttrs set.
const seenStyleBlocks = new Set();
if (!IS_SHARD && WORKERS > 1 && allFiles.length >= 1000) {
  await runShards(WORKERS);
} else {
  for (let fi = 0; fi < censusFiles.length; fi++) {
    currentFileIndex = censusStart + fi;
    const file = censusFiles[fi];
    const rawHtml = fs.readFileSync(file, "utf8");
    const pageUrl = urlOf(file);
    // Pins that used to re-read the whole dist after this loop; they run
    // on every built page including redirect stubs, exactly as before.
    checkPartnersPage(pageUrl, rawHtml);
    checkLocalePage(pageUrl, rawHtml);
    collectBcpPage(pageUrl, rawHtml);
    let html = rawHtml.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, (m) => m.startsWith('<script type="application/ld+json"') ? m : ""); // script string markup (consent banner) is labelled at runtime, not static DOM
    if (!hiddenRuleFound && html.includes("[hidden]")) hiddenRuleFound = hasHiddenRule(html);
    // 0340: inline <style> selectors join the CSS census; the live-attr
    // evidence is the page with <style> blocks stripped, so a dead
    // selector cannot evidence itself. The stripped text then becomes
    // the page every DOM check below scans: style content is not DOM
    // (the built CSS contains no tag-like text at all), and at ~68KB of
    // a ~225KB page it was 30% of every one of the ~40 scans below.
    // The two style-dependent checks (hidden rule above, CSS aria
    // census here) run on the unstripped page first.
    {
      const segments = [];
      let segStart = 0;
      for (const m of html.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)) {
        if (!seenStyleBlocks.has(m[1])) { seenStyleBlocks.add(m[1]); collectCssAria(m[1]); }
        segments.push(html.slice(segStart, m.index));
        segStart = m.index + m[0].length;
      }
      segments.push(html.slice(segStart));
      html = segments.join("");
      collectLiveAria(html);
    }
    // 0130: a refresh inside <noscript> is a no-JS fallback, not a redirect
    // stub — the root page carries exactly that and was being skipped
    // wholesale, so its title/meta/links were never gated at all.
    const refreshOutsideNoscript = /<meta\b[^>]*\bhttp-equiv\s*=\s*["']?refresh/i.test(html.replace(/<noscript\b[\s\S]*?<\/noscript>/gi, ""));
    // 0147: a refresh on a page WITH <main id="main"> is a content page being
    // yanked on a timer (and was previously skipped wholesale as a "stub",
    // ungated); only main-less stubs keep the exemption. No template emits
    // refresh outside noscript (census 0147), so this cannot break the build.
    if (refreshOutsideNoscript && /<main\b[^>]*\bid\s*=\s*["']main["']/i.test(html))
      fail("meta refresh outside noscript on content page (timing-adjustable)", pageUrl);
    else if (refreshOutsideNoscript) continue; // redirect stub
    pages++;
    const url = pageUrl;
    // PageSpeed residual 2026-12-17 guards: every Base page carries the
    // skip link to #main with an explicit lang (English fallback must not
    // be pronounced as the page language), and no id is duplicated on a
    // page (the localgram duplicate-id defect class). Root/redirect stubs
    // are already skipped above; pages without <main id="main"> are not
    // Base pages and are exempt from the skip-link requirement.
    // 0130: scope to Base pages (header.hd) — root/404 carry <main id="main">
    // with no header link list to skip past and no skip link by design.
    if (/<main\b[^>]*\bid\s*=\s*["']main["']/i.test(html) && /<header\b[^>]*\bclass\s*=\s*["'][^"']*\bhd\b/i.test(html)) {
      const skip = html.match(/<a\b([^>]*\bclass\s*=\s*["'][^"']*\bskip\b[^"']*["'][^>]*)>/i); // 0153: single-quoted class/href escaped the skip-link guard (0150 fixed main/id only)
      if (!skip) fail("a.skip — skip link missing on page with #main", url);
      else {
        if (attr(skip[1], "href") !== "#main") fail("a.skip — href is not #main", url);
        if (!/\blang\s*=/i.test(skip[1])) fail("a.skip — missing lang attribute", url);
      }
    }
    // td-has-header (Lighthouse, 4/12 runs 2026-12-16): in a data table
    // (has thead th or >=3 body rows) every body row must start with
    // <th scope="row"> so data cells have a row header. render.ts emits
    // this; the guard keeps a future template from regressing it.
    for (const tm of html.matchAll(/<table\b[^>]*>([\s\S]*?)<\/table>/gi)) {
      const inner = tm[1];
      const body = (inner.match(/<tbody\b[^>]*>([\s\S]*?)<\/tbody>/i) || [null, inner])[1];
      const rows = [...body.matchAll(/<tr\b[^>]*>\s*<(td|th)\b([^>]*)>/gi)];
      if (!/<thead\b/i.test(inner) && rows.length < 3) continue;
      for (const row of rows) {
        // 0130: a single cell spanning the whole table (loading/error row)
        // is not a data row and needs no row header.
        const cs = attr(row[2], "colspan");
        if (cs && +cs >= 2) continue;
        if (row[1].toLowerCase() !== "th" || (attr(row[2], "scope") || "").toLowerCase() !== "row") // 0153: scope='row' false-failed
          fail("table — body row without th scope=row (td-has-header)", url);
      }
    }
    const pageIds = new Set();
    let labelForSet = null;
    {
      const seen = pageIds, dup = new Set();
      for (const m of html.matchAll(/(?<![-\w])id\s*=\s*(?:"([^"]+)"|'([^']+)')/gi)) { // 0150: single-quoted ids escaped duplicate/aria-target census
        const idv = m[1] ?? m[2];
        if (seen.has(idv)) dup.add(idv); else seen.add(idv);
      }
      for (const id of dup) fail(`#${id} — duplicate id`, url);
    }

    // Single tag pass (speed, 2027-01-02): the checks below used to be
    // ~15 separate full-page regex scans (div/span, tabindex, a, img x2,
    // th, role=img, aria-expanded, dialog, aria-token validity, iframe,
    // label, button, input x3, svg, canvas, autofocus, aria refs, and
    // the aria-hidden focusable stack). Each check's logic is unchanged;
    // they now dispatch from one walk over the page's tags. Document
    // basics (html/title/meta/heading/summary) follow after the pass,
    // using the meta/canonical census collected during it.
    // PageSpeed residual guards 2026-12-17 (0055): aria-prohibited-attr
    // class (aria-label/labelledby on a plain div/span with no role — the
    // .dd-p dropdown panels shipped exactly this), positive tabindex
    // (tab-order hijack), target=_blank without rel=noopener, and <img>
    // without width+height (unsized-images / CLS; icons.ts + Base emit both).
    // 2026-12-17 (0117): every <th> carries an explicit scope (the
    // scope=col/row sweep must not regress template by template),
    // role="img" must have an accessible name (the #chart fix), and an
    // aria-expanded control must name what it expands (aria-controls;
    // the catmore button shipped without it).
    // 2026-12-17 (0126): a dialog must have an accessible name (apppop
    // carries aria-label; an unnamed aria-modal is announced as bare
    // "dialog").
    // 0130: aria state values must be valid tokens (an
    // aria-expanded="yes" is announced as collapsed by some AT);
    // javascript: hrefs are a best-practices/security defect class.
    // 0134: label-for must point at an id on the page (dangling label =
    // unlabelled control, the aria-ref class for native labels); a button
    // with no type defaults to submit inside any form it lands in; an
    // empty href reloads the page; a hidden-attribute interactive input
    // (the my-gold file import) is keyboard-unreachable behind its label.
    // 0139: a honeypot (.hp) must be invisible to AT as well as to the
    // keyboard — the AssetPage alert honeypot shipped tabindex=-1 without
    // aria-hidden, so screen readers met an unlabelled text field (the
    // contact/developers honeypots already carried both). An email input
    // without autocomplete loses the autofill the other three forms have
    // (WCAG 1.3.5 identify-input-purpose). A decorative <svg> must be
    // aria-hidden, or named via role="img" + aria-label/labelledby —
    // every shipped svg is decorative and already aria-hidden.
    // 0143: a decorative <canvas> follows the svg rule — aria-hidden, or
    // named via role="img" + aria-label/labelledby (the two splash canvases
    // are aria-hidden; the chart canvas is client-created inside #chart).
    // And every <img> decodes async like the rest of the site — the partners
    // badge preview/snippet were the last holdouts; the snippet rides in a
    // <textarea> as literal markup, so this guard covers copied code too.
    // 0147: autofocus steals focus/screen-reader position on load;
    // census before adding: nowhere in templates. (Meta-refresh guard
    // lives at the redirect-stub skip above.)
    // Focusable content inside aria-hidden: ancestor stack; void
    // elements never push. An element is exempt only when it itself
    // carries tabindex="-1" (out of the tab order).
    labelForSet = new Set();
    const metaTags = [];
    let canonicalCount = 0;
    const fieldCandidates = [];
    {
      const VOID = new Set(["area","base","br","col","embed","hr","img","input","link","meta","param","source","track","wbr"]);
      const stack = []; // {tag, hidden}
      let hiddenDepth = 0;
      for (const m of html.matchAll(/<(\/?)([a-zA-Z][\w-]*)\b([^>]*)>/g)) {
        const closing = m[1] === "/", tag = m[2].toLowerCase(), attrs = m[3];
        if (closing) {
          for (let i = stack.length - 1; i >= 0; i--) if (stack[i].tag === tag) { for (let j = i; j < stack.length; j++) if (stack[j].hidden) hiddenDepth--; stack.length = i; break; }
          continue;
        }
        // 2026-12-17 (0123): aria-controls / aria-labelledby must point at an
        // id that exists on the same page (a dangling reference is announced
        // as controlling/labelling nothing — the catmore aria-controls fix
        // class, one step further). Empty values fail too: presence alone was
        // previously counted as an accessible name by hasAriaName below.
        for (const ref of ["aria-controls", "aria-labelledby", "aria-describedby"]) { // 0126: describedby dangling/empty is the same defect class (mk-src in render.ts is the live example)
          const v = attr(attrs, ref);
          if (v == null) continue;
          const tokens = v.split(/\s+/).filter(Boolean);
          if (!tokens.length) fail(sigOf(tag, attrs, `${ref} is empty`), url);
          for (const tok of tokens) if (!pageIds.has(tok))
            fail(sigOf(tag, attrs, `${ref} target #${tok} does not exist on page`), url);
        }
        if ((tag === "div" || tag === "span") && /\baria-(label|labelledby)\s*=/i.test(attrs) && !/\brole\s*=/i.test(attrs))
          fail(sigOf(tag, attrs, "aria-label on element with no role (aria-prohibited-attr)"), url);
        {
          const ti = attr(attrs, "tabindex");
          if (ti != null && /^\d+$/.test(ti) && +ti > 0) // 0153: tabindex='1' escaped
            fail(sigOf(tag, attrs, "positive tabindex"), url);
        }
        for (const [name, ok] of [["aria-expanded", ["true", "false"]], ["aria-pressed", ["true", "false", "mixed"]], ["aria-current", ["true", "false", "page", "step", "location", "date", "time"]]]) {
          const v = attr(attrs, name);
          if (v != null && !ok.includes(v.trim().toLowerCase()))
            fail(sigOf(tag, attrs, `${name}="${v}" is not a valid token`), url);
        }
        if (/\baria-expanded\s*=/i.test(attrs) && !(attr(attrs, "aria-controls") || "").trim())
          fail(sigOf(tag, attrs, "aria-expanded without aria-controls"), url);
        {
          const role = (attr(attrs, "role") || "").toLowerCase();
          if (role === "img") { // 0153: role='img' escaped the name guard
            const al = attr(attrs, "aria-label");
            if ((!al || !al.trim()) && !/\baria-labelledby\s*=/i.test(attrs))
              fail(sigOf(tag, attrs, 'role="img" with no accessible name'), url);
          } else if (role === "dialog" || role === "alertdialog") {
            const al = attr(attrs, "aria-label");
            if ((!al || !al.trim()) && !(attr(attrs, "aria-labelledby") || "").trim())
              fail(sigOf(tag, attrs, 'role="dialog" with no accessible name'), url);
          }
        }
        if (tag === "a") {
          if ((attr(attrs, "target") || "").toLowerCase() === "_blank" && !/\bnoopener\b/i.test(attr(attrs, "rel") || "")) // 0153: target='_blank' escaped
            fail(sigOf("a", attrs, "target=_blank without rel=noopener"), url);
          const href = attr(attrs, "href");
          if (href != null && !href.trim()) fail(sigOf("a", attrs, "empty href"), url);
          if (href && /^\s*javascript:/i.test(href)) fail(sigOf("a", attrs, "javascript: href"), url);
        } else if (tag === "img") {
          if (!/\bwidth\s*=/i.test(attrs) || !/\bheight\s*=/i.test(attrs))
            fail(sigOf("img", attrs, "img without width+height (unsized-images/CLS)"), url);
          // 2026-12-17 (0108): alt attribute must exist (empty alt="" is the
          // deliberate decorative marker; a missing alt is read as the file
          // name by assistive tech — image-alt audit class).
          if (!/\balt\s*=/i.test(attrs))
            fail(sigOf("img", attrs, "img without alt attribute (image-alt)"), url);
          if ((attr(attrs, "decoding") || "").toLowerCase() !== "async")
            fail(sigOf("img", attrs, "img without decoding=async"), url);
        } else if (tag === "th") {
          if (!/^(col|row|colgroup|rowgroup)$/i.test(attr(attrs, "scope") || "")) // 0153: scope='col' false-failed
            fail(sigOf("th", attrs, "th without scope (td-has-header)"), url);
        } else if (tag === "button") {
          if (!/^(button|submit|reset)$/i.test(attr(attrs, "type") || "")) // 0153: type='button' false-failed
            fail(sigOf("button", attrs, "button without explicit type"), url);
        } else if (tag === "label") {
          const forId = attr(attrs, "for"); // 0153: for='x' escaped the dangling-label guard
          if (forId) labelForSet.add(forId);
          if (forId && !pageIds.has(forId)) fail(`label — for="#${forId}" target does not exist on page`, url);
        } else if (tag === "input") {
          const type = (attr(attrs, "type") || "text").toLowerCase();
          if (type !== "hidden" && /(^|\s)hidden(\s|=|$)/i.test(attrs))
            fail(sigOf("input", attrs, "interactive input with hidden attribute (keyboard-unreachable)"), url);
          const cls = attr(attrs, "class") || "";
          if (/(^|\s)hp(\s|$)/.test(cls) && (attr(attrs, "aria-hidden") !== "true" || attr(attrs, "tabindex") !== "-1"))
            fail(sigOf("input", attrs, "honeypot without aria-hidden=true + tabindex=-1"), url);
          if (type === "email" && !attr(attrs, "autocomplete"))
            fail(sigOf("input", attrs, "email input without autocomplete (identify-input-purpose)"), url);
          if (type !== "hidden" && (attr(attrs, "aria-hidden") || "").toLowerCase() !== "true")
            fieldCandidates.push(["input", attrs, m.index]);
        } else if (tag === "select" || tag === "textarea") {
          fieldCandidates.push([tag, attrs, m.index]);
        } else if (tag === "svg" || tag === "canvas") {
          if (attr(attrs, "aria-hidden") !== "true") {
            const named = (attr(attrs, "role") || "").toLowerCase() === "img" && ((attr(attrs, "aria-label") || "").trim() || attr(attrs, "aria-labelledby"));
            if (!named) fail(sigOf(tag, attrs, `${tag} neither aria-hidden nor named role=img`), url);
          }
        } else if (tag === "iframe") {
          const t = attr(attrs, "title");
          if (!t || !t.trim()) fail(sigOf("iframe", attrs, "iframe without title (frame-title)"), url);
        } else if (tag === "meta") {
          metaTags.push(m[0]);
        } else if (tag === "link") {
          if ((attr(attrs, "rel") || "").toLowerCase() === "canonical") canonicalCount++; // 0153: rel='canonical' duplicates escaped
        }
        if ((tag === "input" || tag === "select" || tag === "textarea" || tag === "button" || tag === "a") && /\bautofocus\b/i.test(attrs))
          fail(sigOf(tag, attrs, "autofocus steals focus on load"), url);
        const selfHidden = (attr(attrs, "aria-hidden") || "").toLowerCase() === "true";
        const inHidden = selfHidden || hiddenDepth > 0;
        if (inHidden) {
          const ti = attr(attrs, "tabindex");
          const focusable =
            (tag === "a" && /\bhref\s*=/i.test(attrs)) ||
            tag === "button" || tag === "select" || tag === "textarea" ||
            (tag === "input" && (attr(attrs, "type") || "text").toLowerCase() !== "hidden") ||
            (ti != null && Number(ti) >= 0);
          if (focusable && !(ti != null && Number(ti) < 0))
            fail(sigOf(tag, attrs, "focusable inside aria-hidden"), url);
        }
        if (!VOID.has(tag) && !/\/\s*$/.test(attrs)) { stack.push({ tag, hidden: selfHidden }); if (selfHidden) hiddenDepth++; }
      }
    }

    // PageSpeed residual guards 2026-12-17 (0113): document basics that
    // Lighthouse audits directly (html-has-lang, document-title,
    // meta-viewport, frame-title) plus the meta-description <=160 rule —
    // the root page hardcoded 229 chars outside the central clamp, so the
    // gate now covers every built page, root included. A first-CI hit on
    // a bypassing template means fix that template, not weaken the gate.
    // And every built page declares its charset (Base/root/404/offline
    // all do); without it the browser guesses the encoding of 97 languages.
    {
      const htmlTag = html.match(/<html\b([^>]*)>/i);
      if (!htmlTag || !(attr(htmlTag[1], "lang") || "").trim()) // 0153: lang='en' false-failed
        fail("html — missing lang attribute (html-has-lang)", url);
      const title = html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i);
      if (!title || !textOf(title[1])) fail("title — missing or empty (document-title)", url);
      const viewport = metaTags.find((m) => (attr(m, "name") || "").toLowerCase() === "viewport"); // 0153: name='viewport' read as missing
      if (!viewport) fail("meta viewport — missing (meta-viewport)", url);
      else {
        const content = attr(viewport, "content") || "";
        if (/user-scalable\s*=\s*(no|0)/i.test(content))
          fail("meta viewport — user-scalable disabled (meta-viewport)", url);
        const maxScale = content.match(/maximum-scale\s*=\s*([\d.]+)/i);
        if (maxScale && +maxScale[1] < 5)
          fail("meta viewport — maximum-scale < 5 (meta-viewport)", url);
      }
      const desc = metaTags.find((m) => (attr(m, "name") || "").toLowerCase() === "description");
      if (!desc) fail("meta description — missing (meta-description)", url);
      else {
        const content = attr(desc, "content") || "";
        if (!content.trim()) fail("meta description — empty (meta-description)", url);
        else if ([...content].length > 160)
          fail(`meta description — ${[...content].length} chars > 160`, url);
      }
      // 2026-12-17 (0126): a heading must not be empty (empty-heading audit;
      // heading ORDER is deliberately not gated here — template-by-template
      // order fixes are outside this package and would block the upload).
      for (const m of html.matchAll(/<h([1-6])\b[^>]*>([\s\S]*?)<\/h\1>/gi)) {
        if (!textOf(m[2])) fail(`h${m[1]} — empty heading`, url);
      }
      // 0130: summary is the disclosure control — an empty one is an
      // unnamed button.
      for (const m of html.matchAll(/<summary\b([^>]*)>([\s\S]*?)<\/summary>/gi)) {
        const al = attr(m[1], "aria-label");
        if ((!al || !al.trim()) && !textOf(m[2])) fail(sigOf("summary", m[1], "summary with no accessible name"), url);
      }
      // 0130: exactly one title/canonical/viewport — duplicates make
      // crawlers pick arbitrarily (only Base/root/404 emit these).
      if ((html.match(/<title\b/gi) || []).length > 1) fail("title — more than one <title>", url);
      if (canonicalCount > 1) fail("link — more than one canonical", url);
      if (metaTags.filter((m) => (attr(m, "name") || "").toLowerCase() === "viewport").length > 1) fail("meta viewport — more than one", url);
      if (!metaTags.some((m) => /\bcharset\s*=/i.test(m))) fail("meta charset — missing", url);
    }

    // label associations for this page
    const labelFor = labelForSet; // collected in the dangling-label pass above
    const labelSpans = [];
    for (const m of html.matchAll(/<label\b[^>]*>([\s\S]*?)<\/label>/gi)) labelSpans.push([m.index, m.index + m[0].length, m[1]]);
    const wrappingLabelText = (pos) => {
      for (const [a, b, inner] of labelSpans) {
        if (pos >= a && pos <= b) {
          // The label's OWN text only: strip the controls it wraps first,
          // so a <select>'s option text cannot impersonate a label (the
          // "&nbsp;"-label defect this gate exists to catch).
          const own = inner
            .replace(/<select\b[\s\S]*?<\/select>/gi, " ")
            .replace(/<textarea\b[\s\S]*?<\/textarea>/gi, " ")
            .replace(/<input\b[^>]*>/gi, " ")
            .replace(/<button\b[\s\S]*?<\/button>/gi, " ");
          return textOf(own);
        }
      }
      return null;
    };
    const hasAriaName = (attrs) => {
      const al = attr(attrs, "aria-label");
      if (al != null && al.trim()) return true;
      if (/\baria-labelledby\s*=/i.test(attrs)) return true;
      return false;
    };

    // buttons and links: accessible name from aria, content, or title
    for (const [tag, re, kind] of [
      ["button", /<button\b([^>]*)>([\s\S]*?)<\/button>/gi, "button with no accessible name"],
      ["a", /<a\b([^>]*)>([\s\S]*?)<\/a>/gi, "link with no accessible name"],
    ]) {
      for (const m of html.matchAll(re)) {
        const attrs = m[1];
        if (tag === "a" && !/\bhref\s*=/i.test(attrs)) continue;
        if (tag === "button") buttons++; else links++;
        if (hasAriaName(attrs)) continue;
        if (textOf(m[2])) continue;
        const ti = attr(attrs, "title");
        if (ti != null && ti.trim()) continue;
        fail(sigOf(tag, attrs, kind), url);
      }
    }

    // form fields: programmatic label required
    const checkField = (tag, attrs, pos) => {
      fields++;
      if (hasAriaName(attrs)) return;
      const id = attr(attrs, "id");
      if (id && labelFor.has(id)) return;
      const wrapped = wrappingLabelText(pos);
      if (wrapped) return;
      if (tag === "input") {
        const type = (attr(attrs, "type") || "text").toLowerCase();
        if (["submit", "button", "reset"].includes(type)) {
          const v = attr(attrs, "value");
          if (v != null && v.trim()) return;
        }
      }
      fail(sigOf(tag, attrs, "field with no label"), url);
    };
    for (const [tag, attrs, pos] of fieldCandidates) checkField(tag, attrs, pos);
  }
}

if (IS_SHARD) {
  console.log("A11Y_SHARD_STATE " + JSON.stringify({
    pages, buttons, links, fields, hiddenRuleFound,
    cssAriaAttrs: [...cssAriaAttrs], liveAriaAttrs: [...liveAriaAttrs],
    partnersPages, counts, worldBuild, zhHant,
    seen: [...seen.entries()].map(([tag, v]) => [tag, v[0], v[1]]),
    failures: [...failures.entries()].map(([sig, v]) => [sig, v.count, v.example, v.order]),
  }));
  process.exit(0);
}
currentFileIndex = Number.MAX_SAFE_INTEGER;
// Inline (unsharded) census: seen values are [page, fileIndex] pairs.
for (const [tag, v] of seen) if (Array.isArray(v)) seen.set(tag, v[0]);

// 2026-12-21: the standalone 404 template carries its own <style>, so
// the site-wide 48px touch floor (global.css, gated in check-seo) never
// reached it — brand/nav/cta/link targets shipped at 44px (nav links
// exactly 44: 15px*1.6 line + 20px padding). Pin the floor on the built
// 404 itself so a standalone-style edit cannot drop it again.
{
  const f404 = path.join(DIST, "404.html");
  if (!fs.existsSync(f404)) fail("404.html \u2014 missing from dist", "(dist)");
  else {
    const css404 = [...fs.readFileSync(f404, "utf8").matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)].map((m) => m[1]).join("\n");
    for (const sel of [".skip", ".lg", ".nav a", ".cta", ".links a"]) {
      const block = css404.match(new RegExp(sel.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\s*\\{([^}]*)\\}"));
      if (!block || !/min-height\s*:\s*48px/.test(block[1]))
        fail(`404 ${sel} \u2014 touch target below the 48px floor`, "/404.html");
    }
    if (/min-height\s*:\s*44px/.test(css404))
      fail("404 \u2014 min-height:44px touch floor regressed (site floor is 48px)", "/404.html");
  }
}


  if (!partnersPages) fail("no /{lang}/partners/ page in dist — the partners JSON-LD pin was not exercised", "(dist)");
  else console.log(`check-a11y: partners JSON-LD pin exercised on ${partnersPages} page(s)`);
  for (const fam of families) {
    const required = fam.name === "cities" || fam.name === "city" ? worldBuild : true;
    if (required && !counts[fam.name])
      fail(`no ${fam.name} page in dist — the locale inLanguage pin was not exercised for that family`, "(dist)");
  }
  console.log(`check-a11y: locale inLanguage pin exercised on ${families.map((f) => `${f.name}=${counts[f.name]}`).join(" ")} page(s)${worldBuild ? " (world build)" : ""}`);
  const walkXml = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walkXml(p);
      else if (e.name.endsWith(".xml")) collect(fs.readFileSync(p, "utf8"), "/" + path.relative(DIST, p).split(path.sep).join("/"));
    }
  };
  walkXml(DIST);
  for (const [tag, v] of seen) if (Array.isArray(v)) seen.set(tag, v[0]);
  for (const [tag, page] of seen) {
    if (tag === "x-default") continue;
    try { Intl.getCanonicalLocales(tag); }
    catch { fail(`invalid BCP 47 language tag "${tag}" in hreflang/<html lang> (engines drop it; zh-tw-<CC> must be zh-Hant-<CC>)`, page); }
  }
  if (!zhHant) fail("no zh-Hant-<CC> hreflang alternate in dist — BCP 47 pin not exercised for the zh-tw country clusters (HK/TW/MO)", "(dist)");
  console.log(`check-a11y: BCP 47 pin validated ${seen.size} distinct hreflang/html-lang tag(s), zh-Hant-<CC> alternates=${zhHant}`);
if (!hiddenRuleFound) fail("css — global [hidden]{display:none!important} rule missing (hidden attribute loses to component display rules)", "(dist css)");
for (const a of [...cssAriaAttrs].sort())
  if (!liveAriaAttrs.has(a)) fail(`css — [${a}] state selector matches no built HTML/JS (dead aria-state selector)`, "(dist css)");
console.log(`check-a11y: ${pages} pages, ${buttons} buttons, ${links} links, ${fields} form fields checked`);
if (!pages) { console.log("check-a11y: no pages found — gate not exercised"); process.exit(1); }
if (failures.size) {
  const lines = [...failures.entries()].sort((a, b) => b[1].count - a[1].count)
    .map(([sig, v]) => `${sig}: ${v.count} occurrence(s), e.g. ${v.example}`);
  console.log("FAIL\n" + lines.slice(0, 40).join("\n") + (lines.length > 40 ? `\n… and ${lines.length - 40} more signatures` : ""));
  process.exit(1);
}
console.log("OK");
