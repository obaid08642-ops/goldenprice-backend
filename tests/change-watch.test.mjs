// Month-precision fuel row dates — run: node tests/change-watch.test.mjs
// Boards that publish only a reference month (BI 2025-12, DM 2026-09,
// SC 2026-07) store YYYY-MM; no day may be invented for them. The build
// guard accepts that precision for row dates only, judging age at the
// month's earliest instant so the 550-day cap never bites late, while
// registry bookkeeping and extracted candidate dates stay YYYY-MM-DD.
import assert from "node:assert";
import { HARD_CAP_DAYS, parseDate, parseRowDate, validDay, validMonth, validRowDate, validateBundle } from "../web/scripts/change-watch.mjs";

// The three live month-precision rows, plus ordinary day rows.
for (const s of ["2025-12", "2026-09", "2026-07"]) {
  assert.equal(validMonth(s), true, s);
  assert.equal(validRowDate(s), true, s);
  assert.equal(validDay(s), false, s); // still not a day date
}
assert.equal(validRowDate("2026-12-10"), true);
assert.equal(validMonth("2026-12-10"), false);

// Garbage / rollover / out-of-range months stay rejected (no NaN slip).
for (const s of ["2026-13", "2026-00", "2026-2", "2026-02-30", "2026-99-99", "Dec 2025", "", null, undefined, 202512])
  assert.equal(validRowDate(s), false, String(s));

// Internal bound only: month rows age from the 1st; day rows unchanged.
assert.equal(parseRowDate("2025-12").toISOString(), "2025-12-01T00:00:00.000Z");
assert.equal(parseRowDate("2026-09").toISOString(), "2026-09-01T00:00:00.000Z");
assert.equal(parseRowDate("2026-12-10").toISOString(), "2026-12-10T00:00:00.000Z");
assert.equal(Number.isNaN(parseRowDate("2026-13").getTime()), true);
assert.equal(Number.isNaN(parseDate("2025-12").getTime()), true); // strict parser unchanged

// Conservative cap: BI's 2025-12 row crosses 550d on 2027-06-05 judged at
// month start, a month before it would judged at month end (2027-07-05).
const age = (today, row) => (parseDate(today) - parseRowDate(row)) / 864e5;
assert.equal(age("2027-06-04", "2025-12"), HARD_CAP_DAYS);
assert.ok(age("2027-06-05", "2025-12") > HARD_CAP_DAYS);
// A future month still fails the future check (age < -2).
assert.ok(age("2026-12-18", "2027-01") < -2);
// lastVerified inside/after the reference month is not "predating" it.
assert.ok(parseDate("2026-12-10") >= parseRowDate("2025-12"));

// Extracted candidates still need a real day: validateBundle stays strict.
const cand = { cur: "USD", date: "2026-09", petrol95: 1.5, diesel: null, lpg: null,
  url: "https://example.gov/fuel", src: "Ministry of Energy",
  quote: "Petrol is priced at 1.5 per litre from this month." };
const errs = validateBundle("XX", cand, { rates: {} }, parseDate("2026-12-18"));
assert.ok(errs.some((e) => e.includes("outside the 18-month window")), errs.join("; "));
assert.deepEqual(validateBundle("XX", { ...cand, date: "2026-09-01" }, { rates: {} }, parseDate("2026-12-18")), []);

console.log("change-watch month-precision tests OK");
