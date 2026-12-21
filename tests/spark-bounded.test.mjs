// 0930: the sparkline series was value-sanitized (0525) but never
// length-bounded. The backend contract is closes.slice(-8) (server.js),
// yet a malformed/compromised overview payload could ship e.g. 200,000
// finite positive points per item: sanitizeItemChangeSpark kept them
// all, then render.ts spark() spread them into Math.min(...vals) —
// RangeError: Maximum call stack size exceeded at ~200k points, failing
// the whole build / crashing the live poll paint — and even below the
// crash threshold each point became ~12 chars of SVG path in every
// markets table on every built page. The sanitizer must keep only the
// last SPARK_MAX valid points (the 92px-wide sparkline cannot show
// more), and spark() must not spread its input into Math.min/max.
// Run: node tests/spark-bounded.test.mjs (also runs under node --test)
import { readFileSync } from "node:fs";
import { sanitizeItemChangeSpark } from "../web/src/lib/api.ts";

let pass = 0, fail = 0;
const is = (name, got, want) => { if (got === want) { pass++; } else { fail++; console.log(`FAIL ${name}: got ${got}, want ${want}`); } };
const eqArr = (name, got, want) => is(name, JSON.stringify(got), JSON.stringify(want));

// --- the defect: unbounded length survives sanitizing ---
const huge = { GOLD: { changePct: 1, spark: Array.from({ length: 200_000 }, (_, i) => i + 1) } };
sanitizeItemChangeSpark(huge);
is("200k-point spark is capped at 64", huge.GOLD.spark.length, 64);
is("cap keeps the LAST points (most recent)", huge.GOLD.spark[63], 200_000);
is("cap keeps order", huge.GOLD.spark[0], 200_000 - 63);

// --- contract shape unchanged: the real 8-point series passes through ---
const normal = { GOLD: { changePct: -0.5, spark: [10, 11, 9, 12, 12, 13, 12, 14] } };
sanitizeItemChangeSpark(normal);
eqArr("8-point spark unchanged", normal.GOLD.spark, [10, 11, 9, 12, 12, 13, 12, 14]);
is("finite changePct unchanged", normal.GOLD.changePct, -0.5);

// --- 0525 value rules still hold, junk does not eat the cap budget ---
const junkTail = { GOLD: { changePct: "x", spark: [...Array.from({ length: 100 }, (_, i) => i + 1), ...Array(500).fill(-1), NaN, "5", null, 0] } };
sanitizeItemChangeSpark(junkTail);
is("junk tail: still 64 valid points kept", junkTail.GOLD.spark.length, 64);
is("junk tail: last valid point kept", junkTail.GOLD.spark[63], 100);
is("non-finite changePct still nulled", junkTail.GOLD.changePct, null);

const notArray = { GOLD: { changePct: 0, spark: "1,2,3" }, SILVER: { changePct: 0 } };
sanitizeItemChangeSpark(notArray);
eqArr("non-array spark still []", notArray.GOLD.spark, []);
eqArr("missing spark still []", notArray.SILVER.spark, []);

// --- defence in depth at the sink: spark() must not spread vals ---
const renderSrc = readFileSync(new URL("../web/src/lib/render.ts", import.meta.url), "utf8");
is("spark() has no Math.min/max spread of vals", /Math\.(min|max)\(\.\.\.vals\)/.test(renderSrc), false);

console.log(`\nspark-bounded: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
