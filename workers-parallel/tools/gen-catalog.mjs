// Regenerate src/catalog-symbols.js from ../../catalog.js (repo root).
// Fails loudly on count drift or duplicates so the parallel layer can never
// silently serve a symbol the catalog dropped, or miss one it added.
import { writeFileSync } from "node:fs";
import { CATALOG } from "../../catalog.js";

const pairs = CATALOG.map((a) => [a.sym, a.kind]);
if (pairs.length !== 157) throw new Error(`catalog count ${pairs.length} != 157 — update README-AR.md numbers deliberately`);
if (new Set(pairs.map(([s]) => s)).size !== pairs.length) throw new Error("duplicate symbols in catalog");
const lines = pairs.map(([s, k]) => `  ["${s}","${k}"]`).join(",\n");
writeFileSync(new URL("../src/catalog-symbols.js", import.meta.url),
  `// Generated from catalog.js CATALOG (157 assets) — symbol+kind only.\n// Regenerate: node tools/gen-catalog.mjs (fails loudly if count != 157 or dupes)\n// No upstream provider names or feed symbology here (owner rule).\nexport const CATALOG_PAIRS = [\n${lines},\n];\nexport const SYMBOLS = new Set(CATALOG_PAIRS.map(([s]) => s));\nexport const KIND_OF = new Map(CATALOG_PAIRS);\n`);
console.log(`wrote ${pairs.length} symbols`);
