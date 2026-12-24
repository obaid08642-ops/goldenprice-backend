// check-source-names.mjs — owner rule (2026-12-10): upstream data
// providers are NEVER named in rendered/public copy; the source shown is
// the Radar Price backend. This guard fails the build if a provider name
// re-enters a public surface:
//   - data-sources.js public strings (provider name/license, method,
//     frequency) — internal provider KEYS stay legal (never rendered);
//   - status page copy (web/src/data/status.ts values);
//   - all 97 dictionaries, asset about-descriptions included (BNB's
//     note was neutralised 2026-12-10; no exception remains);
//   - rendered templates / public generators (asset page, status,
//     developers, llms.txt, llms-full.txt, OpenAPI, render, share card,
//     base layout, MCP tool descriptions, specs venue strings),
//     comments stripped;
//   - API payload serialisation (server.js / clients.js /
//     data-quality.js / data-sources.js / mcp-tools.js): raw internal
//     src/provider/benchmark tags must never reach a response — the
//     neutral publicSrc/"Radar Price"/null forms are required instead;
//   - the JS bundle surface (web/src): no upstream-host fallback
//     (onrender) and no internal monthly-series tag (pinksheet);
//   - related-search keyword data + the kw2 denylist: no provider or
//     competitor brand phrases, and the denylist "*" set must keep
//     covering every brand;
//   - README.md (public repo front page);
//   - ai.txt root + .well-known copies: byte-identical, entry points
//     announced, host-neutral (same bytes ship on both hosts).
// Local administered/board prices keep their publisher name + date
// (ministry, Aramco, شعبة الذهب, EU Weekly Oil Bulletin, Eurostat…):
// that is the price-setter's identity, not our upstream, and is NOT
// banned here.
// Usage: node scripts/check-source-names.mjs [repoRoot]  (arg = fixture)
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = process.argv[2]
  ? path.resolve(process.argv[2])
  : path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");

const BANNED =
  /twelvedata|twelve data|saudigold|yahoo|coingecko|binance|coincap|metals\.dev|kitco|trading ?economics|westmetall|pink ?sheet|\bfred\b|open\.er-api|\ber-api\b|exchangerate|alpha ?vantage|world bank|dexscreener|frankfurter|thestreetgold|metalpriceapi|pancakeswap|coinmarketcap|coinbase|kraken/i;
// Related-search phrases additionally ban competitor brands (the chart
// library credit in templates is a licence attribution, not a price
// provider, so tradingview is banned in keyword data only).
const KW_BANNED =
  /\b(kitco|binance|coingecko|coinmarketcap|yahoo|trading ?economics|investing\.com|goldprice(\.org)?|coinbase|kraken|dexscreener|coincap|bloomberg|tradingview|coindesk|google finance|moneycontrol|twelvedata|twelve data|alpha ?vantage|metals\.dev|westmetall|frankfurter|pink ?sheet|world bank|exchangerate|er-api|saudigold|pancakeswap|thestreetgold|metalpriceapi)\b/i;
const KW_DENY_REQUIRED = ["binance", "kitco", "yahoo", "coingecko", "trading economics", "coinbase", "kraken", "dexscreener", "coincap", "twelvedata", "alpha vantage", "metals.dev", "westmetall", "frankfurter", "pink sheet", "world bank", "goldprice"];

const failures = [];
const check = (where, text) => {
  const m = String(text).match(BANNED);
  if (m) failures.push(`${where}: upstream provider named ("${m[0]}")`);
};
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), "utf8");

// 1) data-sources.js — public string fields only.
{
  const s = read("data-sources.js");
  for (const m of s.matchAll(/(?:name|license|frequency|generatedFrom|transformation|currencyConversion|rounding|missingData|history):\s*"([^"]*)"/g))
    check("data-sources.js", m[1]);
  const note = s.match(/SCRAPE_LICENSING_NOTE =\s*"([^"]*)"/);
  if (note) check("data-sources.js SCRAPE_LICENSING_NOTE", note[1]);
  if (/url:\s*"https?:\/\//.test(s)) failures.push("data-sources.js: provider URL present in public registry");
}

// 2) status page copy — values only (keys are internal ids).
{
  const s = read("web/src/data/status.ts");
  for (const m of s.matchAll(/:\s*"([^"]*)"/g)) check("web/src/data/status.ts", m[1]);
}

// 3) dictionaries — every string except asset about-descriptions.
// 0325: a missing/emptied dict dir used to skip this section silently
// (vacuous pass); the 97-dict census is the same one check-copy-truth
// enforces, so a renamed dir now fails here too instead of passing.
let dictCount = 0;
for (const dir of ["web/src/i18n/lang", "web/src/i18n/lang-world"]) {
  const abs = path.join(ROOT, dir);
  if (!fs.existsSync(abs)) { failures.push(`${dir}: dict dir missing — gate not exercised`); continue; }
  for (const f of fs.readdirSync(abs).filter((x) => x.endsWith(".json"))) {
    dictCount++;
    const dict = JSON.parse(fs.readFileSync(path.join(abs, f), "utf8"));
    const walk = (o, p) => {
      if (typeof o === "string") {
        check(`${dir}/${f} ${p}`, o);
      } else if (Array.isArray(o)) o.forEach((v, i) => walk(v, `${p}[${i}]`));
      else if (o && typeof o === "object")
        for (const [k, v] of Object.entries(o)) walk(v, p ? `${p}.${k}` : k);
    };
    walk(dict, "");
  }
}
if (dictCount !== 97) failures.push(`expected 97 dicts phrase-checked, found ${dictCount} — gate not exercised`);

// 4) rendered templates / public generators, comments stripped.
const TEMPLATES = [
  "web/src/components/AssetPage.astro",
  "web/src/pages/[lang]/status.astro",
  "web/src/pages/[lang]/developers.astro",
  "web/src/pages/[lang]/crypto.astro",
  "web/src/pages/llms.txt.ts",
  "web/src/pages/llms-full.txt.ts",
  "web/src/data/specs.ts",
  "web/src/lib/api.ts",
  "web/src/pages/openapi.json.ts",
  "openapi-spec.js",
  "web/src/lib/render.ts",
  "web/src/layouts/Base.astro",
  "card.js",
  "mcp-tools.js",
];
for (const rel of TEMPLATES) {
  if (!fs.existsSync(path.join(ROOT, rel))) { failures.push(`${rel}: template missing — gate not exercised`); continue; }
  const s = read(rel)
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/(^|[^:])\/\/.*$/gm, "$1")
    .replace(/\.(yahoo|src|provider|benchmark)\b/g, ""); // internal property accesses never render; copy strings (incl. metals.dev) still checked
  check(rel, s);
}

// 5) API payload serialisation — raw internal tags must never be
//    serialised; the neutral forms are required to exist.
{
  const RAW_PAYLOAD = [
    [/src:\s*v\.src\b/, "raw cache src serialised"],
    [/src:\s*cur\?\.src\b/, "raw overview src serialised"],
    [/provider:\s*entry\?\.src\s*\?\s*String\(entry\.src\)/, "raw provider derived from src tag"],
    [/benchmark:\s*c\??\.yahoo\b/, "upstream benchmark symbology serialised"],
    [/benchmarkTicker:\s*entry\.yahoo\b/, "upstream benchmark ticker serialised"],
    [/res\.json\(v\)/, "raw cache entry serialised"],
    [/res\.json\(RATES\)/, "raw rates object (upstream source host) serialised"],
    [/res\.json\(r\)/, "raw rates object (upstream source host) serialised"],
    [/^\s*return r;$/m, "raw rates object returned (MCP get_rates)"],
    [/er-api \$\{/, "health breach string names the upstream host"],
    [/ECB\/Frankfurter/, "health breach string names the reference provider"],
    [/feeds = \[\.\.\.bySrc\.entries\(\)\]/, "status feed names are raw provider ids"],
  ];
  const REQUIRED = [
    ["server.js", /publicSrc\(/, "publicSrc neutralisation"],
    ["server.js", /source: "Radar Price"/, "neutral rates source"],
    ["server.js", /name: `feed-\$\{i \+ 1\}`/, "neutral status feed labels"],
    ["clients.js", /source: "Radar Price"/, "neutral /v1+MCP rates source"],
    ["data-quality.js", /provider: entry\?\.src \? "Radar Price" : null/, "neutral provider"],
    ["data-quality.js", /benchmark: null/, "neutral benchmark"],
    ["data-sources.js", /benchmark: null/, "neutral registry benchmark"],
    ["mcp-tools.js", /benchmarkTicker: null/, "neutral MCP benchmarkTicker"],
    // dailyHistory rows are serialised verbatim by /api/history and
    // /api/chart, so the neutralisation must happen in db.js itself —
    // audit 2026-12-24 found raw stored tags ("backfill:<provider>",
    // "<provider>:<ticker>") reaching both public endpoints.
    ["db.js", /src: publicSrc\(r\.src\)/, "neutral history row src"],
  ];
  // snapshot-cache.js / api-limits.js also serialise API bodies (shared
  // snapshot sends, origin gzip) — same raw-tag ban applies there.
  for (const rel of ["server.js", "clients.js", "data-quality.js", "data-sources.js", "mcp-tools.js", "snapshot-cache.js", "api-limits.js", "db.js"]) {
    if (!fs.existsSync(path.join(ROOT, rel))) { failures.push(`${rel}: payload file missing — gate not exercised`); continue; }
    const s = read(rel);
    for (const [re, why] of RAW_PAYLOAD)
      // statusReport() is admin-only ops (ageHours shape) and keeps the
      // raw tag deliberately; every public serialisation must neutralise.
      if (s.split("\n").some((line) => re.test(line) && !/ageHours/.test(line)))
        failures.push(`${rel}: ${why} (payload provider leak)`);
  }
  for (const [rel, re, why] of REQUIRED) {
    if (!fs.existsSync(path.join(ROOT, rel))) { failures.push(`${rel}: missing ${why} (file absent — gate not exercised)`); continue; }
    if (!re.test(read(rel))) failures.push(`${rel}: missing ${why} (payload neutralisation removed?)`);
  }
  // clients.js neutralises the rates source on three surfaces
  // (/v1/rates, /v1/currencies, MCP get_rates) — all three must stay.
  if (fs.existsSync(path.join(ROOT, "clients.js"))) {
    const n = (read("clients.js").match(/source: "Radar Price"/g) ?? []).length;
    if (n < 3) failures.push(`clients.js: neutral rates source on ${n}/3 surfaces (/v1/rates, /v1/currencies, MCP get_rates)`);
  } else failures.push("clients.js: missing — neutral-source census not exercised");
}

// 6) JS bundle surface — no upstream-host fallback, no internal
//    monthly-series tag anywhere under web/src (code or comments:
//    comments can survive into shipped source maps / HTML).
{
  let bundleFiles = 0;
  const walk = (dir) => {
    if (!fs.existsSync(dir)) return;
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const abs = path.join(dir, e.name);
      if (e.isDirectory()) { if (e.name !== "keywords" && e.name !== "kw2") walk(abs); }
      else if (/\.(ts|astro|js|mjs)$/.test(e.name)) {
        bundleFiles++;
        const s = fs.readFileSync(abs, "utf8");
        const m = s.match(/onrender|pinksheet/i);
        if (m) failures.push(`${path.relative(ROOT, abs)}: bundle surface names "${m[0]}" (upstream host / internal tag)`);
      }
    }
  };
  walk(path.join(ROOT, "web/src"));
  if (!bundleFiles) failures.push("web/src: no bundle-surface files scanned — gate not exercised");
}

// 7) Related-search keyword data + denylist coverage.
{
  const kwDir = path.join(ROOT, "web/src/data/keywords");
  let kwFiles = 0;
  if (!fs.existsSync(kwDir)) failures.push("web/src/data/keywords: dir missing — gate not exercised");
  else {
    for (const f of fs.readdirSync(kwDir).filter((x) => x.endsWith(".json"))) {
      kwFiles++;
      const data = JSON.parse(fs.readFileSync(path.join(kwDir, f), "utf8"));
      for (const [slug, phrases] of Object.entries(data)) {
        if (!Array.isArray(phrases)) continue;
        for (const ph of phrases) {
          const m = typeof ph === "string" && ph.match(KW_BANNED);
          if (m) failures.push(`web/src/data/keywords/${f} ${slug}: branded related-search phrase "${ph}" ("${m[0]}")`);
        }
      }
    }
  }
  if (!kwFiles) failures.push("web/src/data/keywords: no keyword files scanned — gate not exercised");
  const denyPath = path.join(ROOT, "web/src/data/kw2/denylist.json");
  if (!fs.existsSync(denyPath)) failures.push("web/src/data/kw2/denylist.json: missing — denylist coverage not exercised");
  else {
    const star = JSON.parse(fs.readFileSync(denyPath, "utf8"))["*"] ?? [];
    for (const brand of KW_DENY_REQUIRED)
      if (!star.includes(brand)) failures.push(`web/src/data/kw2/denylist.json: "*" denylist no longer covers "${brand}"`);
  }
}

// 8) README — public repo front page names no provider.
if (fs.existsSync(path.join(ROOT, "README.md"))) check("README.md", read("README.md"));
else failures.push("README.md: missing — gate not exercised");

// 9) ai.txt ships twice (root + /.well-known/) from two static files, and
// the root copy declares it mirrors the well-known one. Nothing pinned
// that: the copies drifted (audit 2026-12-21 — the well-known copy had
// lost the named-crawler sentence the root copy gained), so an AI tool
// reading one path got a different policy statement than the other.
// Pin byte-identity, the machine entry points both copies announce, and
// host neutrality (the same bytes ship on apex and world, so a fixed
// host name would be wrong on one of them).
{
  const rootAi = "web/public/ai.txt";
  const wkAi = "web/public/.well-known/ai.txt";
  if (!fs.existsSync(path.join(ROOT, rootAi)) || !fs.existsSync(path.join(ROOT, wkAi)))
    failures.push("ai.txt: root or .well-known copy missing — gate not exercised");
  else {
    const a = read(rootAi);
    const b = read(wkAi);
    if (a !== b)
      failures.push("ai.txt: root and .well-known copies differ — sync them byte-for-byte");
    for (const entry of ["/llms.txt", "/llms-full.txt", "/sitemap.xml", "/sitemap-langs.json", "/openapi.json", "/mcp"])
      if (!a.includes(entry)) failures.push(`ai.txt: entry point ${entry} no longer announced`);
    // Audit 2026-12-22: methodology/developers exist only on the main
    // host, so those two links are absolute main-host URLs (a relative
    // /en/methodology/ 404s/redirects on world). Exactly those two are
    // allowed; any other fixed host (world. or a bare radarprice.org
    // elsewhere) still fails — the rest stays host-neutral.
    for (const abs of ["https://radarprice.org/en/methodology/", "https://radarprice.org/en/developers/"])
      if (!a.includes(abs)) failures.push(`ai.txt: main-host link ${abs} no longer announced absolute`);
    const neutral = a.replaceAll("https://radarprice.org/en/methodology/", "").replaceAll("https://radarprice.org/en/developers/", "");
    if (/radarprice\.org|world\./i.test(neutral))
      failures.push("ai.txt: names a fixed host outside the two absolute main-host links — both hosts ship these bytes, keep the rest host-neutral");
    check("ai.txt", a);
  }
}

if (failures.length) {
  console.error(`check-source-names: FAIL (${failures.length})`);
  for (const f of failures.slice(0, 30)) console.error(" -", f);
  process.exit(1);
}
console.log(`check-source-names: OK (no upstream provider named in public copy; ${dictCount} dicts checked)`);
