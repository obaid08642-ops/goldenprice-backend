// check-source-names.mjs — owner rule (2026-12-10): upstream data
// providers are NEVER named in rendered/public copy; the source shown is
// the Radar Price backend. This guard fails the build if a provider name
// re-enters a public surface:
//   - data-sources.js public strings (provider name/license, method,
//     frequency) — internal provider KEYS stay legal (never rendered);
//   - status page copy (web/src/data/status.ts values);
//   - all 97 dictionaries (except content.*.about asset descriptions,
//     e.g. BNB's ecosystem description — that names the asset, not a feed);
//   - rendered templates / public generators (asset page, status,
//     developers, llms.txt, OpenAPI, render, share card, base layout,
//     MCP tool descriptions), comments stripped.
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
  /twelvedata|twelve data|saudigold|yahoo finance|coingecko|binance|coincap|metals\.dev|kitco|trading ?economics|westmetall|pink sheet|\bfred\b|open\.er-api|exchangerate-api|alpha ?vantage|world bank/i;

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
for (const dir of ["web/src/i18n/lang", "web/src/i18n/lang-world"]) {
  const abs = path.join(ROOT, dir);
  if (!fs.existsSync(abs)) continue;
  for (const f of fs.readdirSync(abs).filter((x) => x.endsWith(".json"))) {
    const dict = JSON.parse(fs.readFileSync(path.join(abs, f), "utf8"));
    const walk = (o, p) => {
      if (typeof o === "string") {
        if (!/^content\.[^.]+\.about$/.test(p)) check(`${dir}/${f} ${p}`, o);
      } else if (Array.isArray(o)) o.forEach((v, i) => walk(v, `${p}[${i}]`));
      else if (o && typeof o === "object")
        for (const [k, v] of Object.entries(o)) walk(v, p ? `${p}.${k}` : k);
    };
    walk(dict, "");
  }
}

// 4) rendered templates / public generators, comments stripped.
const TEMPLATES = [
  "web/src/components/AssetPage.astro",
  "web/src/pages/[lang]/status.astro",
  "web/src/pages/[lang]/developers.astro",
  "web/src/pages/[lang]/crypto.astro",
  "web/src/pages/llms.txt.ts",
  "web/src/pages/openapi.json.ts",
  "web/src/lib/render.ts",
  "web/src/layouts/Base.astro",
  "card.js",
  "mcp-tools.js",
];
for (const rel of TEMPLATES) {
  if (!fs.existsSync(path.join(ROOT, rel))) continue;
  const s = read(rel)
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/(^|[^:])\/\/.*$/gm, "$1");
  check(rel, s);
}

if (failures.length) {
  console.error(`check-source-names: FAIL (${failures.length})`);
  for (const f of failures.slice(0, 30)) console.error(" -", f);
  process.exit(1);
}
console.log("check-source-names: OK (no upstream provider named in public copy)");
