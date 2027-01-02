// Structured-data gate (Master Plan §6.1 + §6.4): validates every JSON-LD
// block in the built dist — parse validity, a closed per-type property
// contract, and visible-content consistency (FAQ text must be on the page,
// breadcrumb must end on the page itself, WebPage name must match <title>).
// Also enforces the §6.1 fabrication guard: no reviews / aggregateRating
// anywhere in any block. New schema types must be added to ALLOWED here
// deliberately — that is the §6.2 evaluation made executable.
// Usage (from web/): node scripts/check-schema.mjs [distDir]
import fs from "node:fs";
import path from "node:path";

const DIST = process.argv[2] || "dist";
// Product / SoftwareApplication (incl. Mobile/WebApplication) are
// deliberately NOT in the vocabulary: Product invites merchant-listing
// expectations (review, shipping, returns, GTIN) and SoftwareApplication
// requires a rating/review — none exist honestly on this site, and
// inventing them violates Google review/structured-data policy.
// API plans are a Service with an OfferCatalog instead (2026-12-13).
const ALLOWED = new Set(["Organization", "WebSite", "WebPage", "AboutPage", "ContactPage", "BreadcrumbList", "FAQPage", "Dataset", "DataCatalog", "ItemList", "Service", "WebAPI"]);
const ISO_DAY = /^\d{4}-\d{2}-\d{2}/;
const errs = [];
const typeCount = {};
let pages = 0, blocks = 0, nodes = 0, developersPages = 0;

const fail = (page, msg) => { if (errs.length < 400) errs.push(`${page}: ${msg}`); };

function decodeEntities(s) {
  return s.replace(/&(#x?[0-9a-fA-F]+|amp|lt|gt|quot|apos|nbsp);/g, (m, g) => {
    if (g === "amp") return "&"; if (g === "lt") return "<"; if (g === "gt") return ">";
    if (g === "quot") return '"'; if (g === "apos") return "'"; if (g === "nbsp") return " ";
    const code = g[1] === "x" || g[1] === "X" ? parseInt(g.slice(2), 16) : parseInt(g.slice(1), 10);
    return Number.isInteger(code) && code > 0 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff) ? String.fromCodePoint(code) : m; // out-of-range entity must not crash the guard
  });
}
const norm = (s) => decodeEntities(String(s ?? "")).replace(/\s+/g, " ").trim();

function visibleText(html) {
  return norm(html.replace(/<script[\s\S]*?<\/script>/gi, " ").replace(/<style[\s\S]*?<\/style>/gi, " ").replace(/<[^>]+>/g, " "));
}

function deepScan(node, page, trail) {
  if (Array.isArray(node)) { node.forEach((n, i) => deepScan(n, page, `${trail}[${i}]`)); return; }
  if (node && typeof node === "object") {
    for (const [k, v] of Object.entries(node)) {
      if (k === "aggregateRating" || k === "review") fail(page, `fabrication guard: "${k}" present at ${trail} (§6.1 forbids review markup)`);
      if (k === "@type" && (v === "AggregateRating" || v === "Review")) fail(page, `fabrication guard: @type ${v} at ${trail}`);
      // Merchant-fabrication guard: nothing here ships, there is no
      // merchant return policy and no GTIN/MPN/SKU product identity —
      // these fields must never be invented to silence GSC warnings.
      if (k === "shippingDetails" || k === "hasMerchantReturnPolicy" || k === "hasShippingService" || /^gtin/i.test(k) || k === "mpn" || k === "sku") fail(page, `merchant fabrication guard: "${k}" present at ${trail}`);
      if (k === "@type" && (v === "Product" || v === "SoftwareApplication" || v === "MobileApplication" || v === "WebApplication")) fail(page, `merchant fabrication guard: @type ${v} at ${trail} (use Service/WebPage — no honest rating/shipping/returns/GTIN exists)`);
      if ((k === "dateModified" || k === "datePublished") && v != null && !ISO_DAY.test(String(v))) fail(page, `${k} not ISO-dated at ${trail}: ${v}`);
      deepScan(v, page, `${trail}.${k}`);
    }
  }
}

// Canonical-host rule for JSON-LD (audit 2026-12-21): page families
// built their structured-data URLs from Astro.site (the BUILD host),
// while Base.astro canonicalises every page to its language's
// canonical host. English is built on both hosts (ar too, on the
// en/ar-only families), so the world copies' JSON-LD named
// world.radarprice.org URLs for pages whose canonical and hreflang
// cluster point at the apex — contradictory structured data for one
// page, the same defect class llms.txt fixed in 0655 and the
// crypto/my-gold/AssetPage JSON-LD already avoids via absLangUrl().
// The families below now derive `site` from absLangUrl(lang, "");
// this pins it in the built HTML: on those pages, every JSON-LD URL
// on either site host that addresses the page's own language (or the
// site root, e.g. isPartOf) must sit on the canonical link's origin.
// The layout's top-level Organization/WebSite nodes are pinned on
// EVERY page (Base.astro derives them from the canonical origin):
// url is exactly that origin + "/" and logo sits on it. The cities
// family is deliberately NOT in the list: its pages are canonical on
// world while their breadcrumb country-home and Dataset license name
// language-host pages by design — check-cities.mjs pins that split
// at the source instead.
const CANONICAL_HOST_FAMILIES = /^\/[^/]+\/(?:about|terms|privacy|disclaimer|cookies|contact|methodology|developers|news|data-deletion|currencies|status|widget)\/$|^\/[^/]+\/forecast\/gold\/$|^\/[^/]+\/compare\/(?:[^/]+\/)?$|^\/[^/]+\/[^/]+\/costs\/$/;
function checkCanonicalHost(node, page, ctx) {
  if (node["@type"] === "Organization" || node["@type"] === "WebSite") {
    if (!ctx.canonicalOrigin) { fail(page, "canonical-host guard: page has no absolute canonical link to compare JSON-LD against"); return; }
    if (node.url !== ctx.canonicalOrigin + "/") fail(page, `${node["@type"]} url on the wrong host: ${node.url} (canonical origin is ${ctx.canonicalOrigin})`);
    if (node.logo != null && !String(node.logo).startsWith(ctx.canonicalOrigin + "/")) fail(page, `${node["@type"]} logo on the wrong host: ${node.logo} (canonical origin is ${ctx.canonicalOrigin})`);
    return;
  }
  if (!CANONICAL_HOST_FAMILIES.test(page)) return;
  if (!ctx.canonicalOrigin) { fail(page, "canonical-host guard: page has no absolute canonical link to compare JSON-LD against"); return; }
  const lang = page.split("/")[1];
  const walk = (v, trail) => {
    if (typeof v === "string") {
      const m = v.match(/^https:\/\/(?:world\.)?radarprice\.org(\/[^\s"']*)?$/);
      if (m) {
        const pathname = m[1] || "/";
        if ((pathname === "/" || pathname.startsWith(`/${lang}/`)) && !v.startsWith(ctx.canonicalOrigin + "/") && v !== ctx.canonicalOrigin) {
          fail(page, `JSON-LD URL on the wrong host at ${trail}: ${v} (canonical origin is ${ctx.canonicalOrigin})`);
        }
      }
      return;
    }
    if (Array.isArray(v)) { v.forEach((x, i) => walk(x, `${trail}[${i}]`)); return; }
    if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) walk(x, `${trail}.${k}`);
  };
  walk(node, node["@type"] ?? "?");
}

function pagePathOf(file) {
  const rel = path.relative(DIST, file).replace(/\\/g, "/");
  if (rel === "index.html") return "/";
  if (rel.endsWith("/index.html")) return "/" + rel.slice(0, -"index.html".length);
  return "/" + rel.replace(/\.html$/, "/");
}

function checkNode(node, page, ctx) {
  const t = node["@type"];
  if (!t) { fail(page, "top-level node without @type"); return; }
  if (!ALLOWED.has(t)) { fail(page, `schema type not in the evaluated vocabulary: ${t} (§6.2 — evaluate and add deliberately)`); return; }
  typeCount[t] = (typeCount[t] || 0) + 1;
  const need = (...ks) => { for (const k of ks) if (node[k] == null || node[k] === "") fail(page, `${t} missing ${k}`); };
  if (t === "Organization" || t === "WebSite") need("name", "url");
  if (t === "WebPage" || t === "AboutPage" || t === "ContactPage") {
    need("name");
    if (ctx.title && node.name) {
      const nm = norm(node.name), ti = norm(ctx.title);
      if (!(ti === nm || ti.startsWith(nm) || nm.startsWith(ti))) fail(page, `WebPage name does not match <title>: "${nm}" vs "${ti}"`);
    }
  }
  if (t === "BreadcrumbList") {
    const el = node.itemListElement;
    if (!Array.isArray(el) || !el.length) { fail(page, "BreadcrumbList empty"); return; }
    el.forEach((li, i) => { if (li.position !== i + 1) fail(page, `BreadcrumbList position ${li.position} at index ${i}`); });
    const last = el[el.length - 1];
    if (last?.item) {
      let p; try { p = new URL(last.item).pathname; } catch { p = last.item; }
      if (decodeURIComponent(p) !== ctx.pagePath) fail(page, `BreadcrumbList ends at ${p}, page is ${ctx.pagePath}`);
    }
  }
  if (t === "FAQPage") {
    const el = node.mainEntity;
    if (!Array.isArray(el) || !el.length) { fail(page, "FAQPage without questions"); return; }
    for (const q of el) {
      if (!q.name || !q.acceptedAnswer?.text) { fail(page, "FAQPage question missing name/answer"); continue; }
      if (!ctx.text.includes(norm(q.name))) fail(page, `FAQ question not in visible content: ${norm(q.name).slice(0, 80)}`);
      if (!ctx.text.includes(norm(q.acceptedAnswer.text))) fail(page, `FAQ answer not in visible content: ${norm(q.acceptedAnswer.text).slice(0, 80)}`);
    }
  }
  if (t === "Dataset") {
    need("name", "license", "creator");
    if (typeof node.description !== "string" || node.description.length < 50) fail(page, `Dataset description under the 50-char standard (${node.description?.length ?? 0})`);
    if (node.variableMeasured != null && (!Array.isArray(node.variableMeasured) || !node.variableMeasured.length)) fail(page, "Dataset variableMeasured present but empty");
    if (Array.isArray(node.variableMeasured)) for (const vm of node.variableMeasured) if (typeof vm.value !== "number") fail(page, `Dataset variableMeasured non-numeric value: ${vm.name}`);
    if (node.distribution != null) {
      // schema.org distribution is a DataDownload or a LIST of them
      // (#835 methodology Local-Gap Dataset ships the list form, as in
      // Google's Dataset example). Reading the fields off the array
      // itself failed the world build on /en/methodology/ although the
      // entry carried both. Every entry is checked — a bad entry must
      // not hide behind a good one, and an empty list still fails.
      const dists = Array.isArray(node.distribution) ? node.distribution : [node.distribution];
      if (!dists.length) fail(page, "Dataset distribution present but empty");
      for (const d of dists) {
        if (!d?.contentUrl || !d?.encodingFormat) fail(page, "Dataset distribution missing contentUrl/encodingFormat");
      }
    }
  }
  if (t === "DataCatalog") {
    if (!Array.isArray(node.dataset) || !node.dataset.length) fail(page, "DataCatalog without dataset entries");
    else for (const d of node.dataset) {
      if (!d.name || !d.url) fail(page, "DataCatalog entry missing name/url");
      // GSC 2026-12-13: Google parses nested entries as Datasets too —
      // description (critical) + creator/license must be on each entry,
      // not only on the catalog. Negative-tested by removing each field.
      if (typeof d.description !== "string" || d.description.length < 50) fail(page, `DataCatalog Dataset entry description missing/under 50 chars: ${d.name}`);
      if (!d.creator) fail(page, `DataCatalog Dataset entry missing creator: ${d.name}`);
      if (!d.license) fail(page, `DataCatalog Dataset entry missing license: ${d.name}`);
    }
  }
  if (t === "ItemList") {
    if (node.itemListElement != null && (!Array.isArray(node.itemListElement) || !node.itemListElement.length)) fail(page, "ItemList present but empty");
    if (Array.isArray(node.itemListElement)) for (const el of node.itemListElement) {
      if (el?.["@type"] === "ExchangeRateSpecification") {
        if (!/^[A-Z]{3}$/.test(el.currency ?? "")) fail(page, `ExchangeRateSpecification bad currency: ${el.currency}`);
        const r = el.currentExchangeRate;
        if (!r || typeof r.price !== "number" || !(r.price > 0) || !/^[A-Z]{3}$/.test(r.priceCurrency ?? "")) fail(page, "ExchangeRateSpecification bad currentExchangeRate");
      }
    }
  }
  if (t === "Service") {
    need("name", "provider");
    const cat = node.hasOfferCatalog;
    if (cat != null) {
      const el = cat.itemListElement;
      if (!Array.isArray(el) || !el.length) fail(page, "Service hasOfferCatalog without offers");
      else for (const o of el) {
        if (!o.itemOffered?.name) fail(page, "Service offer missing itemOffered.name");
        const ps = o.priceSpecification;
        if (!ps || typeof ps.price !== "number" || !/^[A-Z]{3}$/.test(ps.priceCurrency ?? "")) fail(page, `Service offer bad priceSpecification: ${o.itemOffered?.name}`);
      }
    }
  }
  if (t === "WebAPI") need("name", "provider");
}

function walk(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const f = path.join(dir, e.name);
    if (e.isDirectory()) walk(f);
    else if (e.name.endsWith(".html")) checkFile(f);
  }
}

function checkFile(file) {
  pages++;
  const html = fs.readFileSync(file, "utf8");
  const page = pagePathOf(file);
  const title = (html.match(/<title>([\s\S]*?)<\/title>/) || [])[1] ?? "";
  const canonTag = (html.match(/<link\b[^>]*\brel\s*=\s*["']canonical["'][^>]*>/i) || [])[0] ?? "";
  const canonHref = (canonTag.match(/\bhref\s*=\s*["']([^"']+)["']/i) || [])[1] ?? "";
  let canonicalOrigin = "";
  try { canonicalOrigin = new URL(canonHref).origin; } catch { /* relative/absent canonical: the family guard above fails loud */ }
  const ctx = { title, text: null, pagePath: page, canonicalOrigin };
  const pageNodes = [];
  // Any attribute order/extra attrs/either quote: a JSON-LD block the guard
  // cannot see is a block it silently passes unchecked.
  const re = /<script\b[^>]*?(?<![-\w])type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let m;
  while ((m = re.exec(html))) {
    blocks++;
    let parsed;
    try { parsed = JSON.parse(m[1]); } catch (e) { fail(page, `JSON-LD does not parse: ${e.message.slice(0, 60)}`); continue; }
    const list = Array.isArray(parsed) ? parsed : [parsed];
    for (const node of list) {
      nodes++;
      pageNodes.push(node);
      const ctxOk = (Array.isArray(node["@context"]) ? node["@context"] : [node["@context"]]).some((c) => String(c ?? "").startsWith("https://schema.org"));
      if (!ctxOk) fail(page, `node @context is not schema.org: ${JSON.stringify(node["@context"])}`);
      deepScan(node, page, node["@type"] ?? "?");
      if (node["@type"] === "FAQPage" && ctx.text === null) ctx.text = visibleText(html);
      checkNode(node, page, ctx);
      checkCanonicalHost(node, page, ctx);
    }
  }
  // Developers page-identity pin (audit 2026-12-21): the all-language
  // developers family and its static en shadow carried WebAPI/
  // DataCatalog/FAQPage/Service nodes but no WebPage and no
  // BreadcrumbList. Exactly one of each now, named by the page title
  // without the " | Radar Price" <title> suffix, on the canonical
  // origin, with no dateModified (no checked date is printed) and no
  // aggregateRating (deepScan above already forbids it everywhere).
  if (/^\/[^/]+\/developers\/$/.test(page)) {
    developersPages++;
    const lang = page.split("/")[1];
    const wp = pageNodes.filter((n) => n["@type"] === "WebPage");
    const bc = pageNodes.filter((n) => n["@type"] === "BreadcrumbList");
    if (wp.length !== 1) fail(page, `developers pin: expected exactly 1 WebPage node, found ${wp.length}`);
    if (bc.length !== 1) fail(page, `developers pin: expected exactly 1 BreadcrumbList node, found ${bc.length}`);
    const wantName = norm(title).replace(/\s*\|\s*Radar Price$/, "");
    if (wp.length === 1) {
      const n = wp[0];
      if (norm(n.name) !== wantName) fail(page, `developers pin: WebPage name "${norm(n.name)}" != <title> without site suffix "${wantName}"`);
      if (typeof n.description !== "string" || !n.description.trim()) fail(page, "developers pin: WebPage description empty");
      if (n.inLanguage !== lang) fail(page, `developers pin: WebPage inLanguage "${n.inLanguage}" != page language "${lang}"`);
      if (!canonicalOrigin || n.url !== canonicalOrigin + page) fail(page, `developers pin: WebPage url "${n.url}" != canonical "${canonicalOrigin + page}"`);
      if (n.dateModified != null) fail(page, "developers pin: WebPage dateModified present but the page prints no checked date");
    }
    if (bc.length === 1) {
      const el = bc[0].itemListElement;
      if (!Array.isArray(el) || el.length !== 2) fail(page, `developers pin: BreadcrumbList must have 2 items, found ${Array.isArray(el) ? el.length : "none"}`);
      else {
        // Visibility audit 2026-12-23: breadcrumb home is the final
        // home-country page, not the redirecting /{lang}/ hub.
        if (!canonicalOrigin || !(el[0].item === canonicalOrigin + "/" || new RegExp(`^${canonicalOrigin}/${lang}/[a-z]{2}/$`).test(el[0].item || ""))) fail(page, `developers pin: breadcrumb home "${el[0].item}" is neither site root nor a home-country page ${canonicalOrigin}/${lang}/<cc>/`);
        if (!canonicalOrigin || el[1].item !== canonicalOrigin + page) fail(page, `developers pin: breadcrumb end "${el[1].item}" != canonical "${canonicalOrigin + page}"`);
        if (norm(el[1].name) !== wantName) fail(page, `developers pin: breadcrumb last name "${norm(el[1].name)}" != "${wantName}"`);
        if (!norm(el[0].name)) fail(page, "developers pin: breadcrumb home name empty");
      }
    }
    // Language pin (audit 2026-12-21): WebAPI/FAQPage/Service on this
    // family declared no inLanguage while WebPage/DataCatalog/Dataset
    // did — exactly one of each, declaring the page language.
    for (const type of ["WebAPI", "FAQPage", "Service"]) {
      const found = pageNodes.filter((n) => n["@type"] === type);
      if (found.length !== 1) fail(page, `developers pin: expected exactly 1 ${type} node, found ${found.length}`);
      else if (found[0].inLanguage !== lang) fail(page, `developers pin: ${type} inLanguage "${found[0].inLanguage}" != page language "${lang}"`);
    }
    for (const n of [...wp, ...bc]) {
      const walkUrls = (v) => {
        if (typeof v === "string" && /^https?:\/\//.test(v) && !v.startsWith("https://schema.org") && canonicalOrigin && !v.startsWith(canonicalOrigin + "/")) fail(page, `developers pin: ${n["@type"]} URL off canonical origin: ${v}`);
        else if (Array.isArray(v)) v.forEach(walkUrls);
        else if (v && typeof v === "object") Object.values(v).forEach(walkUrls);
      };
      walkUrls(n);
    }
  }
}

if (!fs.existsSync(DIST)) { console.log(`check-schema: no dist at ${DIST} — build first`); process.exit(1); }
walk(DIST);
const census = Object.entries(typeCount).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join(" · ");
if (!pages) { console.log("check-schema: no pages found — gate not exercised"); process.exit(1); } // 0320: empty dist passed OK
console.log(`check-schema: ${pages} pages, ${blocks} blocks, ${nodes} nodes — ${census}`);
console.log(`check-schema: developers pin on ${developersPages} pages`);
if (!developersPages) errs.push("developers pin: no /<lang>/developers/ page in dist — gate not exercised");
if (errs.length) { console.log("FAIL\n" + errs.slice(0, 40).join("\n") + (errs.length > 40 ? `\n… and ${errs.length - 40} more` : "")); process.exit(1); }
console.log("OK");
