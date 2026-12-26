// Shadow-compare CLI: origin vs parallel Worker, route by route, before
// any production route exists. Read-only GETs; sends no traffic to users.
//
// Usage:
//   node tools/shadow-compare.mjs --origin https://api.radarprice.org \
//     --parallel https://radarprice-parallel-read.<acct>.workers.dev \
//     [--group parallel|gateway|all] [--symbols sample|all|none] \
//     [--tolerance-pct 0.1] [--concurrency 4] [--timeout-ms 15000] \
//     [--api-key-env SHADOW_V1_KEY] [--out shadow-report.json]
//
// Exit 0 = every compared route ok; 1 = diffs/errors; 2 = bad usage.
// The API key (gateway group) is read from the named env var only and
// never printed or written to the report. Default group is the public
// parallel reads with a symbol sample; nothing runs without explicit
// --origin and --parallel, so this can never fire by accident in CI.
import { writeFileSync } from "node:fs";
import { compareRoutes } from "../src/compare.js";
import { ROUTE_INVENTORY } from "../src/route-inventory.js";
import { SYMBOLS } from "../src/catalog-symbols.js";

const args = {};
for (let i = 2; i < process.argv.length; i += 2) {
  const k = process.argv[i];
  if (!k.startsWith("--") || process.argv[i + 1] === undefined) {
    console.error(`bad argument: ${k}`); process.exit(2);
  }
  args[k.slice(2)] = process.argv[i + 1];
}
const { origin, parallel } = args;
if (!origin || !parallel) {
  console.error("required: --origin <base> --parallel <base> (see header)");
  process.exit(2);
}
for (const [name, v] of [["origin", origin], ["parallel", parallel]]) {
  let u; try { u = new URL(v); } catch { console.error(`--${name} is not a URL`); process.exit(2); }
  if (u.protocol !== "https:" && !["127.0.0.1", "localhost"].includes(u.hostname)) {
    console.error(`--${name} must be https (http only for localhost)`); process.exit(2);
  }
}
const group = args.group || "parallel";
if (!["parallel", "gateway", "all"].includes(group)) { console.error("bad --group"); process.exit(2); }
const symbolsMode = args.symbols || "sample";
if (!["sample", "all", "none"].includes(symbolsMode)) { console.error("bad --symbols"); process.exit(2); }

const SAMPLE = ["BTC", "ETH", "GOLD", "EURUSD"].filter((s) => SYMBOLS.has(s));
const symbolList = symbolsMode === "all" ? [...SYMBOLS] : symbolsMode === "sample" ? SAMPLE : [null];

const paths = [];
for (const r of ROUTE_INVENTORY) {
  if (group !== "all" && r.cls !== group) continue;
  if (r.cls === "origin-only") continue; // never shadowed through this layer
  if (r.path.includes(":symbol") || r.path.includes(":sym")) {
    for (const s of symbolList) if (s) paths.push(r.path.replace(/:(symbol|sym)/, s));
  } else if (r.path.includes(":metal")) {
    paths.push(r.path.replace(":metal", "gold"));
  } else if (r.path.includes(":cc")) {
    paths.push(r.path.replace(":cc/history", "EG/history").replace(":cc", "EG"));
  } else {
    paths.push(r.path);
  }
}

const headers = {};
if (group !== "parallel") {
  const envName = args["api-key-env"];
  if (!envName || !process.env[envName]) {
    console.error("gateway/all group needs --api-key-env <ENV_VAR> holding a test key");
    process.exit(2);
  }
  headers["x-api-key"] = process.env[envName];
}

const report = await compareRoutes(paths, {
  originBase: origin, parallelBase: parallel, headers,
  tolerancePct: Number(args["tolerance-pct"] || 0),
  concurrency: Number(args.concurrency || 4),
  timeoutMs: Number(args["timeout-ms"] || 15_000),
});
const summary = {
  ts: new Date().toISOString(), group, symbols: symbolsMode,
  tolerancePct: Number(args["tolerance-pct"] || 0),
  total: report.total, ok: report.ok, failed: report.failed,
  byteIdentical: report.byteIdentical,
  volatileDiffs: report.volatileDiffs, withinTolerance: report.withinTolerance,
};
console.log(JSON.stringify(summary, null, 2));
for (const r of report.rows.filter((x) => !x.ok)) {
  console.log(`FAIL ${r.path} origin=${r.originStatus} parallel=${r.parallelStatus}` +
    ` diffs=${r.diffCount} errors=${r.errors.join("; ") || "-"}`);
  for (const d of r.diffs.slice(0, 5)) {
    console.log(`  ${d.path}: origin=${JSON.stringify(d.origin)} parallel=${JSON.stringify(d.parallel)}`);
  }
}
if (args.out) {
  writeFileSync(args.out, JSON.stringify({ summary, rows: report.rows }, null, 2));
  console.log(`report written: ${args.out}`);
}
process.exit(report.failed === 0 ? 0 : 1);
