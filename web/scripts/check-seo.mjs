// SEO surface checks (source-level): run from web/. Fails on any missing item.
// Verifies the templates/endpoints that generate the SEO surface for every page.
import fs from "node:fs";
let bad = 0;
const fail = (m) => { console.log("FAIL", m); bad++; };
const read = (p) => { try { return fs.readFileSync(p, "utf8"); } catch { return ""; } };
// Needles must be live code/markup, not comments: a commented-out canonical
// or verification meta previously satisfied every check below.
const stripComments = (s) => s.replace(/<!--[^]*?-->/g, "").replace(/\/\*[^]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
const readCode = (p) => stripComments(read(p));

const base = readCode("src/layouts/Base.astro");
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

const asset = readCode("src/components/AssetPage.astro");
for (const [label, needle] of [
  ["BreadcrumbList JSON-LD", "BreadcrumbList"], ["FAQPage JSON-LD", "FAQPage"],
  ["Dataset JSON-LD", '"Dataset"'], ["direct-answer block", 'class="card ans"'],
  ["x-default alternate", '"x-default"'],
  // Search-intent titles deepened 2026-12-24: currency NAME on every
  // priced asset page (not gold only), silver purity, forex pair names,
  // same-kind related order, tools/methodology links, publisher sameAs.
  ["currency-name title (all priced assets)", "view === \"asset\" && !tail && !isIdx"],
  ["silver purity title", 't(lang, "purity")'],
  ["forex pair currency names", "view === \"asset\" && tail && isFx"],
  ["tools/methodology links", 'id="tools-links"'],
  ["WebPage publisher sameAs", "publisher: { \"@type\": \"Organization\""],
  ["methodology significantLink", "significantLink"],
]) if (!asset.includes(needle)) fail(`AssetPage.astro missing ${label}`);

const robots = readCode("src/pages/robots.txt.ts");
for (const ua of ["Googlebot","Bingbot","Applebot","YandexBot","Baiduspider","Naverbot","Yeti","Seznambot","DuckDuckBot","GPTBot","OAI-SearchBot","ChatGPT-User","ClaudeBot","Claude-SearchBot","Claude-User","PerplexityBot","Perplexity-User","Google-Extended","CCBot","Applebot-Extended","Meta-ExternalAgent","Bytespider","Amazonbot","cohere-ai","Diffbot","FacebookBot","DuckAssistBot","MistralAI-Index","MistralAI-User","MistralAI-Training","YouBot","AI2Bot","GoogleOther","Meta-ExternalFetcher","BingPreview","Bravebot","OAI-AdsBot","Amzn-SearchBot","Amzn-User","Meta-WebIndexer","Google-Agent","Google-GeminiNotebook","Google-CloudVertexBot","Claude-Agent"])
  if (!robots.includes(`"${ua}"`)) fail(`robots.txt.ts crawler list missing ${ua}`);
if (!robots.includes("Sitemap:")) fail("robots.txt.ts missing Sitemap line");
// Remeasure 2026-12-18: apex live robots was the pre-audit copy (21 agents,
// zero Disallow) while world served the new one — the machine-path
// Disallow set and a short stale window are now guard-locked, and the
// static en/developers page (shadows [lang]) must carry the same
// ALL_LANGS hreflang cluster; ai.txt ships on both hosts so it must
// never name one host.
for (const d of ["/api/","/v1/","/embed/","/boot/","/i18n-data/"])
  if (!robots.includes(`"${d}"`)) fail(`robots.txt.ts DISALLOW missing ${d}`);
// Visibility audit 2026-12-22: og:image lives under /api/card/ inside the
// disallowed /api/ prefix — the exact Allow must stay, and nav anchors for
// assets with no page in a lite country must be omitted, never collapsed
// onto the country home (81/202 self-links measured on ka/ge/).
if (!robots.includes('"/api/card/"')) fail("robots.txt.ts ALLOW missing /api/card/ (og:image unfetchable)");
{
  const baseNav = readCode("src/layouts/Base.astro");
  if (baseNav.includes("assetHref(lang, country, a, allSlugs) ?? url(lang, country.code)"))
    fail("Base.astro navHref collapsed to country home (misleading self-links)");
  if (!baseNav.includes("priced(a) && navHref(a)"))
    fail("Base.astro nav lists must omit assets with no page in this country");
}
const enDev = readCode("src/pages/en/developers.astro");
if (!enDev.includes("ALL_LANGS.map")) fail("en/developers.astro hreflang alternates must use ALL_LANGS");
if (!enDev.includes("alternates={alternates}")) fail("en/developers.astro must pass alternates to Base");
// en/developers parity (2026-12-21): the static page shadows [lang] for
// English, so drift there is what English visitors actually get. It had
// silently kept the pre-credit-ladder plans table/FAQ (free = "5 assets
// or one category", starter/local scopes wrong, no monthly/bandwidth
// columns), lost the Capacitor app-note and the chk-form input
// attributes, and its <main id="dev"> broke Base's #main skip link.
// Pin the parity markers; the [lang] page + en dict are the truth.
for (const [needle, label] of [
  ['<main class="m" id="main" tabindex="-1"', "#main skip-link target"],
  ['id="app-note"', "Capacitor app-note"],
  ['$("app-note").hidden = false', "app-note unhide in Capacitor"],
  ["Credits / month", "monthly credits column"],
  ["Bandwidth / month", "bandwidth column"],
  ["All assets + local prices by country", "Local plan scope"],
  ["Precious metals, crypto, energy & currencies", "Starter plan scope"],
  ["X-Credits-Cost", "credit headers note"],
  ['name="token" required autocomplete="off" autocapitalize="off"', "chk-form token attributes"],
]) if (!enDev.includes(needle)) fail(`en/developers.astro lost parity: ${label}`);
for (const stale of ["1 category or 5 assets", "1 category or 25 assets", "Requests / day", 'id="dev"'])
  if (enDev.includes(stale)) fail(`en/developers.astro regressed to stale shadow copy: ${stale}`);
// Audit 2026-12-22: methodology/developers exist only on the main host,
// so ai.txt links those two absolute (relative 404s/redirects on
// world); every other host mention still fails — the file ships on
// both hosts and the rest must stay host-neutral.
for (const f of ["public/ai.txt", "public/.well-known/ai.txt"]) {
  const ai = read(f);
  for (const abs of ["https://radarprice.org/en/methodology/", "https://radarprice.org/en/developers/"])
    if (!ai.includes(abs)) fail(`${f} must link ${abs} absolute (main-host-only page)`);
  const neutral = ai.replaceAll("https://radarprice.org/en/methodology/", "").replaceAll("https://radarprice.org/en/developers/", "");
  if (/radarprice\.org|world\./.test(neutral)) fail(`${f} names one host outside the two absolute main-host links but ships on both`);
}
// 2026-12-19 audit: llms country links used langsFor(c)[0], which on the
// world build is the appended WORLD_FULL_LANGS entry (ka) for every
// English-main country — 49 countries pointed at /ka/<cc>/gold/. The
// main-language choice must go through mainLangFor(); and ai.txt must
// state that /mcp requires the x-api-key header (unauthenticated POST
// initialize returns 401 on both hosts and on api., measured live).
for (const f of ["src/pages/llms.txt.ts", "src/pages/llms-full.txt.ts"]) {
  const src = readCode(f);
  if (!src.includes("mainLangFor(c)")) fail(`${f} country language must use mainLangFor(c)`);
  if (/langsFor\(c\)\[0\]/.test(src)) fail(`${f} regressed to langsFor(c)[0] (world ka fallback)`);
}
for (const f of ["public/ai.txt", "public/.well-known/ai.txt"])
  if (!read(f).includes("x-api-key")) fail(`${f} must state /mcp requires the x-api-key header`);

for (const f of ["src/pages/sitemap.xml.ts", "src/pages/sitemap-[lang].xml.ts", "src/pages/llms.txt.ts", "src/pages/llms-full.txt.ts"])
  if (!fs.existsSync(f)) fail(`missing endpoint ${f}`);
const sm = readCode("src/pages/sitemap-[lang].xml.ts");
if (!sm.includes("lastmod")) fail("per-language sitemap missing lastmod");
if (!sm.includes("x-default")) fail("per-language sitemap missing x-default hreflang");
// City entries: x-default must be the en version of the same page (built
// from the per-page path builder p), not hardcoded to the cities index —
// the index target does not reciprocate and contradicts the HTML cluster.
if (/hreflang="x-default" href="\$\{HOST_BASE\.world\}\$\{url\("en", cc, "cities"\)\}/.test(sm))
  fail("sitemap city x-default hardcoded to cities index (must be p(\"en\") of the same page)");
if (!sm.includes('hreflang="x-default" href="${HOST_BASE.world}${p("en")}"'))
  fail("sitemap city x-default must be built from p(\"en\")");
// §7.2 gate: sitemap lastmod must be a data-derived content date, never the
// build date. Both sitemap endpoints derive it from the data snapshot
// (data.updated / per-item t) and neither may stamp the current date.
if (!sm.includes("data.updated")) fail("per-language sitemap lastmod is not derived from the data snapshot (§7.2)");
const smIndex = readCode("src/pages/sitemap.xml.ts");
if (!smIndex.includes("data.updated")) fail("sitemap index lastmod is not derived from the data snapshot (§7.2)");
for (const [f, src] of [["src/pages/sitemap-[lang].xml.ts", sm], ["src/pages/sitemap.xml.ts", smIndex]])
  if (/new Date\s*\(\s*\)|Date\.now\s*\(/.test(src)) fail(`${f} stamps the build date as lastmod (§7.2 forbids it)`);
// The real IndexNow key file ships in public/; a placeholder file must
// never be served again (no-placeholder rule, 2026-12-13 audit).
if (fs.existsSync("public/indexnow-placeholder.txt")) fail("stale IndexNow placeholder file is being served");
const keyFiles = fs.readdirSync("public").filter((f) => /^[0-9a-f]{32}\.txt$/.test(f));
if (!keyFiles.length) fail("missing real IndexNow key file in public/");
// IndexNow verifies ownership by fetching the key file: its body must be
// exactly the key (the filename stem), not merely a hex-named file.
for (const f of keyFiles)
  if (read(`public/${f}`).trim() !== f.slice(0, -4)) fail(`IndexNow key file public/${f} body does not equal its key`);
const headers = read("public/_headers"); // raw: the /* rule is a path pattern, not a comment
for (const h of ["X-Content-Type-Options", "Cache-Control"]) if (!headers.includes(h)) fail(`_headers missing ${h}`);
// PageSpeed 2026-12-19 post-publish guards: HSTS two-year floor (zone
// setting raised to match; preload stays an owner decision), enforced
// CSP subset present, and the last sub-44px tap targets keep their
// floors (mobile Accessibility 96 was exactly these).
if (!/Strict-Transport-Security: max-age=(63072000|[7-9]\d{7}|\d{9,})/.test(headers))
  fail("_headers HSTS max-age below the two-year floor");
// CSP reporting removed 2027-01-02: report-uri/report-to flooded the
// Render backend (11,864 reports/28 h of known trusted-types + ad-host
// residue). Pin the absence so it cannot silently return; the
// report-only policy and the enforced subset below stay required.
if (headers.includes("report-uri") || headers.includes("report-to") || headers.includes("Reporting-Endpoints"))
  fail("_headers: CSP reporting directives must stay removed (Render /csp-report flood, 2027-01-02)");
if (!headers.includes("Content-Security-Policy-Report-Only:"))
  fail("_headers lost the report-only CSP policy (console visibility)");
if (!headers.includes("Content-Security-Policy: object-src 'none'; base-uri 'self'; frame-ancestors 'self'; script-src-attr 'none'; form-action 'self'; manifest-src 'self'; img-src 'self' data: blob: https:; font-src 'self' https://fonts.gstatic.com data: blob:; media-src 'self' https://api.radarprice.org https: blob:"))
  fail("_headers lost the enforced CSP subset (script-src-attr 'none' + form-action/manifest/img/font/media — collector-clean directives)");
// Disabled-network hosts stay out of BOTH CSP headers (2026-12-20):
// Infolinks is INFOLINKS_ENABLED=false in lib/ads.ts and absent from
// ads.txt, so its hosts were removed from the report-only policy; a
// report-only allowlist for a network that never loads only widens the
// future enforced policy. Re-adding a host requires enabling the
// network in the same change (check-ads holds the conditional half).
if (headers.includes("infolinks.com"))
  fail("_headers names an Infolinks host while the network is disabled (INFOLINKS_ENABLED=false)");
// Same rule, same day: Cointraffic (COINTRAFFIC_ENABLED=false, absent
// from ads.txt) and the HilltopAds floating zones (inPagePush +
// videoSlider off since 2026-12-14, VAST on its own host) lost their
// report-only hosts too. check-ads holds the conditional half:
// re-adding a host requires enabling the network/format with it.
if (headers.includes("adsgravity.io"))
  fail("_headers names the Cointraffic host while the network is disabled (COINTRAFFIC_ENABLED=false)");
if (headers.includes("juvenilechoice.com"))
  fail("_headers names the HilltopAds floating-zone host while inPagePush/videoSlider are off");
// RUM 404 + Trusted Types report-only (2026-12-20): the manual CF beacon
// POSTed /cdn-cgi/rum -> 404 both hosts (console error); it stays out
// until the endpoint is verified, and its CSP hosts stay out with it.
// Trusted Types collects violations via the same report-only collector
// before any enforcement decision.
const baseAstro = read("src/layouts/Base.astro");
if (baseAstro.includes("beacon.min.js") || headers.includes("cloudflareinsights.com"))
  fail("cloudflareinsights beacon/CSP host re-added without verified /cdn-cgi/rum endpoint");
if (!headers.includes("require-trusted-types-for 'script'"))
  fail("_headers lost Trusted Types report-only directive");
const globalCss = read("src/styles/global.css");
// Touch floor must not be undone by Base body-prefixed rules (2026-12-21:
// they computed 44px live, Accessibility mobile 96) and the app bar must
// keep its three platform marks unshrunk beside the button (owner
// 2026-12-21: Apple cut, green button covering Android).
for (const sel of ["body .tk a.tk-i{display:inline-flex;align-items:center;min-height:48px}", "body .rg button,body .seg button{min-width:48px;min-height:48px}"])
  if (!baseAstro.includes(sel)) fail(`Base.astro lost 48px touch floor ${sel}`);
if (/body \.(rg|seg|tk|ft|nav|mnl)[^{]*\{[^}]*min-(height|width):44px/.test(baseAstro))
  fail("Base.astro body-prefixed 44px touch rule returned (beats global 48px floor)");
for (const sel of [".pwa .pw-ics{flex:none", ".pwa .pw-ic{flex:none;width:48px;height:48px", ".pwa .btn{flex:none"])
  if (!globalCss.includes(sel)) fail(`global.css lost app-bar no-cover rule ${sel}`);
// Live check 2026-12-23: app-strip QR caption must use the translated
// app_dl_qr string (it was the bare domain while the popup caption was
// translated), and ticker items need inner gap so name/price/unit do
// not render glued together.
if ((baseAstro.match(/<figcaption>\{t\(lang, "app_dl_qr"\)\}<\/figcaption>/g) || []).length !== 2)
  fail("Base.astro QR figcaption must use translated app_dl_qr in both app strip and popup");
if (!globalCss.includes(".tk a.tk-i{display:inline-flex;align-items:center;gap:6px;"))
  fail("global.css ticker item lost inner gap (name/price/unit glued)");
for (const sel of [".tk a.tk-i,.chip,.chip2", ".dd-si,.sr input{min-height:48px}", ".sel,.dd-b,.nvt,.share-btn,.sr button{min-height:48px}", ".chartfoot a{display:inline-flex;align-items:center;min-height:48px}", ".chk input{width:24px;height:24px}", ".hacts .share-btn{width:auto;min-width:48px;height:48px;flex:0 0 auto;white-space:nowrap}", ".hacts .wl-star{flex:0 0 auto}"])
  if (!globalCss.includes(sel)) fail(`global.css lost tap-target floor ${sel}`);

// PageSpeed final pass 2026-12-17 guards (meta cap, hreflang reciprocity,
// table scope, source-map decision). Each fails the build on regression.
// Restored 2026-12-17 audit-fix: the merged package tree had overwritten
// this file with a pre-#625 copy, silently dropping every guard below
// while the regressions they catch were present in the tree. Reads go
// through readCode so a commented-out needle cannot satisfy a guard.
if (!base.includes("const metaDesc =")) fail("Base.astro missing 160-char meta description cap");
if (!base.includes('name="description" content={metaDesc}')) fail("meta description not using capped metaDesc");
if (!base.includes('property="og:description" content={metaDesc}')) fail("og:description not using capped metaDesc");
// Hub pages generated per build-set language exist across BOTH hosts, so
// their hreflang cluster must list ALL_LANGS; LANG_CODES (build set only)
// breaks reciprocity between the two hosts.
for (const f of ["src/pages/[lang]/currencies.astro", "src/pages/[lang]/developers.astro", "src/pages/[lang]/forecast/gold.astro", "src/pages/[lang]/my-gold.astro", "src/pages/[lang]/news.astro", "src/pages/[lang]/p/index.astro"]) {
  const src = readCode(f);
  if (!src.includes("ALL_LANGS.map")) fail(`${f} hreflang alternates must use ALL_LANGS (reciprocity across hosts)`);
  if (/alternates = \[\.\.\.LANG_CODES\.map/.test(src)) fail(`${f} hreflang alternates regressed to LANG_CODES`);
}
// City pages: full cluster incl. en, absolute on the world host, x-default.
// Rule corrected 2026-12-17 audit-fix: cityLangs() on the world build is
// exactly {en} ∪ world-host languages, so two forms are both complete —
// (a) every cityLang at HOST_BASE.world + url(…), or (b) the world-host
// languages (relative hrefs, which Base altHref resolves to the world
// host) PLUS an explicit en-<CC> self-alternate and x-default as absolute
// world URLs. The old textual rule banned form (b) outright even though
// the audit diff had added the en/x-default pushes that make it correct;
// what must still fail is a world-only filter with NO en self-alternate.
for (const f of ["src/pages/[lang]/[country]/cities/index.astro", "src/pages/[lang]/[country]/cities/[city].astro"]) {
  const src = readCode(f);
  const enWorld = src.includes("HOST_BASE.world + url(") || /world\.radarprice\.org" \+ url\("en"/.test(src);
  if (!enWorld) fail(`${f} city alternates must carry the en self-alternate as an absolute world-host URL`);
  if (!src.includes('"x-default"')) fail(`${f} city alternates missing x-default`);
  if (src.includes('hostOf(l) === "world"') && !/alternates\.push\(\{ hreflang: `en-/.test(src))
    fail(`${f} city alternates regressed to world-languages-only (breaks en self-reference)`);
}
// Root/404/manifest descriptions are static strings: cap them at 160 chars.
for (const f of ["src/pages/index.astro", "src/pages/404.astro"]) {
  for (const m of readCode(f).matchAll(/name="description" content="([^"]*)"|property="og:description" content="([^"]*)"/g))
    if ((m[1] ?? m[2]).length > 160) fail(`${f} static description exceeds 160 chars`);
}
// Manifest is a per-host endpoint since 2026-12-23 (static shortcuts
// 301'd cross-host on world after the en handover); a static file back
// in public/ would shadow it with the broken shortcuts.
if (fs.existsSync("public/manifest.webmanifest")) fail("static public/manifest.webmanifest shadows the per-host endpoint");
{
  const man = readCode("src/pages/manifest.webmanifest.ts");
  const desc = man.match(/description:\s*\n?\s*"([^"]*)"/)?.[1] ?? "";
  if (!desc || desc.length > 160) fail("manifest description missing or exceeds 160 chars");
  const bg = man.match(/background_color: "([^"]*)"/)?.[1];
  const theme = man.match(/theme_color: "([^"]*)"/)?.[1];
  if (!bg || bg !== theme) fail("manifest background_color must match theme_color");
}
// No public source maps (20,000-file cap + source exposure); the
// valid-source-maps diagnostic failure is accepted deliberately.
if (!readCode("astro.config.mjs").includes("sourcemap: false")) fail("astro.config.mjs must keep sourcemap: false explicit");
// PageSpeed 2026-12-19: render-blocking CSS + preconnect budget (>4 audit).
if (!readCode("astro.config.mjs").includes('inlineStylesheets: "always"')) fail("astro.config.mjs must inline stylesheets (render-blocking audit)");
for (const f of ["src/layouts/Base.astro", "src/pages/index.astro"]) {
  const n = (readCode(f).match(/rel="preconnect"/g) || []).length;
  if (n > 2) fail(`${f} has ${n} preconnects (budget 2; ad networks add their own)`);
}
// Every table header cell carries scope (col/row) — td-has-header audit.
const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(`${dir}/${e.name}`) : [`${dir}/${e.name}`]);
for (const f of walk("src").filter((f) => /\.(astro|ts)$/.test(f)))
  for (const m of readCode(f).matchAll(/<th(?=[\s>])[^>]*>/g))
    if (!/\bscope=/.test(m[0])) fail(`${f} table header without scope: ${m[0].slice(0, 60)}`);

// Phase 1 audit guards (2026-12-19): Nu errors, header scope, sitemap
// editorial lastmod, root canonical chain, llms world lead, manifest
// shortcuts — each was a live finding, lock the fix in source.
for (const f of walk("src").filter((f) => /\.(astro|ts)$/.test(f))) {
  const src = readCode(f);
  if (src.includes("<time>&nbsp;</time>")) fail(`${f} placeholder <time> with no datetime (Nu error)`);
  if (f !== "src/layouts/Base.astro" && src.includes("<noscript><style>#hist")) fail(`${f} noscript style outside <head> (Nu error)`);
}
// #936 added the no-JS share-row reveal to the same head noscript block;
// pin BOTH rules so neither the hist hide nor the share reveal can drop.
if (!base.includes("<noscript><style>#hist,#khist{display:none}#share-row{display:flex!important}</style></noscript>")) fail("Base.astro head noscript hist/share rule missing");
if (/clip:rect/.test(read("src/styles/global.css"))) fail("global.css deprecated clip:rect returned (use clip-path)");
const hdrs = read("public/_headers");
if (!hdrs.includes("! Access-Control-Allow-Origin")) fail("_headers must detach ACAO:* from static/HTML");
// 405 Allow (2026-12-24): Pages 405s non-GET/HEAD on static assets
// with an empty body and no Allow (RFC 9110 requires Allow on 405);
// the /* Allow below is what reaches that Pages-generated 405, since
// it already carried the /* security headers live. Pin exactly one
// truthful value: OPTIONS is itself 405 on static paths, so listing
// it (or any write method) would lie, and a second Allow rule would
// be comma-joined by Pages into a duplicated method list.
{
  const allows = [...hdrs.matchAll(/^\s+Allow:\s*(.+)$/gm)].map((m) => m[1].trim());
  if (JSON.stringify(allows) !== JSON.stringify(["GET, HEAD"]))
    fail(`_headers Allow must be exactly one "GET, HEAD" (static 405 contract); found: ${allows.join(" | ") || "none"}`);
}
// CORP same-site is HTML-scoped only, so share-card/og/icon images
// stay loadable cross-origin. Pin the exact selector set, not just a
// count: /*.html + /*/ + / are the HTML documents and /offline is the
// extensionless HTML fallback (#790 — neither /*.html nor /*/ matches
// it). A count-only pin broke every Pages build when #790 added the
// legitimate fourth rule (#812 raised the count to 4), and a count
// alone still passes if a rule moves from an HTML selector to /*.
{
  const corpSelectors = [];
  let selector = null;
  for (const line of hdrs.split("\n")) {
    if (!line.trim() || line.trimStart().startsWith("#")) continue;
    if (!/^\s/.test(line)) selector = line.trim();
    else if (/^\s+Cross-Origin-Resource-Policy:\s*same-site\s*$/.test(line) && selector)
      corpSelectors.push(selector);
  }
  const expected = ["/*.html", "/*/", "/", "/offline"];
  if (JSON.stringify(corpSelectors) !== JSON.stringify(expected))
    fail(`_headers CORP same-site must stay HTML-scoped (${expected.join(", ")}); found: ${corpSelectors.join(", ") || "none"}`);
}
if (!/^\/offline\n  Cross-Origin-Resource-Policy: same-site\n  Cache-Control: public, max-age=0, s-maxage=900, stale-if-error=86400$/m.test(hdrs)) fail("_headers /offline HTML contract (CORP + cache) missing");
const smap = readCode("src/pages/sitemap-[lang].xml.ts");
if (!/EDITORIAL_DATE = "\d{4}-\d{2}-\d{2}"/.test(smap) || !smap.includes("lm(e.endsWith")) fail("sitemap editorial lastmod missing");
// Lastmod honesty 2026-12-23: no snapshot-day fallback for assets/cities,
// costs pages carry their newest source date, non-editorial extras omit.
for (const needle of ["const costsDay = (cc: string)", 's === "costs" ? costsDay(c.code)', 'cityDate(cities.map((x) => x.items)) || ""'])
  if (!smap.includes(needle)) fail(`sitemap lastmod honesty pin missing: ${needle}`);
if (/sitemapLastmodDay\(data\.items\[a\.sym\]\?\.t\)\)\s*\|\|\s*dataDay/.test(smap)) fail("sitemap assetDay snapshot fallback returned (§7.2)");
const root = readCode("src/pages/index.astro");
// Brand root (visibility fix 2026-12-23): apex root self-canonical, world
// root canonicalises to the apex root — never back to /en/us/ (that gave
// the domain's strongest URL to a country page and left brand searches
// pageless), and no noscript meta-refresh (loops against self-canonical).
if (!root.includes('rel="canonical" href={absLangUrl("en", "/")}')) fail("root canonical must be the apex brand root /");
if (root.includes('rel="canonical" href={absLangUrl("en", "/en/us/")}')) fail("root canonical regressed to /en/us/");
if (/http-equiv="refresh"/.test(root)) fail("root noscript meta-refresh returned (brand root must serve its content)");
if (!root.includes("ORG_SAME_AS")) fail("root Organization sameAs missing (ORG_SAME_AS)");
for (const f of ["src/pages/llms.txt.ts", "src/pages/llms-full.txt.ts"])
  if (!readCode(f).includes("Languages on this host")) fail(`${f} world-language lead missing`);
{
  // Shortcuts must stay on the host that serves the manifest: en/us on
  // apex, ka/ge on world — never a hardcoded /en/ shortcut set for both.
  const man = readCode("src/pages/manifest.webmanifest.ts");
  if (!man.includes('CURRENT_HOST === "world" ? "/ka/ge" : "/en/us"'))
    fail("manifest shortcuts are not per-host (world shortcuts would 301 to apex)");
  if ((man.match(/shortcut\(/g) || []).length < 4) fail("manifest shortcuts missing");
}

// Visibility pass 2026-12-20 guards: each was a live finding.
// (1) Guarani (gn) home country is Paraguay (PY), not Guinea (GN): the
// WORLD_HOME_LANGS GN entry built /gn/gn/* and hreflang gn-GN.
// (2) mainLangFor must override English-main countries whose langs list is
// diaspora languages (GB ur, US es, CA fr live in llms.txt) and world-home
// main languages (LT/KZ/HT reported en/ru/fr).
// (3) llms.txt world copy: the country heading must come AFTER the world
// language lead, not as an empty heading before it.
// (4) robots meta must not cap snippets; og:locale always emitted.
// (5) precious-metal meta description leads with the priced answer sentence.
const countriesSrc = readCode("src/data/countries.ts");
// Scope the gn check to the WORLD_HOME_LANGS block on the raw source:
// stripComments can eat the PY entry (a /* sequence earlier in the file),
// which made this guard fail on a correct tree and would break publish.
const countriesRaw = read("src/data/countries.ts");
const homeStart = countriesRaw.indexOf("WORLD_HOME_LANGS");
const homeBlock = homeStart >= 0 ? countriesRaw.slice(homeStart, countriesRaw.indexOf("};", homeStart)) : "";
if (!/PY:\s*\["gn"\]/.test(homeBlock) || /GN:\s*\["gn"\]/.test(homeBlock))
  fail("countries.ts gn home country must be PY, not GN");
for (const needle of ['GB: "en"', 'US: "en"', 'CA: "en"', 'AU: "en"', 'NZ: "en"', 'SG: "en"', 'LT: "lt"', 'KZ: "kk"', 'HT: "ht"', "MAIN_LANG_OVERRIDE[c.code]"])
  if (!countriesSrc.includes(needle)) fail(`countries.ts mainLangFor override missing ${needle}`);
// llms-full country-link existence must be judged on the combined
// catalogue: its links are absolute canonical-host URLs, so build-local
// pageExists() (this build's langsFor) dropped silver/rates/calculators
// for the 15 world-home main-language countries (LT/KZ/HT/…) from the
// apex copy while llms.txt and the world copy listed them.
const llmsFullSrc = readCode("src/pages/llms-full.txt.ts");
if (!llmsFullSrc.includes("pageExistsIn(allLangsFor(c)"))
  fail("llms-full.txt.ts country links must judge existence via pageExistsIn(allLangsFor(c), …)");
if (/[^In]pageExists\(l, c/.test(llmsFullSrc))
  fail("llms-full.txt.ts regressed to build-local pageExists(l, c, …) for canonical-host links");
// og:locale format (2026-12-21): language_TERRITORY only. Deriving it
// from htmlLang by swapping the first hyphen emitted "zh_tw" (zh-tw
// language pages), "zh_tw-TW"/"zh_tw-HK" (zh-tw country pages),
// "sr_Latn" (alternates-less sr, bcp sr-Latn) and "no_NO" (bare no
// instead of nb). Pin the proper derivation in Base and ban the old
// expression so the invalid forms cannot return.
if (!base.includes('property="og:locale" content={ogLocale}'))
  fail("Base.astro og:locale must emit the derived ogLocale");
if (!base.includes('const primary = bcpOf(lang).split("-")[0]'))
  fail("Base.astro ogLocale must take the primary subtag of bcpOf(lang)");
if (!base.includes('parts.find((p) => /^[A-Z]{2}$/.test(p))'))
  fail("Base.astro ogLocale must take an explicit uppercase territory from htmlLang");
if (base.includes('htmlLang.includes("-") ? htmlLang'))
  fail("Base.astro og:locale must not be htmlLang with its first hyphen swapped (zh_tw / zh_tw-TW / sr_Latn)");
const llmsSrc = readCode("src/pages/llms.txt.ts");
if (!(llmsSrc.indexOf("Languages on this host") < llmsSrc.indexOf("Main pages per country")))
  fail("llms.txt.ts country heading must follow the world-language lead");
if (!llmsSrc.includes("Citing a price")) fail("llms.txt.ts citation guidance missing");
if (!base.includes("max-snippet:-1")) fail("Base.astro robots meta must allow full snippets");
if (!base.includes('rel="alternate" type="text/plain" href="/llms.txt"')) fail("Base.astro llms.txt alternate link missing");
if (!asset.includes('a.kind === "precious" ? (administered || benchmark ? a1For(unit, uName) : t(lang, "a1",'))
  fail("AssetPage.astro precious description must lead with the priced answer");
// Developers costs Dataset (audit 2026-12-21): the DataCatalog node
// linked /<lang>/<home-cc>/costs/ unconditionally, but costs pages are
// generated only where hasCosts() — the Dataset URL 404ed for uz/UZ,
// hy/AM, kk/KZ, ky/KG, so/SO, tg/TJ and tk/TM. The node must stay
// conditional on the same pageExists() rule the sitemap uses.
const devSrc = readCode("src/pages/[lang]/developers.astro");
if (!devSrc.includes('...(pageExists(lang, country, "costs", []) ? ['))
  fail("developers.astro costs Dataset must be conditional on pageExists(lang, country, \"costs\", []) — unconditional link 404s where the home country has no costs page");
// Audit 2026-12-22: world /en/<cc>/<page>/ served 200 duplicates of the
// apex canonical (only the country home redirected). Pin the generated
// rule family and its order: the cities 200 self-rewrite must precede
// the generic en page 301 or the world-only city index is swallowed,
// and every rule needs its GENERATED strip pattern or regeneration
// duplicates it. sitemap-langs semantics and the llms local-layer claim
// are pinned here too (same audit).
{
  const wr = readCode("scripts/world-redirects.mjs");
  const enRules = [
    "/en/:cc/cities/ /en/:cc/cities/ 200",
    "/en/:cc/markets/ https://radarprice.org/en/:cc/ 301",
    "/en/:cc/currencies/ https://radarprice.org/en/:cc/rates/ 301",
    "/en/:cc/ https://radarprice.org/en/:cc/ 301",
    "/en/:cc/:page/ https://radarprice.org/en/:cc/:page/ 301",
  ];
  let last = -1;
  for (const r of enRules) {
    const i = wr.indexOf(`"${r}"`);
    if (i < 0) fail(`world-redirects.mjs missing en rule: ${r}`);
    else if (i < last) fail(`world-redirects.mjs en rule out of order (cities exception must stay first): ${r}`);
    last = Math.max(last, i);
  }
  for (const pat of ["cities\\/ \\/en\\/:cc\\/cities\\/ 200", ":page\\/ https:", "markets\\/ https:", "currencies\\/ https:"])
    if (!wr.includes(pat)) fail(`world-redirects.mjs GENERATED strip pattern missing: ${pat}`);
  const sl = readCode("src/pages/sitemap-langs.json.ts");
  for (const f of ["publishedLanguageCount", "hostLanguageCount", "cityOnlyLanguageCount", "cityOnlyLanguages"])
    if (!sl.includes(f)) fail(`sitemap-langs.json.ts missing ${f} (languageCount semantics split)`);
  for (const f of ["src/pages/llms.txt.ts", "src/pages/llms-full.txt.ts"]) {
    const src = readCode(f);
    if (src.includes("verified local fuel and gold prices"))
      fail(`${f} still claims verified local fuel/gold prices (local layers are dated, some weeks old)`);
    if (!src.includes("dated local fuel and gold price layers where documented"))
      fail(`${f} lost the dated local-layer wording`);
  }
}
// Audit 2026-12-23: world-language lead in both llms files must link
// silver/rates/calculators too (litePage slugs, exist for every home
// country) — gold+home only left AI crawlers no citable entry to the
// world host currency/calculator pages in their own language.
for (const f of ["src/pages/llms.txt.ts", "src/pages/llms-full.txt.ts"]) {
  const src = readCode(f);
  for (const slug of ['"silver"', '"rates"', '"calculators"'])
    if (!src.includes(`url(l.code, h.code, ${slug})`)) fail(`${f} world-language lead missing ${slug} link`);
}
// Audit 2026-12-23: compound-question guidance in llms.txt (multi-part
// price questions must be answered per country/language page, dated).
{
  const src = readCode("src/pages/llms.txt.ts");
  for (const needle of ["## Compound questions", "answer each part from its own country/language page"])
    if (!src.includes(needle)) fail(`llms.txt.ts missing compound-question pin: ${needle}`);
}
// Visibility audit 2026-12-23: (1) inner pages must carry crawlable
// cross-host footer anchors (switchers are JSON-rendered; hreflang alone
// passed no anchor signal into the world hubs), (2) layout language links
// must be canonical-host absolute when the page language lives on the other
// build (en city pages on world: relative /en/... anchors all 301'd), with
// the cities nav link staying relative, (3) BreadcrumbList home items must
// not name the redirecting /{lang}/ hub, (4) the root shell must carry
// Organization/WebSite JSON-LD like every inner page.
{
  for (const needle of ["const crossPool = ALL_LANGS.filter((l) => l.host !== CURRENT_HOST);",
    "const crossLangs = [...crossPool.slice(crossStart), ...crossPool.slice(0, crossStart)].slice(0, 6)",
    "crossLangs.map((l) => <a href={l.href} hreflang={l.code}",
    'const langBase = hostOf(lang) === CURRENT_HOST ? "" : absLangUrl(lang, "");',
    "const lh = (path: string) => langBase + path;",
    'href={url(lang, country.code, "cities")}',
    "{!IS_WORLD && hasCities(country.code) && <a href={HOST_BASE.world + url(\"en\" as Lang, country.code, \"cities\")}",
    "<a href={lh(`/${lang}/status/`)}>",
    "const normJsonld = jsonld.map(",
    "item: crumbHome"])
    if (!base.includes(needle)) fail(`Base.astro missing visibility pin: ${needle}`);
  const rootSrc = readCode("src/pages/index.astro");
  for (const needle of ['"@type": "Organization"', '"@type": "WebSite"', "application/ld+json"])
    if (!rootSrc.includes(needle)) fail(`index.astro root shell missing JSON-LD pin: ${needle}`);
}
console.log(bad ? `check-seo: ${bad} problem(s)` : "check-seo: OK");
process.exit(bad ? 1 : 0);
