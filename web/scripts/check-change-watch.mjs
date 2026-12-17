// Build guard for the fuel change-watch registry (src/data/fuel-watch.json).
// Offline (no network, no FX) so it can run in the production build chain:
//   - every manual fuel row (costs-manual.json + costs-extra/*.json) has a
//     registry entry, and every non-automated registry entry has a row —
//     a new local price cannot ship unwatched, and the registry cannot
//     point at a deleted row;
//   - registry fields are consistent: lastVerified >= row date, stored
//     nextDue equals the cadence computation, auto entries carry compilable
//     extraction patterns;
//   - HARD CAP: a manual fuel row older than 550 days (the same freshness
//     window check-costs.mjs enforces in CI) fails the production build.
//     Before this guard, check-costs ran only in CI / `npm run check`, so a
//     row could age past the window and keep rendering as the verified local
//     price (with its as-of date shown) while deploys sailed on. Now the
//     forcing function actually forces: deploys block (previous deploy keeps
//     serving) until the row is re-verified or removed.
// Automated EU rows are not hard-failed here: fetch-costs.py/costs.yml owns
// them, and a new EU country must not block deploys; change-watch.mjs flags
// a stale pipeline instead.
// Usage (from web/): node scripts/check-change-watch.mjs
// CHANGE_WATCH_TODAY=YYYY-MM-DD overrides "today" (tests).
import { HARD_CAP_DAYS, loadAll, nextDue, parseDate, parseRowDate, iso, validDay, validRowDate } from "./change-watch.mjs";

const today = parseDate(process.env.CHANGE_WATCH_TODAY || iso(new Date()));
if (Number.isNaN(today.getTime())) { console.log("FAIL\nCHANGE_WATCH_TODAY is not a calendar-valid YYYY-MM-DD date"); process.exit(1); }
const { registry, data, auto } = loadAll(".");
const errs = [];
const CADENCES = ["weekly", "monthly", "quarterly", "annual", "frozen", "automated"];
const MODES = ["auto", "due-list", "automated"];

for (const [cc, e] of Object.entries(data)) {
  if (!e.fuel) continue;
  if (!registry.countries[cc]) errs.push(`${cc}: fuel row has no fuel-watch.json entry (unwatched local price)`);
}
for (const [cc, e] of Object.entries(registry.countries)) {
  if (!CADENCES.includes(e.cadence)) errs.push(`${cc}: bad cadence ${e.cadence}`);
  if (!MODES.includes(e.mode)) errs.push(`${cc}: bad mode ${e.mode}`);
  if ((e.cadence === "automated") !== (e.mode === "automated")) errs.push(`${cc}: cadence/mode automated mismatch`);
  const row = e.mode === "automated" ? auto.fuel[cc] : data[cc]?.fuel;
  if (!row) { if (e.mode !== "automated") errs.push(`${cc}: registry entry has no fuel row`); continue; }
  if (e.rowDate !== row.date) errs.push(`${cc}: registry rowDate ${e.rowDate} != row date ${row.date} (registry drift)`);
  // Calendar validity first: NaN ages make every cap/future comparison
  // false, so a garbage row date used to sail past the 550-day hard cap.
  // Row dates may be month-precision YYYY-MM when the board publishes no
  // day (BI/DM/SC); registry bookkeeping dates stay strict YYYY-MM-DD.
  if (!validRowDate(row.date)) errs.push(`${cc}: row date ${row.date} is not a calendar-valid YYYY-MM-DD or YYYY-MM (month-precision) date`);
  for (const [k, v] of [["lastVerified", e.lastVerified], ["nextDue", e.nextDue], ...(e.dueAnchor ? [["dueAnchor", e.dueAnchor]] : [])])
    if (!validDay(v)) errs.push(`${cc}: ${k} ${v} is not a calendar-valid YYYY-MM-DD date`);
  if (parseDate(e.lastVerified) < parseRowDate(row.date)) errs.push(`${cc}: lastVerified ${e.lastVerified} predates row date ${row.date}`);
  if (e.nextDue !== nextDue(e)) errs.push(`${cc}: stored nextDue ${e.nextDue} != computed ${nextDue(e)}`);
  if (e.mode === "auto") {
    if (!e.extract?.url) errs.push(`${cc}: auto mode without extract.url`);
    for (const k of ["petrol95", "diesel", "quoteSpan", "effective", "month"])
      if (e.extract?.[k]) try { new RegExp(e.extract[k], "i"); } catch { errs.push(`${cc}: extract.${k} does not compile`); }
    if (!e.extract?.quoteSpan) errs.push(`${cc}: auto mode without extract.quoteSpan (no evidence quote possible)`);
  }
  if (e.mode !== "automated") {
    const age = (today - parseRowDate(row.date)) / 864e5; // month rows judged at month start (conservative cap)
    if (age > HARD_CAP_DAYS) errs.push(`${cc}: fuel row date ${row.date} is ${Math.floor(age)}d old, past the ${HARD_CAP_DAYS}d cap — re-verify or remove the row`);
    if (age < -2) errs.push(`${cc}: fuel row date ${row.date} is in the future`);
  }
}
if (!Object.keys(registry.countries).length) errs.push("fuel-watch registry is empty (vacuous pass refused)"); // 0320
console.log(errs.length ? "FAIL\n" + errs.join("\n")
  : `OK (${Object.keys(registry.countries).length} watched fuel countries)`);
process.exit(errs.length ? 1 : 0);
