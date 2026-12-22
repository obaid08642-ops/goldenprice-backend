// 131: My Gold maths numeric hardening — invalid inputs must yield
// "unavailable" (null/0/NaN purity), never a negative, infinite or
// boolean-coerced figure, and never throw on poisoned stored data.
import { karatToPurity, purityToKarat, pureGrams, priceHolding, summarize, sanitizeHoldings } from "../web/src/lib/mygold-math.ts";

let pass = 0, fail = 0;
const is = (name, got, want) => { if (Object.is(got, want)) pass++; else { fail++; console.log(`FAIL ${name}: got ${got}, want ${want}`); } };
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log(`FAIL ${name}`); } };
const R = { USD: 1, EGP: 54.8 };

// karat: standard values unchanged, impossible karats are not a purity
is("21K", karatToPurity(21), 0.875);
is("24K", karatToPurity(24), 1);
ok("karat -24 NaN", Number.isNaN(karatToPurity(-24)));
ok("karat 48 NaN", Number.isNaN(karatToPurity(48)));
ok("karat 0 NaN", Number.isNaN(karatToPurity(0)));
ok("karat NaN NaN", Number.isNaN(karatToPurity(NaN)));
ok("karat true NaN", Number.isNaN(karatToPurity(true)));
is("purityToKarat NaN", purityToKarat(NaN), null);
is("purityToKarat 2", purityToKarat(2), null);

// pureGrams: normal unchanged, invalid quantity/purity is 0, never negative/∞
is("10g 21K", pureGrams({ qty: 10, unit: "g", purity: 0.875 }), 8.75);
is("neg qty", pureGrams({ qty: -10, unit: "g", purity: 1 }), 0);
is("purity 2", pureGrams({ qty: 10, unit: "g", purity: 2 }), 0);
is("purity 0", pureGrams({ qty: 10, unit: "g", purity: 0 }), 0);
is("qty NaN", pureGrams({ qty: NaN, unit: "g", purity: 1 }), 0);
is("qty overflow oz", pureGrams({ qty: 1e308, unit: "oz", purity: 1 }), 0);
is("null holding grams", pureGrams(null), 0);

// priceHolding: no negative/infinite figures, no throw on poisoned inputs
is("normal value", priceHolding({ sym: "GOLD", qty: 1, unit: "oz", purity: 1 }, { GOLD: 2400 }, R, "USD").value, 2400);
is("neg qty value null", priceHolding({ sym: "GOLD", qty: -1, unit: "oz", purity: 1 }, { GOLD: 2400 }, R, "USD").value, null);
is("gainPct overflow null", priceHolding({ sym: "GOLD", qty: 1, unit: "oz", purity: 1, buyPrice: 1e-308, buyCur: "USD" }, { GOLD: 1e308 }, R, "USD").gainPct, null);
is("bool buyPrice cost null", priceHolding({ sym: "GOLD", qty: 1, unit: "oz", purity: 1, buyPrice: true, buyCur: "USD" }, { GOLD: 2400 }, R, "USD").cost, null);
is("null holding value null", priceHolding(null, { GOLD: 2400 }, R, "USD").value, null);
is("null prices value null", priceHolding({ sym: "GOLD", qty: 1, unit: "oz", purity: 1 }, null, R, "USD").value, null);
is("null rates value null", priceHolding({ sym: "GOLD", qty: 1, unit: "oz", purity: 1 }, { GOLD: 2400 }, null, "USD").value, null);
is("prototype sym value null", priceHolding({ sym: "constructor", qty: 1, unit: "oz", purity: 1 }, { GOLD: 2400 }, R, "USD").value, null);
is("prototype cur value null", priceHolding({ sym: "GOLD", qty: 1, unit: "oz", purity: 1 }, { GOLD: 2400 }, R, "constructor").value, null);

// summarize: poisoned containers/rows are unpriced, never a throw
const empty = summarize(null, { GOLD: 2400 }, R, "USD");
is("summarize null total", empty.totalValue, null);
is("summarize null rows", empty.rows.length, 0);
const mixed = summarize([null, { sym: "GOLD", qty: 1, unit: "oz", purity: 1 }], { GOLD: 2400 }, R, "USD");
is("mixed total", mixed.totalValue, 2400);
is("mixed partial", mixed.partial, true);
is("mixed null row value", mixed.rows[0].value, null);

// sanitize: booleans/arrays are not numbers; numeric strings still import
is("bool qty rejected", sanitizeHoldings([{ sym: "GOLD", qty: true, purity: 1 }]).length, 0);
is("bool purity rejected", sanitizeHoldings([{ sym: "GOLD", qty: 1, purity: true }]).length, 0);
is("array qty rejected", sanitizeHoldings([{ sym: "GOLD", qty: [5], purity: 1 }]).length, 0);
const str = sanitizeHoldings([{ sym: "GOLD", qty: "10", purity: "0.875", buyPrice: "100", buyCur: "USD" }]);
is("string qty kept", str[0]?.qty, 10);
is("string purity kept", str[0]?.purity, 0.875);
is("string buyPrice kept", str[0]?.buyPrice, 100);
is("bool buyPrice dropped", sanitizeHoldings([{ sym: "GOLD", qty: 1, purity: 1, buyPrice: true, buyCur: "USD" }])[0]?.buyPrice, null);

console.log(`combined131: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
