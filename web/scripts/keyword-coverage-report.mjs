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
const report = { generatedAt: new Date().toISOString(), sources, plantCaps: PLANT_CAPS, ...stats };
const args = process.argv.slice(2);
const out = args.find((a) => a.startsWith("--out="))?.slice(6);
const text = args.includes("--json") || out
  ? JSON.stringify(report, null, 2)
  : [
      `combos ${stats.combos} (${stats.combosWithHarvested} with harvested phrases), languages ${stats.languages}, assets ${stats.assets}`,
      `harvested phrases ${stats.harvestedPhrases}, structured (composed) ${stats.structuredPhrases}`,
      `sources: ${sources.map((s) => `${s.dir} (${s.files} files)`).join(", ") || "none"}`,
      `top assets: ${stats.topAssets.slice(0, 10).map((a) => `${a.slug}=${a.phrases}`).join(" ")}`,
      `thinnest assets: ${stats.thinnestAssets.slice(0, 10).map((a) => `${a.slug}=${a.phrases}`).join(" ")}`,
    ].join("\n");
if (out) writeFileSync(out, text + "\n"); else console.log(text);
