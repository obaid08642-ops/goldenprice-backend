// Pure math for the free tools added in Phase 13 (karat/purity converter
// and gold savings-goal planner). No prices are fetched or invented here:
// the converter is exact karat arithmetic (karat/24 = fineness fraction)
// and the planner works only from figures the visitor types in, labelled
// as such on the page. Kept dependency-free so node --test can import it
// directly (web/scripts/tools-math.test.mjs) and Astro can bundle it.

export const KARATS = [24, 22, 21, 18, 14, 10];

const pos = (v) => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : null;
};
const nonNeg = (v) => {
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? n : null;
};

/** Fineness fraction for a karat value (21K -> 0.875). Null if invalid. */
export function finenessOfKarat(karat) {
  const k = pos(karat);
  return k != null && k <= 24 ? k / 24 : null;
}

/**
 * Convert a gold weight between karats, preserving pure-gold content.
 * Input fineness may be given directly (per-mille, e.g. 875) instead of
 * a karat. Returns null on any invalid input — never a guessed figure.
 */
export function karatConvert({ grams, fromKarat, fromFinenessPermille } = {}) {
  const g = pos(grams);
  let fine = null;
  if (fromFinenessPermille != null && fromFinenessPermille !== "") {
    const p = pos(fromFinenessPermille);
    fine = p != null && p <= 1000 ? p / 1000 : null;
  } else {
    fine = finenessOfKarat(fromKarat);
  }
  if (g == null || fine == null) return null;
  const pureGrams = g * fine;
  return {
    grams: g,
    fineness: fine,
    finenessPermille: fine * 1000,
    karat: fine * 24,
    pureGrams,
    alloyGrams: g - pureGrams,
    // Weight of the same pure gold expressed at each standard karat.
    equivalents: KARATS.map((k) => ({ karat: k, finenessPermille: (k / 24) * 1000, grams: pureGrams / (k / 24) })),
  };
}

/**
 * Gold savings-goal plan from visitor-entered figures only.
 * targetGrams/currentGrams are grams at the chosen karat; pricePerGram is
 * the visitor's own price for one gram at that karat (any currency — the
 * planner is currency-agnostic and never substitutes a live price).
 * monthlyAmount is what they set aside each month in the same currency.
 * Returns null on invalid input. `months` is null when no monthly amount
 * is given (the required monthly amount for `monthsWanted` is returned
 * instead when that is provided).
 */
export function savingsPlan({ targetGrams, currentGrams = 0, pricePerGram, monthlyAmount, monthsWanted } = {}) {
  const target = pos(targetGrams);
  const current = nonNeg(currentGrams);
  const price = pos(pricePerGram);
  if (target == null || current == null || price == null) return null;
  const remainingGrams = Math.max(0, target - current);
  const remainingCost = remainingGrams * price;
  const monthly = monthlyAmount == null || monthlyAmount === "" ? null : pos(monthlyAmount);
  if (monthlyAmount != null && monthlyAmount !== "" && monthly == null) return null;
  const wanted = monthsWanted == null || monthsWanted === "" ? null : pos(monthsWanted);
  if (monthsWanted != null && monthsWanted !== "" && (wanted == null || !Number.isInteger(wanted))) return null;
  const months = remainingGrams === 0 ? 0 : monthly != null ? Math.ceil(remainingCost / monthly) : null;
  return {
    targetGrams: target,
    currentGrams: current,
    remainingGrams,
    pricePerGram: price,
    remainingCost,
    totalCost: target * price,
    months,
    gramsPerMonth: monthly != null ? monthly / price : null,
    requiredMonthly: wanted != null ? remainingCost / wanted : null,
    // Same goal if the entered gram price were 20%/10% lower or higher —
    // arithmetic scenarios on the visitor's figure, not a forecast.
    scenarios: [-20, -10, 0, 10, 20].map((pct) => {
      const p = price * (1 + pct / 100);
      return {
        pct,
        pricePerGram: p,
        remainingCost: remainingGrams * p,
        months: remainingGrams === 0 ? 0 : monthly != null ? Math.ceil((remainingGrams * p) / monthly) : null,
      };
    }),
  };
}
