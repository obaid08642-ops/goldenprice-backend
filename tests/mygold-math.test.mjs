// Headless logic tests for the My Gold valuation maths.
// Run: node tests/mygold-math.test.mjs   (Node >= 22 strips the .ts types natively)
import { TROY_OZ_G, karatToPurity, purityToKarat, pureGrams, priceHolding, summarize, sanitizeHoldings } from "../web/src/lib/mygold-math.ts";

let pass = 0, fail = 0;
const eq = (name, got, want, eps = 1e-9) => {
  const ok = want == null ? got == null : got != null && Math.abs(got - want) <= eps * Math.max(1, Math.abs(want));
  if (ok) { pass++; } else { fail++; console.log(`FAIL ${name}: got ${got}, want ${want}`); }
};
const is = (name, got, want) => { if (got === want) { pass++; } else { fail++; console.log(`FAIL ${name}: got ${got}, want ${want}`); } };

// --- purity / karat ---
eq("24K purity", karatToPurity(24), 1);
eq("21K purity", karatToPurity(21), 0.875);
eq("18K purity", karatToPurity(18), 0.75);
eq("14K purity", karatToPurity(14), 14 / 24);
is("purity->21K", purityToKarat(0.875), 21);
is("purity->24K", purityToKarat(1), 24);
is("purity .999 reads as 24K", purityToKarat(0.999), 24); // bullion-grade fine gold is sold as 24K; valuation always uses the stored purity itself
is("purity .916 (22K, unsupported) not a karat", purityToKarat(0.916), null);
is("purity .8 not a karat", purityToKarat(0.8), null);

// --- pure grams ---
eq("10g 21K pure", pureGrams({ sym: "GOLD", qty: 10, unit: "g", purity: 0.875 }), 8.75);
eq("1oz pure grams", pureGrams({ sym: "GOLD", qty: 1, unit: "oz", purity: 1 }), TROY_OZ_G);
eq("2oz 18K pure", pureGrams({ sym: "GOLD", qty: 2, unit: "oz", purity: 0.75 }), 2 * TROY_OZ_G * 0.75);
eq("silver 100g .999", pureGrams({ sym: "SILVER", qty: 100, unit: "g", purity: 0.999 }), 99.9);

// --- single holding value ---
const R = { USD: 1, EGP: 54.8, EUR: 0.91 };
eq("1oz gold @2400 USD", priceHolding({ sym: "GOLD", qty: 1, unit: "oz", purity: 1 }, { GOLD: 2400 }, R, "USD").value, 2400);
eq("10g 21K gold in EGP", priceHolding({ sym: "GOLD", qty: 10, unit: "g", purity: 0.875 }, { GOLD: 2400 }, R, "EGP").value, (8.75 / TROY_OZ_G) * 2400 * 54.8, 1e-6);
eq("silver oz @30 in EUR", priceHolding({ sym: "SILVER", qty: 1, unit: "oz", purity: 1 }, { SILVER: 30 }, R, "EUR").value, 30 * 0.91);

// --- gain / loss, same currency ---
const g1 = priceHolding({ sym: "GOLD", qty: 1, unit: "oz", purity: 1, buyPrice: 2000, buyCur: "USD" }, { GOLD: 2400 }, R, "USD");
eq("gain abs", g1.gain, 400); eq("gain pct", g1.gainPct, 20);
const g2 = priceHolding({ sym: "GOLD", qty: 1, unit: "oz", purity: 1, buyPrice: 3000, buyCur: "USD" }, { GOLD: 2400 }, R, "USD");
eq("loss abs", g2.gain, -600); eq("loss pct", g2.gainPct, -20);

// --- gain with cost paid in another currency (5480 EGP = 100 USD at 54.8) ---
const g3 = priceHolding({ sym: "GOLD", qty: 1, unit: "oz", purity: 1, buyPrice: 5480, buyCur: "EGP" }, { GOLD: 2400 }, R, "USD");
eq("cost converted EGP->USD", g3.cost, 100); eq("gain after fx cost", g3.gain, 2300);

// --- honesty: missing data is null, never a placeholder ---
is("no price -> value null", priceHolding({ sym: "GOLD", qty: 1, unit: "oz", purity: 1 }, {}, R, "USD").value, null);
is("null price -> value null", priceHolding({ sym: "GOLD", qty: 1, unit: "oz", purity: 1 }, { GOLD: null }, R, "USD").value, null);
is("missing fx -> value null", priceHolding({ sym: "GOLD", qty: 1, unit: "oz", purity: 1 }, { GOLD: 2400 }, R, "JPY").value, null);
is("no buy price -> cost null", priceHolding({ sym: "GOLD", qty: 1, unit: "oz", purity: 1 }, { GOLD: 2400 }, R, "USD").cost, null);
is("unknown buy cur -> cost null", priceHolding({ sym: "GOLD", qty: 1, unit: "oz", purity: 1, buyPrice: 5, buyCur: "XXX" }, { GOLD: 2400 }, R, "USD").cost, null);
is("zero cost -> pct null", priceHolding({ sym: "GOLD", qty: 1, unit: "oz", purity: 1, buyPrice: 0, buyCur: "USD" }, { GOLD: 2400 }, R, "USD").gainPct, null);

// --- summary ---
const hs = [
  { id: "a", sym: "GOLD", qty: 1, unit: "oz", purity: 1, buyPrice: 2000, buyCur: "USD" },
  { id: "b", sym: "SILVER", qty: 10, unit: "oz", purity: 1, buyPrice: 250, buyCur: "USD" },
  { id: "c", sym: "PLATINUM", qty: 5, unit: "g", purity: 1 }, // no price fed -> unpriced
];
const s = summarize(hs, { GOLD: 2400, SILVER: 30 }, R, "USD");
eq("total value", s.totalValue, 2400 + 300);
is("priced count", s.pricedCount, 2);
is("partial flagged", s.partial, true);
eq("total cost", s.totalCost, 2250);
eq("summary gain", s.gain, 450);
eq("summary gain pct", s.gainPct, 20);
eq("gold value", s.goldValue, 2400);
eq("silver value", s.silverValue, 300);
eq("ratio Au:Ag", s.ratio, 8);
const sEmpty = summarize([], { GOLD: 2400 }, R, "USD");
is("empty total null", sEmpty.totalValue, null);
is("empty not partial", sEmpty.partial, false);
is("empty ratio null", sEmpty.ratio, null);

// --- sanitize (import path) ---
const clean = sanitizeHoldings([
  { sym: "GOLD", qty: 5, unit: "g", purity: 0.875, buyPrice: 300, buyCur: "USD", buyDate: "2024-01-15", label: "ring" },
  { sym: "DOGE", qty: 5, unit: "g", purity: 1 },
  { sym: "SILVER", qty: -2, unit: "g", purity: 1 },
  { sym: "SILVER", qty: 2, unit: "oz", purity: 1.5 },
  "junk",
]);
is("sanitize keeps 1 of 5", clean.length, 1);
is("sanitize keeps label", clean[0]?.label, "ring");
is("sanitize non-array", sanitizeHoldings({}).length, 0);

console.log(`\nmygold-math: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
