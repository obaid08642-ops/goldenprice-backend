// 121: making-calc finite-output bounds. Finite-but-absurd inputs
// (a huge typed weight, a corrupt factor/fx/board figure) overflowed
// to Infinity and were rendered as a price/total. Non-finite results
// are unavailable (null where the API has null, else the module's
// existing pos()->0 convention), never a displayed figure.
// Run: node tests/combined121-making-finite.test.mjs
import { estimateGram, barBuySell, boardKaratEstimate, localGramRows, makingBoundsPerGram, defaultMakingPerGram, calcMaking } from "../web/src/lib/making-calc.ts";

let pass = 0, fail = 0;
const is = (name, got, want) => { if (Object.is(got, want)) pass++; else { fail++; console.log(`FAIL ${name}: got ${got}, want ${want}`); } };
const near = (name, got, want) => { if (got != null && Math.abs(got - want) <= 1e-9 * Math.max(1, Math.abs(want))) pass++; else { fail++; console.log(`FAIL ${name}: got ${got}, want ${want}`); } };

// normal paths unchanged
near("estimate normal", estimateGram({ spotGram: 100, factorPct: 5 }), 105);
near("estimate vat making", estimateGram({ spotGram: 100, factorPct: 10, vatPct: 14, vatOnMakingOnly: true, applyVat: true }), 111.4);
near("bar buy", barBuySell({ melt: 1000, premiumPct: 2, buybackDiscountPct: 1 }).buy, 1020);
near("bar sell", barBuySell({ melt: 1000, premiumPct: 2, buybackDiscountPct: 1 }).sell, 990);
near("board est", boardKaratEstimate({ 24: 240 }, 21).value, 210);
near("bounds pct", makingBoundsPerGram({ min: 2, max: 4, unit: "pct" }, 100).max, 4);
near("default midpoint", defaultMakingPerGram({ range: { min: 10, max: 20, unit: "per_gram" }, gramPrice: 100, fx: 1 }), 15);
near("calc total", calcMaking({ weightG: 10, gramPrice: 100, makingPerGram: 5, vatPct: 14, vatOnMakingOnly: true, vatOn: true }).total, 1057);

// overflow -> unavailable, never Infinity
is("estimate factor overflow", estimateGram({ spotGram: 1e308, factorPct: 1e308 }), 0);
is("estimate vat overflow", estimateGram({ spotGram: 1e308, factorPct: 0, vatPct: 1e308, applyVat: true }), 0);
is("bar buy overflow", barBuySell({ melt: 1e308, premiumPct: 1e308 }).buy, 0);
is("board est overflow", boardKaratEstimate({ 12: 1.7e308 }, 21), null);
is("bounds fx overflow", makingBoundsPerGram({ min: 1e308, max: 1e308, unit: "per_gram" }, 100, 1e308), null);
is("bounds pct overflow", makingBoundsPerGram({ min: 1e308, max: 1e308, unit: "pct" }, 1e308), null);
near("default midpoint no overflow", defaultMakingPerGram({ range: { min: 1.7e308, max: 1.7e308, unit: "per_gram" }, gramPrice: 100, fx: 1 }), 1.7e308);
const c = calcMaking({ weightG: 1e308, gramPrice: 1e308, makingPerGram: 1e308, vatPct: 14, vatOn: true });
is("calc metal finite", Number.isFinite(c.metal), true);
is("calc total finite", Number.isFinite(c.total), true);
const rows = localGramRows({ spot24: 1e308, board: { 12: 1.7e308 }, karats: [24, 21], factorPct: 1e308, usedDiscPct: 0 });
is("row estimate unavailable", rows[0].estimate, null);
is("row boardEst unavailable", rows[1].boardEst, null);
is("row used finite", Number.isFinite(rows[0].used), true);

console.log(`${pass}/${pass + fail} pass`);
process.exit(fail ? 1 : 0);
