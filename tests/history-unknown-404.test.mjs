// history-unknown-404.test.mjs — audit 2026-12-24 item A:
// GET /api/history/:symbol answered 200 { source: "cache", history: [] }
// for symbols that do not exist at all (verified live:
// /api/history/ZZZZUNKNOWN -> 200 empty), so a typo was indistinguishable
// from a real asset with no rows yet. The keyed twin /v1/chart already
// returns 404 { error: "unknown symbol" } for non-catalog symbols, and
// /embed/:symbol reserves 404 for symbols absent from the catalog.
//
// The fix is data-aware, NOT catalog-only: FX_USD_EGP and SLX are real
// recorded symbols outside the catalog (FX_USD_EGP verified live with DB
// rows), so any symbol with DB or cache rows still returns 200, and a
// known-but-empty symbol (catalog, or live in cache.prices) still
// returns 200 []. Only unknown-and-dataless is 404.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const server = fs.readFileSync(path.join(ROOT, "server.js"), "utf8");

let failures = 0;
const check = (name, ok) => {
  if (!ok) {
    failures++;
    console.error(`FAIL ${name}`);
  }
};

// Isolate the history handler so pins cannot be satisfied by other routes.
const start = server.indexOf('app.get("/api/history/:symbol"');
const longStart = server.indexOf('app.get("/api/history/:symbol/long"', start);
const end = longStart > start ? longStart : server.indexOf('app.get("/api/chart/:symbol"', start);
check("history handler found", start >= 0 && end > start);
const handler = server.slice(start, end);

// Wiring pins.
check("BY_SYM already imported (no new import needed)",
  /import \{ CATALOG, BY_SYM \} from "\.\/catalog\.js";/.test(server));
check("DB rows still return 200 first",
  /if \(rows && rows\.length\) \{ res\.set\("Cache-Control", "public, max-age=60, s-maxage=300, stale-while-revalidate=600"\); return res\.json\(\{ symbol, source: "db", history: rows \}\); \}/.test(handler));
check("cache rows captured before the 404 decision",
  /const cached = \(cache\.history && cache\.history\[symbol\]\) \|\| \[\];/.test(handler));
check("404 only when dataless AND not catalog AND not live-priced",
  /if \(!cached\.length && !BY_SYM\[symbol\] && !\(cache\.prices && cache\.prices\[symbol\]\)\)/.test(handler));
check('404 body matches /v1/chart contract, no-store like final 404',
  /return res\.status\(404\)\.set\("Cache-Control", "no-store"\)\.json\(\{ error: "unknown symbol" \}\);/.test(handler));
check("known-but-empty still 200 cache []",
  /res\.json\(\{ symbol, source: "cache", history: cached \}\);/.test(handler));
check("rate limit still first",
  handler.indexOf('limited(clientIp(req), "history"') < handler.indexOf("status(404)"));
check("old unconditional empty-200 fallback gone",
  !/history: \(cache\.history && cache\.history\[symbol\]\) \|\| \[\]/.test(handler));

// Behaviour simulation of the pinned decision (mirrors handler order:
// DB rows -> cache rows -> unknown 404 -> known-empty 200).
function decide({ dbRows = 0, cached = 0, inCatalog = false, livePriced = false }) {
  if (dbRows) return [200, "db"];
  if (!cached && !inCatalog && !livePriced) return [404, "unknown symbol"];
  return [200, "cache"];
}
const cases = [
  ["unknown, no data (ZZZZUNKNOWN)", {}, [404, "unknown symbol"]],
  ["catalog, DB rows (GOLD)", { dbRows: 26, inCatalog: true }, [200, "db"]],
  ["non-catalog, DB rows (FX_USD_EGP)", { dbRows: 28 }, [200, "db"]],
  ["non-catalog, cache rows only", { cached: 3 }, [200, "cache"]],
  ["catalog, no rows yet", { inCatalog: true }, [200, "cache"]],
  ["non-catalog live-priced, no rows (SLX feed hiccup)", { livePriced: true }, [200, "cache"]],
];
for (const [name, input, want] of cases) {
  const got = decide(input);
  check(`behaviour: ${name} -> ${want[0]}`, got[0] === want[0] && got[1] === want[1]);
}

// Negative control: stripping the 404 branch must break the pins above,
// proving they pin the fix and not incidental text.
const mutated = handler.replace(/if \(!cached\.length[\s\S]*?unknown symbol" \}\);/, "");
check("negative control: mutated handler loses the 404 pin",
  !/status\(404\)/.test(mutated) && /status\(404\)/.test(handler));

if (failures) {
  console.error(`history-unknown-404: ${failures} FAIL`);
  process.exit(1);
}
console.log("history-unknown-404 OK");
