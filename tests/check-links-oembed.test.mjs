// check-links /oembed exemption (2026-12-25): Base.astro emits an oEmbed
// discovery link on every page —
//   <link rel="alternate" type="application/json+oembed"
//         href="${orgSite}/oembed?url=…">
// check-links scans rel="alternate" hrefs, reduces them to their pathname
// (/oembed), and looked for that file in dist. /oembed is a Pages
// Function (web/functions/oembed.js, exact pathname only), never a dist
// file, so the world publish failed the post-build gate with 11,465
// broken links — all of them this one target. The fix adds the exact
// route /^\/oembed$/ to DYNAMIC, beside /mcp; nothing wider.
//
// This test runs the real gate against a synthetic dist that satisfies
// its other pins (my-gold, legal/data-deletion/status, WebSite
// inLanguage, touch-48 source files) so the link verdict is isolated:
//   positive: the discovery link (absolute own-host and root-relative,
//             both with a query) passes, exit 0;
//   negative: a genuinely broken internal link still fails, exit 1 —
//             and so do /oembed/extra and /oembedx, proving the
//             exemption is the exact Function route, not a prefix.
// The broken-link negative uses a non-language path on purpose: an
// /en/… path in a world dist is cross-host by design and skipped.
// Run: node tests/check-links-oembed.test.mjs [path-to-check-links.mjs]
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { spawnSync } from "node:child_process";
import assert from "node:assert/strict";

const root = join(dirname(new URL(import.meta.url).pathname), "..");
const scriptSrc = process.argv[2] ?? join(root, "web/scripts/check-links.mjs");

const tmp = mkdtempSync(join(tmpdir(), "check-links-oembed-"));
const web = join(tmp, "web");
mkdirSync(join(web, "scripts"), { recursive: true });
mkdirSync(join(web, "src/data"), { recursive: true });
copyFileSync(scriptSrc, join(web, "scripts/check-links.mjs"));
// The gate parses the real language registry for canonical hosts.
copyFileSync(join(root, "web/src/data/languages.ts"), join(web, "src/data/languages.ts"));
// Touch-48 pin reads these source files; empty copies carry no sub-48px
// declaration, which is all that pin asserts here.
for (const rel of [
  "src/components/AssetPage.astro", "src/components/PartnerCard.astro",
  "src/pages/[lang]/crypto.astro", "src/pages/[lang]/currencies.astro",
  "src/pages/[lang]/partners.astro", "src/data/partners.ts",
]) {
  mkdirSync(dirname(join(web, rel)), { recursive: true });
  writeFileSync(join(web, rel), "");
}

const dist = join(tmp, "dist");
const page = (rel, html) => {
  mkdirSync(dirname(join(dist, rel)), { recursive: true });
  writeFileSync(join(dist, rel), html);
};
const ld = (nodes) =>
  `<script type="application/ld+json">${JSON.stringify(nodes)}</script>`;
const crumb = (home, canon, name) => ({
  "@type": "BreadcrumbList",
  itemListElement: [
    { "@type": "ListItem", position: 1, name: "Home", item: home },
    { "@type": "ListItem", position: 2, name, item: canon },
  ],
});
const APEX = "https://radarprice.org"; // en's canonical host (registry)
const WORLD = "https://world.radarprice.org"; // this synthetic build's host

// File-cap singletons the gate pins explicitly (CSS-background sprite +
// edge-sliced boot map; neither is reachable by the href scan).
page("icons3d/sprite.webp", "webp");
page("boot/all.json", "{}");
page("sitemap.xml", `<?xml version="1.0"?><urlset><url><loc>${WORLD}/</loc></url></urlset>`);
// my-gold pin: one WebPage (name = full <title>) + one BreadcrumbList.
page("en/my-gold/index.html", `<!doctype html><html lang="en"><head>
<title>My Gold – Radar Price</title>
<link rel="canonical" href="${APEX}/en/my-gold/">
${ld([
  { "@type": "WebPage", name: "My Gold – Radar Price", url: `${APEX}/en/my-gold/` },
  crumb(`${APEX}/en/us/`, `${APEX}/en/my-gold/`, "My Gold – Radar Price"),
])}</head><body></body></html>`);
// Legal / data-deletion / status pin: identity name = title minus suffix.
for (const [slug, type, name] of [
  ["about", "AboutPage", "About"],
  ["data-deletion", "WebPage", "Data deletion"],
  ["status", "WebPage", "Status"],
]) {
  const canon = `${APEX}/en/${slug}/`;
  page(`en/${slug}/index.html`, `<!doctype html><html lang="en"><head>
<title>${name} – Radar Price</title>
<link rel="canonical" href="${canon}">
${ld([
    { "@type": type, name, description: `${name} page.`, inLanguage: "en", url: canon },
    crumb(`${APEX}/en/us/`, canon, name),
  ])}</head><body></body></html>`);
}

const run = (indexBody) => {
  // Index carries the WebSite inLanguage pin plus the links under test.
  page("index.html", `<!doctype html><html lang="en"><head><title>Radar Price</title>
${ld([{ "@type": "WebSite", name: "Radar Price", url: `${WORLD}/`, inLanguage: "en" }])}
</head><body>${indexBody}</body></html>`);
  const r = spawnSync(process.execPath, [join(web, "scripts/check-links.mjs"), dist],
    { encoding: "utf8" });
  return { status: r.status, out: `${r.stdout}${r.stderr}` };
};

// Positive: the exact discovery link Base.astro emits (own-host absolute,
// query included), plus the root-relative form. Both reduce to /oembed.
const discovery =
  `<link rel="alternate" type="application/json+oembed" ` +
  `href="${WORLD}/oembed?url=${encodeURIComponent(`${WORLD}/en/us/`)}&amp;format=json">` +
  `<a href="/oembed?url=${encodeURIComponent(`${WORLD}/en/us/`)}">oEmbed</a>`;
const ok = run(discovery);
assert.equal(ok.status, 0, `oEmbed discovery link must pass:\n${ok.out}`);
assert.match(ok.out, /, 0 broken/, "positive run reports zero broken links");
assert.match(ok.out, /\nOK\n?$/, "positive run ends OK");

// Negative: a real broken internal link still fails the gate.
const broken = run(`${discovery}<a href="/no-such-page-xyz/">broken</a>`);
assert.equal(broken.status, 1, `broken internal link must fail:\n${broken.out}`);
assert.match(broken.out, /broken internal link: \/no-such-page-xyz\//);

// Negative: the exemption is the exact Function route, not a prefix —
// the Function itself 404s both of these pathnames.
for (const p of ["/oembed/extra", "/oembedx"]) {
  const r = run(`<a href="${p}?url=x">near miss</a>`);
  assert.equal(r.status, 1, `${p} must still fail:\n${r.out}`);
  assert.match(r.out, new RegExp(`broken internal link: ${p.replace("/", "\\/")}\\b`));
}

// Pin the shape in source too, so a future widening is a visible diff.
assert.match(readFileSync(scriptSrc, "utf8"), /const DYNAMIC = \[.*\/\^\\\/oembed\$\//,
  "DYNAMIC carries the exact /^\\/oembed$/ route");

// Asset references (2027-01-01): internal <script src>/<link href>/<img src>
// must resolve in dist — a missing /_astro bundle left the chart and all
// JS click handlers dead live while this gate passed (scripts were
// stripped unscanned). Present asset passes; missing bundle fails;
// the edge-sliced /boot/<lang>.json Function route passes.
page("_astro/app.ABC123.js", "export {};");
page("favicon.svg", "<svg/>");
const withAssets = run(`${discovery}<script type="module" src="/_astro/app.ABC123.js"></script>` +
  `<link rel="icon" href="/favicon.svg"><img src="/favicon.svg" alt="">` +
  `<link rel="preload" as="fetch" href="/boot/ar.json">`);
assert.equal(withAssets.status, 0, `present assets + boot route must pass:\n${withAssets.out}`);
const missingBundle = run(`${discovery}<script type="module" src="/_astro/AssetPage.MISSING.js"></script>`);
assert.equal(missingBundle.status, 1, `missing JS bundle must fail:\n${missingBundle.out}`);
assert.match(missingBundle.out, /broken internal link: \/_astro\/AssetPage\.MISSING\.js/);
const missingImg = run(`${discovery}<img src="/icons/nope.png" alt="">`);
assert.equal(missingImg.status, 1, `missing img must fail:\n${missingImg.out}`);

// Negative: a missing file-cap singleton fails even with every href
// resolving — the sprite is a CSS background and all.json is fetched
// only by the edge slicer, so the href scan alone cannot see either.
for (const rel of ["icons3d/sprite.webp", "boot/all.json"]) {
  rmSync(join(dist, rel));
  const r = run(discovery);
  assert.equal(r.status, 1, `missing /${rel} must fail:\n${r.out}`);
  assert.match(r.out, new RegExp(`missing or empty /${rel.replace("/", "\\/")}`));
  page(rel, "x");
}

console.log("check-links-oembed: all checks passed");
