// history-src-names.test.mjs — audit 2026-12-24: the public
// /api/history and /api/chart endpoints serialised dailyHistory rows
// verbatim, so stored src tags naming the upstream provider
// ("backfill:<provider>", "<provider>:<ticker>", monthly-series tags)
// reached anyone, breaking the owner rule that providers are never
// named in a public payload (check-source-names) and the OpenAPI
// 1.1.0 promise that src carries neutral Radar Price values only.
// db.js now neutralises every row through publicSrc before return;
// this test pins that wiring and the neutral mapping itself.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { publicSrc } from "../data-quality.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const db = fs.readFileSync(path.join(ROOT, "db.js"), "utf8");
const guard = fs.readFileSync(
  path.join(ROOT, "web/scripts/check-source-names.mjs"),
  "utf8",
);

let failures = 0;
const check = (name, ok) => {
  if (!ok) {
    failures++;
    console.error(`FAIL ${name}`);
  }
};

// Wiring: db.js imports the shared neutraliser and applies it to
// every dailyHistory row (stored and queued-merge alike).
check("db.js imports publicSrc", /import \{ publicSrc \} from "\.\/data-quality\.js";/.test(db));
check(
  "dailyHistory neutralises row src",
  /return merged\.map\(\(r\) => \(\{ \.\.\.r, src: publicSrc\(r\.src\) \}\)\);/.test(db),
);
check(
  "no unmapped dailyHistory return remains",
  !/return merged === rows \? rows\.map/.test(db),
);

// Guard: check-source-names pins the neutralisation and scans db.js.
check("guard pins db.js neutralisation", /"db\.js", \/src: publicSrc\\\(r\\\.src\\\)\//.test(guard));
check("guard scans db.js payloads", /"api-limits\.js", "db\.js"\]/.test(guard));

// Mapping: raw stored tags never survive; semantic classes stay.
const BANNED = /yahoo|coingecko|twelvedata|kitco|binance|pinksheet|worldbank|fred/i;
for (const raw of [
  "backfill:yahoo",
  "yahoo:AAPL",
  "yahoo:EURUSD=X",
  "twelvedata:XAU/USD",
  "coingecko",
  "worldbank-pinksheet",
]) {
  const out = publicSrc(raw);
  check(`publicSrc(${raw}) names no provider`, !!out && !BANNED.test(out));
}
check("monthly class kept", publicSrc("worldbank-pinksheet") === "monthly");
check("manual class kept", publicSrc("manual") === "manual");
check("empty src stays null", publicSrc("") === null && publicSrc(null) === null);

if (failures) {
  console.error(`history-src-names: ${failures} FAIL`);
  process.exit(1);
}
console.log("history-src-names OK");
