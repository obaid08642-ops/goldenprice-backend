#!/usr/bin/env node
// Keyword coverage report (Phase 8 slice D). Scans the harvested corpus
// (src/data/keywords/*.json, chunked <combo>.xN.json merged back) plus any
// extended corpus other Phase 8 slices add (src/data/keywords-extended/
// or *.ext*.json beside the corpus), and reports coverage with harvested
// vs structured provenance kept separate. Read-only.
// Usage: node scripts/keyword-coverage-report.mjs [--json] [--out=FILE]
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { coverageStats, PLANT_CAPS } from "../src/lib/keyword-planting.js";

const here = dirname(fileURLToPath(import.meta.url));
const webRoot = join(here, "..");
const corpus = {};
const sources = [];
for (const dir of ["src/data/keywords", "src/data/keywords-extended"]) {
  const abs = join(webRoot, dir);
  if (!existsSync(abs)) continue;
  let files = 0;
  for (const f of readdirSync(abs).filter((x) => x.endsWith(".json"))) {
    const combo = f.replace(/(?:\.x\d+)?(?:\.ext\d*)?\.json$/, "");
    const data = JSON.parse(readFileSync(join(abs, f), "utf8"));
    corpus[combo] = corpus[combo] ?? {};
    for (const [slug, phrases] of Object.entries(data)) {
      const prev = corpus[combo][slug] ?? [];
      const seen = new Set(prev.map((s) => String(s).toLowerCase()));
      corpus[combo][slug] = [...prev, ...(Array.isArray(phrases) ? phrases.filter((s) => !seen.has(String(s).toLowerCase())) : [])];
    }
    files++;
  }
  sources.push({ dir, files });
}
const stats = coverageStats(corpus);
// Phase 10: the report previously counted ONLY the base corpus and
// silently omitted the Phase 8/9 harvested layers, understating real
// coverage and hiding which layer a phrase came from. Count each layer
// separately (provenance never blended); shapes differ per layer:
// keywords-top {slug:{source:[phrases]}}, kw2 {slug:[{p,s,m}]}.
function countLayer(dir, shape) {
  const abs = join(webRoot, dir);
  if (!existsSync(abs)) return { dir, files: 0, phrases: 0, languages: 0 };
  let files = 0, phrases = 0; const langs = new Set();
  for (const f of readdirSync(abs).filter((x) => x.endsWith(".json") && !x.startsWith("_") && x !== "coverage.json")) {
    const data = JSON.parse(readFileSync(join(abs, f), "utf8"));
    let n = 0;
    for (const v of Object.values(data)) {
      if (shape === "bySource") for (const arr of Object.values(v ?? {})) n += Array.isArray(arr) ? arr.length : 0;
      else n += Array.isArray(v) ? v.length : 0;
    }
    if (n) { langs.add(f.replace(/\.json$/, "")); phrases += n; files++; }
  }
  return { dir, files, phrases, languages: langs.size };
}
const layers = [
  { name: "base-corpus", harvested: stats.harvestedPhrases, structured: stats.structuredPhrases, combos: stats.combos },
  { name: "keywords-top (P8-A)", ...countLayer("src/data/keywords-top", "bySource") },
  { name: "kw2-toplangs (P8-B)", ...countLayer("src/data/kw2/toplangs", "tagged") },
  { name: "kw2-round2 (P9)", ...countLayer("src/data/kw2/round2", "tagged") },
];
try {
  const li = JSON.parse(readFileSync(join(webRoot, "src/data/local-intent-corpus.json"), "utf8"));
  layers.push({ name: "local-intent-corpus (P8-C, decontaminated P10)", phrases: li._phrases, countries: li._countries });
} catch {}
const report = { generatedAt: new Date().toISOString(), sources, layers, plantCaps: PLANT_CAPS, ...stats };
const args = process.argv.slice(2);
const out = args.find((a) => a.startsWith("--out="))?.slice(6);
const text = args.includes("--json") || out
  ? JSON.stringify(report, null, 2)
  : [
      `combos ${stats.combos} (${stats.combosWithHarvested} with harvested phrases), languages ${stats.languages}, assets ${stats.assets}`,
      `harvested phrases ${stats.harvestedPhrases}, structured (composed) ${stats.structuredPhrases}`,
      `sources: ${sources.map((s) => `${s.dir} (${s.files} files)`).join(", ") || "none"}`,
      ...layers.map((l) => `layer ${l.name}: ${l.phrases ?? l.harvested} phrases${l.languages ? `, ${l.languages} languages` : ""}${l.countries ? `, ${l.countries} countries` : ""}${l.structured ? ` (+${l.structured} structured)` : ""}`),
      `top assets: ${stats.topAssets.slice(0, 10).map((a) => `${a.slug}=${a.phrases}`).join(" ")}`,
      `thinnest assets: ${stats.thinnestAssets.slice(0, 10).map((a) => `${a.slug}=${a.phrases}`).join(" ")}`,
    ].join("\n");
if (out) writeFileSync(out, text + "\n"); else console.log(text);
