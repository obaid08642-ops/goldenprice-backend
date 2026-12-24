import fs from "node:fs";
// Internal-search no-JS guard (2026-12-24): the search form must be a real
// GET form, ?q= must resolve through the same matcher as JS submit, and the
// OpenSearch descriptor + WebSite SearchAction must point at that real
// country-home ?q= route (never an invented /search route).
// *_PATH overrides let the negative run point at the pre-fix files.
const read = (env, rel) => fs.readFileSync(process.env[env] || new URL(rel, import.meta.url), "utf8");
const assetPage = read("ASSETPAGE_PATH", "../src/components/AssetPage.astro");
const base = read("BASE_PATH", "../src/layouts/Base.astro");
const live = read("LIVE_PATH", "../src/scripts/live.ts");
const descriptor = read("OPENSEARCH_PATH", "../public/opensearch.xml");
let fail = 0;
const ok = (c, m) => { if (!c) { console.error("FAIL", m); fail++; } };

// Form: real GET action to the country home, named input.
ok(assetPage.includes('<form class="sr" id="search" role="search" method="get" action={url(lang, country.code)}>'),
  "search form is GET with country-home action");
ok(assetPage.includes('<input id="q" name="q" type="search"'), "search input carries name=q");

// live.ts: one resolver, wired to submit AND to a ?q= landing.
ok(live.includes("const resolveSearch = async (raw: string) => {"), "resolveSearch extracted");
ok(live.includes('void resolveSearch(($("q") as HTMLInputElement).value);'), "submit uses resolveSearch");
ok(live.includes('new URLSearchParams(location.search).get("q")'), "?q= landing read");
ok(live.includes("void resolveSearch(qParam);"), "?q= landing resolves");
ok((live.match(/addEventListener\("submit"/g) || []).length >= 1, "submit handler still wired");

// Base: descriptor discovery + honest SearchAction on the WebSite node.
ok(base.includes('<link rel="search" type="application/opensearchdescription+xml"'), "opensearch discovery link");
ok(base.includes('href="/opensearch.xml"'), "discovery link targets /opensearch.xml");
ok(base.includes('"@type": "SearchAction"'), "WebSite SearchAction present");
ok(base.includes("urlTemplate: orgSite + `/${lang}/${country.code.toLowerCase()}/?q={search_term_string}`"),
  "SearchAction target is the real country-home ?q= route");
ok(base.includes('"query-input": "required name=search_term_string"'), "SearchAction query-input declared");
ok(!base.includes("/search/?q=") && !assetPage.includes("/search/?q="), "no invented /search route");

// Descriptor: valid shape, template is the same real ?q= route.
ok(descriptor.includes("<OpenSearchDescription"), "descriptor root element");
ok(descriptor.includes('template="https://radarprice.org/en/us/?q={searchTerms}"'),
  "descriptor template is the real country-home ?q= route");
ok(descriptor.includes("<ShortName>Radar Price</ShortName>"), "descriptor ShortName");

if (fail) process.exit(1);
console.log("internal-search OK");
