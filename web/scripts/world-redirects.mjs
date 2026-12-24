// Cross-host language handover + generated redirect rules (build chain step).
//
// The two builds are one multilingual site split across two subdomains:
// the main build publishes 49 languages, the world build English
// + 48 reserve languages (49/48 canonical split) (src/data/languages.ts). A language URL
// requested on the WRONG host used to 404 (only /ka/* had a handover
// rule) — the 2026-12-10 crawler-log pass measured that as the dominant
// AI-crawler 404 family (OAI-SearchBot 6,044, GPTBot 4,787 and
// GoogleOther 1,668 wrong-host 404s in 7 days, mostly main-language
// URLs enumerated on the world host). This step generates, per build:
//
//   main build  → /<world-lang>/* 301 https://world.radarprice.org/<world-lang>/:splat
//   world build → /<main-lang>/*  301 https://radarprice.org/<main-lang>/:splat
//
// for every language the other host owns (English is built on both and
// never redirected). It also generates the static companions the same
// enumeration hits: /sitemap-<other-lang>.xml → the owning host, and
// the en/ar-only hub pages (widget/compare/status/partners/
// data-deletion — getStaticPaths is en/ar in each) → their English hub
// for every other language this build publishes, and the same for the
// en/ar-only compare subpages (/compare/radar-price-vs-<slug>/, slugs
// parsed from src/data/comparisons.ts): the hub rule alone left every
// enumerated subpage URL in another language a 404. It also generates the
// language-root redirects /<lang>/ → /<lang>/<home-country>/ for every
// language this build publishes (2026-12-17): there is no [lang]/index
// page, so /ar/, /es/, … 404ed while /en/ redirected — and the breadcrumb
// schema on the crypto/currencies/forecast/news hubs points at /<lang>/
// for every language. Foreign languages get no root rule here; their
// /<lang>/* handover above already covers the root.
//
// Language sets are parsed from src/data/languages.ts at build time, so
// adding a language extends the rules with no second list to maintain.
// Rules are regenerated into dist/_redirects on every build: any stale
// generated rule already in the file (including the historical /ka/*
// line in web/public/_redirects) is stripped first, the hand-authored
// rules (markets, app) are preserved, static rules are written before
// dynamic ones, and the Cloudflare Pages limits (2,000 static + 100
// dynamic) are asserted so an over-limit file fails the build instead
// of silently dropping its tail at deploy time.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const file = join(process.cwd(), "dist", "_redirects");
const isWorld = process.env.BUILD_SET === "world";
const HOSTS = { main: "https://radarprice.org", world: "https://world.radarprice.org" };
const EN_AR_HUBS = ["widget", "compare", "status", "partners", "data-deletion"];
// English single-segment hubs (audit 2026-12-23): English is built on
// both hosts, and the world dynamic rules below cover /en/<cc>/ and
// /en/<cc>/<page>/ — but a one-segment hub (/en/crypto/, /en/news/,
// /en/methodology/, …) matched neither, so all 18 served 200 duplicates
// of their apex canonical on world (live-verified /en/crypto/,
// /en/methodology/, /en/p/). The list is every one-segment English hub
// route: the all-language global boards (crypto/currencies/news/p —
// forecast is two-segment and already caught), developers/my-gold, the
// 7 legal pages ([legal].astro PAGES), and the en/ar-only hubs above.
// World build only: each 301s to the apex canonical, the same fix the
// country/asset family got. English city pages stay on world.
const EN_HUBS = [
  "crypto", "currencies", "news", "p",
  "developers", "my-gold",
  "about", "terms", "privacy", "disclaimer", "cookies", "contact", "methodology",
  ...EN_AR_HUBS,
];
// Language → home country for the /<lang>/ root redirect. Mirrors
// langHomeCountry() in src/lib/paths.ts (first country whose combined
// language list leads with the language, else first listing it) including
// its pins: zh → CN, zh-tw → TW, ru → RU, en → US, ka → GE. A published
// language missing here fails the build below instead of shipping a 404
// root — add the home when adding the language, in both places.
const LANG_HOME = {
  "en": "US", "ar": "EG", "es": "ES", "fr": "FR", "de": "DE", "pt": "PT", "ru": "RU", "tr": "TR",
  "id": "ID", "hi": "IN", "zh": "CN", "zh-tw": "TW", "ja": "JP", "ko": "KR", "vi": "VN", "th": "TH",
  "it": "IT", "nl": "NL", "pl": "PL", "ro": "RO", "el": "GR", "cs": "CZ", "hu": "HU", "sv": "SE",
  "uk": "UA", "bn": "BD", "ur": "PK", "fa": "IR", "ms": "MY", "sw": "KE", "he": "IL", "sr": "RS",
  "bg": "BG", "hr": "HR", "sk": "SK", "da": "DK", "no": "NO", "fi": "FI", "az": "AZ", "uz": "UZ",
  "ne": "NP", "si": "LK", "fil": "PH", "ps": "AF", "am": "ET", "my": "MM", "ml": "IN", "km": "KH",
  "ta": "IN", "ka": "GE", "hy": "AM", "as": "IN", "gn": "PY", "gu": "IN", "ha": "NG", "ht": "HT",
  "ig": "NG", "jv": "ID", "su": "ID", "ceb": "PH", "mad": "ID", "min": "ID", "ilo": "PH", "hil": "PH",
  "tt": "RU", "bal": "PK", "kk": "KZ", "kn": "IN", "ky": "KG", "lo": "LA", "mg": "MG", "mn": "MN",
  "mr": "IN", "or": "IN", "pa": "IN", "qu": "PE", "rw": "RW", "sd": "PK", "so": "SO", "sq": "AL",
  "te": "IN", "tg": "TJ", "ti": "ET", "tk": "TM", "yo": "NG", "om": "ET", "ca": "ES", "sl": "SI",
  "lt": "LT", "lv": "LV", "et": "EE", "ku": "IQ", "ckb": "IQ", "zu": "ZA", "ny": "MW", "sn": "ZW",
  "xh": "ZA",
};
// Guarani home is Paraguay (PY lists gn in countries.ts; GN does not
// publish gn) — a GN home made /gn/ chain two 301s via a nonexistent page.
if (LANG_HOME.gn !== "PY") throw new Error("world-redirects: gn home must be PY");

// Parse MAIN_LANGS / WORLD_LANGS ({ code, host } entries) from the source
// of truth. Fails loudly if the shape changes — a silent empty set would
// ship a build with no handovers at all.
function langSets() {
  const src = readFileSync(join(process.cwd(), "src", "data", "languages.ts"), "utf8");
  const block = (name) => {
    const m = new RegExp(`const ${name} = \\[([\\s\\S]*?)\\n\\]`).exec(src);
    if (!m) throw new Error(`world-redirects: ${name} block not found in src/data/languages.ts`);
    const parsed = [...m[1].matchAll(/code: "([a-z-]+)"[^}]*host: "(main|world)"/g)].map((x) => ({ code: x[1], host: x[2] }));
    // Every `code:` entry in the block must parse. An entry the regex
    // misses (host written before code, a code shape outside [a-z-],
    // single quotes) used to vanish silently while the count stayed
    // above the plausibility floor — that language then ships with no
    // handover rule and wrong-host requests 404, the exact family this
    // step exists to kill. Fail loud instead.
    const declared = [...m[1].matchAll(/\bcode:/g)].length;
    if (parsed.length !== declared) throw new Error(`world-redirects: ${name} declares ${declared} languages but only ${parsed.length} parsed — entry shape changed in src/data/languages.ts`);
    const seen = new Set();
    for (const l of parsed) {
      if (seen.has(l.code)) throw new Error(`world-redirects: duplicate language code "${l.code}" in ${name}`);
      seen.add(l.code);
    }
    return parsed;
  };
  const main = block("MAIN_LANGS");
  const world = block("WORLD_LANGS");
  if (main.length < 40 || world.length < 40) throw new Error(`world-redirects: implausible language counts main=${main.length} world=${world.length}`);
  const all = new Map();
  for (const l of [...main, ...world]) if (!all.has(l.code)) all.set(l.code, l.host);
  return { main, world, all };
}

if (!existsSync(file)) {
  console.error("world-redirects: dist/_redirects missing — the hand-authored rules (markets, app) would be lost.");
  process.exit(1);
}

// Compare subpage slugs, parsed from the same source getStaticPaths in
// src/pages/[lang]/compare/[cmp].astro reads. Fail loud on any shape
// change, exactly as langSets does: a silently missed slug ships that
// subpage as a 404 in every non-en/ar language.
function comparisonSlugs() {
  const src = readFileSync(join(process.cwd(), "src", "data", "comparisons.ts"), "utf8");
  const slugs = [...src.matchAll(/^\s+slug: "([a-z0-9-]+)",/gm)].map((x) => x[1]);
  const declared = [...src.matchAll(/^\s+slug:(?!\s*string\b)/gm)].length; // the Cmp type's `slug: string` is not an entry
  if (!slugs.length || slugs.length !== declared) {
    throw new Error(`world-redirects: comparisons.ts declares ${declared} slugs but only ${slugs.length} parsed — entry shape changed in src/data/comparisons.ts`);
  }
  if (new Set(slugs).size !== slugs.length) throw new Error("world-redirects: duplicate comparison slug in src/data/comparisons.ts");
  return slugs;
}

const { main, world, all } = langSets();
const compareSlugs = comparisonSlugs();
const ownBuild = isWorld ? world : main; // languages this build publishes
const otherHost = isWorld ? "main" : "world";
// Languages the OTHER host owns and this build does not publish at all:
// exactly the set that 404s here today. (English is in both builds.)
const foreign = [...all.entries()].filter(([code, host]) => host === otherHost && !ownBuild.some((l) => l.code === code)).map(([code]) => code);

// Strip previously generated rules (and the historical hand-authored
// /ka/* line, now generated) so regeneration is idempotent; keep every
// other hand-authored rule verbatim.
const GENERATED = [
  /^\/[a-z-]+\/\* https:\/\/(world\.)?radarprice\.org\/[a-z-]+\/:splat 301$/,
  /^\/sitemap-[a-z-]+\.xml https:\/\/(world\.)?radarprice\.org\/sitemap-[a-z-]+\.xml 301$/,
  // Same both-spellings strip as the compare family below: the world
  // build writes these hub rules (and the /en/ root rules) with an
  // absolute apex target, so a relative-only strip would keep them as
  // "hand-authored" on regeneration and duplicate every rule.
  new RegExp(`^\\/[a-z-]+\\/(${EN_AR_HUBS.join("|")})\\/ (?:https:\\/\\/radarprice\\.org)?\\/en\\/\\1\\/ 301$`),
  // The world build writes these with an absolute apex target (below);
  // the strip must match both spellings or a world regeneration keeps
  // every compare-subpage rule as "hand-authored", re-emits it into the
  // dynamic set, and blows the 100-dynamic budget (audit 2026-12-23:
  // second world run measured 395 dynamic rules and refused to write).
  /^\/[a-z-]+\/compare\/radar-price-vs-([a-z0-9-]+)\/ (?:https:\/\/radarprice\.org)?\/en\/compare\/radar-price-vs-\1\/ 301$/,
  /^\/[a-z-]+\/? (?:https:\/\/radarprice\.org)?\/[a-z-]+\/[a-z]{2}\/ 301$/,
  /^\/en\/:cc\/ https:\/\/radarprice\.org\/en\/:cc\/ 301$/,
  /^\/en\/:cc\/cities\/ \/en\/:cc\/cities\/ 200$/,
  /^\/en\/:cc\/markets\/ https:\/\/radarprice\.org\/en\/:cc\/ 301$/,
  /^\/en\/:cc\/currencies\/ https:\/\/radarprice\.org\/en\/:cc\/rates\/ 301$/,
  /^\/en\/:cc\/:page\/ https:\/\/radarprice\.org\/en\/:cc\/:page\/ 301$/,
  /^\/en\/compare\/\* https:\/\/radarprice\.org\/en\/compare\/:splat 301$/,
  new RegExp(`^\\/en\\/(${EN_HUBS.join("|")})\\/ https:\\/\\/radarprice\\.org\\/en\\/\\1\\/ 301$`),
];
const kept = readFileSync(file, "utf8").split(/\r?\n/).filter((line) => line.trim() && !GENERATED.some((re) => re.test(line.trim())));

for (const l of ownBuild) {
  if (!LANG_HOME[l.code]) {
    console.error(`world-redirects: no LANG_HOME entry for published language ${l.code} — its /${l.code}/ root would 404. Add it here and keep src/lib/paths.ts langHomeCountry in step.`);
    process.exit(1);
  }
}
const statik = [
  // English's canonical host is the apex, and the world dynamic rules
  // below 301 /en/<cc>/ there — so a relative world /en/ root chained
  // /en/ -> world /en/us/ -> apex /en/us/. Target the apex directly on
  // the world build (same fix the compare subpages already carry);
  // every other language root stays relative on its canonical host.
  ...ownBuild.flatMap((l) => { const home = `${isWorld && l.code === "en" ? "https://radarprice.org" : ""}/${l.code}/${LANG_HOME[l.code].toLowerCase()}/`; return [`/${l.code} ${home} 301`, `/${l.code}/ ${home} 301`]; }),
  ...foreign.map((l) => `/sitemap-${l}.xml ${HOSTS[otherHost]}/sitemap-${l}.xml 301`),
  // On the world build the relative /en/<hub>/ target is itself 301ed
  // to the apex by the EN_HUBS rules below, so every non-en/ar hub URL
  // chained two 301s (e.g. /ka/widget/ -> world /en/widget/ -> apex
  // /en/widget/). Target the apex directly, as compare subpages do.
  ...ownBuild.filter((l) => l.code !== "en" && l.code !== "ar").flatMap((l) => EN_AR_HUBS.map((p) => `/${l.code}/${p}/ ${isWorld ? "https://radarprice.org" : ""}/en/${p}/ 301`)),
  ...ownBuild.filter((l) => l.code !== "en" && l.code !== "ar").flatMap((l) => compareSlugs.map((s) => `/${l.code}/compare/radar-price-vs-${s}/ ${isWorld ? "https://radarprice.org" : ""}/en/compare/radar-price-vs-${s}/ 301`)),
  // English one-segment hubs duplicate their apex canonical on world
  // (see EN_HUBS); static rules are written before dynamic ones, so
  // /en/compare/ lands here and /en/compare/<cmp>/ on the splat below.
  ...(isWorld ? EN_HUBS.map((p) => `/en/${p}/ https://radarprice.org/en/${p}/ 301`) : []),
];
const dynamic = [
  // Phase 1: English is built on both hosts (city pages + fallback), so
  // world /en/<cc>/ country homes served 200 duplicates of the apex
  // canonical while every other wrong-host language 301s. Redirect the
  // exact country-home shape to apex; /en/<cc>/cities/... (extra
  // segment, world-only) and /en/<hub>/ single segments that exist on
  // apex are unaffected in outcome. Double-slash normalisation is NOT
  // added: _redirects cannot match // reliably and an invalid rule
  // risks the whole file at deploy — that belongs to the zone's
  // Normalize URL setting.
  // Audit 2026-12-22: the Phase-1 rule covered only the country home;
  // /en/eg/gold/ (and every en country/asset page) still served a 200
  // duplicate of the apex canonical on world and both copies indexed.
  // English canonical host is main (languages.ts), so the whole
  // /en/<cc>/<page>/ family 301s to apex — except the world-only city
  // index, which the generic rule would otherwise swallow: the 200
  // self-rewrite above it (top-most rule wins in _redirects) serves
  // the city asset in place, and /en/<cc>/cities/<city>/ has an extra
  // segment the :page placeholder cannot match. markets/currencies
  // land directly on their final apex URL instead of chaining through
  // the hand-authored rules below. Two-segment en hubs the rule also
  // catches (/en/compare/<cmp>/, /en/forecast/gold/, /en/p/<slug>/)
  // are apex-canonical too, so redirecting them is the same fix.
  ...(isWorld ? [
    "/en/:cc/cities/ /en/:cc/cities/ 200",
    // en compare subpages are three segments, so /en/:cc/:page/ never
    // matched them: they served 200 duplicates on world (audit 2026-12-23).
    "/en/compare/* https://radarprice.org/en/compare/:splat 301",
    "/en/:cc/markets/ https://radarprice.org/en/:cc/ 301",
    "/en/:cc/currencies/ https://radarprice.org/en/:cc/rates/ 301",
    "/en/:cc/ https://radarprice.org/en/:cc/ 301",
    "/en/:cc/:page/ https://radarprice.org/en/:cc/:page/ 301",
  ] : []),
  ...foreign.map((l) => `/${l}/* ${HOSTS[otherHost]}/${l}/:splat 301`),
  ...kept, // hand-authored rules (markets, app) are dynamic; they keep their relative order
];
if (statik.length > 2000 || dynamic.length > 100) {
  console.error(`world-redirects: rule budget exceeded (static ${statik.length}/2000, dynamic ${dynamic.length}/100) — Cloudflare would silently drop the overflow.`);
  process.exit(1);
}
// A generated rule must never redirect a language this build publishes
// (that would loop or shadow real pages; redirects win over assets).
for (const l of ownBuild) {
  if (dynamic.some((r) => r.startsWith(`/${l.code}/*`))) {
    console.error(`world-redirects: refusing to generate a handover for own-build language ${l.code}.`);
    process.exit(1);
  }
}
// The en/ar compare pages are real built pages: a generated rule for
// either language would shadow them (redirects win over assets), and
// the compare-subpage family must be exactly ownBuild-minus-en/ar ×
// slugs — no silent shortfall.
const compareRules = statik.filter((r) => r.includes("/compare/radar-price-vs-"));
const expectedCompare = ownBuild.filter((l) => l.code !== "en" && l.code !== "ar").length * compareSlugs.length;
if (compareRules.length !== expectedCompare || compareRules.some((r) => r.startsWith("/en/") || r.startsWith("/ar/"))) {
  console.error(`world-redirects: compare subpage rules ${compareRules.length}, expected ${expectedCompare} with no en/ar rule — refusing to write.`);
  process.exit(1);
}
// The English-hub family must be exactly EN_HUBS on the world build and
// absent on main (where those pages are the canonical copies) — a silent
// shortfall ships a 200 duplicate, an extra rule shadows a real page.
const enHubRules = statik.filter((r) => /^\/en\/[a-z-]+\/ https:\/\/radarprice\.org\/en\/[a-z-]+\/ 301$/.test(r));
const expectedEnHubs = isWorld ? EN_HUBS.length : 0;
if (enHubRules.length !== expectedEnHubs) {
  console.error(`world-redirects: English hub rules ${enHubRules.length}, expected ${expectedEnHubs} on the ${isWorld ? "world" : "main"} build — refusing to write.`);
  process.exit(1);
}
writeFileSync(file, [...statik, ...dynamic].join("\n") + "\n");
console.log(`world-redirects: ${isWorld ? "world" : "main"} build — ${foreign.length} ${otherHost}-language handovers, ${statik.length} static + ${dynamic.length} dynamic rules (limits 2000/100).`);
