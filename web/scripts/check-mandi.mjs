// check-mandi.mjs — validates src/data/mandi/IN.json (Agmarknet national
// aggregate pilot). Mirrors check-costs.mjs / check-gold-premium.mjs
// discipline: official https source, named publisher, freshness cap,
// plausibility bands — plus the GODL-India attribution bundle, which is a
// licence condition, not decoration.
//
// Freshness: mandi prices are daily. The component stops rendering after
// 7 days; this checker fails the build after 10 days so a dead ingest
// cannot keep publishing a stale "today" figure (gold-premium uses 45
// days for board prices; daily wholesale prices get a tighter cap).
// An empty awaiting_api_key snapshot passes (owner gate not yet cleared,
// section renders nothing); a snapshot WITH rows must pass everything.
// Usage (from web/): node scripts/check-mandi.mjs [path-to-IN.json]
// MANDI_NOW=YYYY-MM-DD overrides "today" for fixture tests.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const readJson = (f, label) => {
  try { return JSON.parse(fs.readFileSync(f, "utf8")); }
  catch { console.log(`FAIL\nIN: ${label} is not readable JSON`); process.exit(1); }
};
const plain = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const REGISTRY = readJson(path.join(HERE, "..", "src", "data", "mandi", "registry.json"), "registry.json");
if (!plain(REGISTRY) || !Array.isArray(REGISTRY.commodities)) { console.log("FAIL\nIN: registry.json must be an object with a commodities array"); process.exit(1); }
const FILE = process.argv[2] || path.join(HERE, "..", "src", "data", "mandi", "IN.json");
const x = readJson(FILE, "snapshot");
if (!plain(x)) { console.log("FAIL\nIN: snapshot must be a JSON object"); process.exit(1); }
const errs = [];
const now = process.env.MANDI_NOW ? new Date(process.env.MANDI_NOW).getTime() : Date.now();
const days = (d) => (now - new Date(d).getTime()) / 864e5;
// A regex-shaped but calendar-invalid date ("2026-99-99", "2026-02-30")
// must fail: new Date() yields NaN (every age comparison false, so the
// freshness cap passed) or silently rolls over to a different day.
const validDay = (s) => { if (typeof s !== "string") return false; const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s); if (!m) return false; const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])); return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3]; };
if (process.env.MANDI_NOW && !validDay(process.env.MANDI_NOW)) errs.push(`MANDI_NOW ${process.env.MANDI_NOW} is not a valid YYYY-MM-DD date`);

if (!Array.isArray(x.rows)) errs.push("IN: rows must be an array");
else if (x.rows.length === 0) {
  if (x.status !== "awaiting_api_key") errs.push(`IN: empty rows only allowed with status "awaiting_api_key" (got ${x.status})`);
  if (x.date != null) errs.push("IN: empty snapshot must not carry a date (nothing to be fresh about)");
} else {
  if (x.status !== "ok") errs.push(`IN: rows present but status is ${x.status}, expected "ok"`);
  if (!validDay(x.date) || days(x.date) > 10 || days(x.date) < -1)
    errs.push(`IN: snapshot date ${x.date} must be within the last 10 days (daily mandi prices go stale; component hides after 7)`);
  // GODL-India attribution bundle: provider + dataset + URL + licence.
  const a = plain(x.attribution) ? x.attribution : {};
  if (a.provider !== REGISTRY.provider) errs.push("IN: attribution.provider must name the GODL data provider exactly as in registry.json");
  if (a.dataset !== REGISTRY.dataset) errs.push("IN: attribution.dataset must name the dataset exactly as in registry.json");
  if (a.datasetUrl !== REGISTRY.datasetUrl || !/^https:\/\/(www\.)?data\.gov\.in\//.test(a.datasetUrl || ""))
    errs.push("IN: attribution.datasetUrl must be the official data.gov.in dataset URL");
  if (a.licence !== REGISTRY.licence || a.licenceUrl !== REGISTRY.licenceUrl)
    errs.push("IN: attribution must carry the GODL-India licence name and URL (licence condition)");
  if (typeof x.method !== "string" || x.method.trim().length < 40) errs.push("IN: method sentence (aggregation window, statistic, dropped-row rule) is required");
  if (x.unit !== REGISTRY.unit) errs.push(`IN: unit must be "${REGISTRY.unit}"`);

  const byId = new Map(REGISTRY.commodities.map((c) => [c.id, c]));
  if (x.rows.length < 8) errs.push(`IN: only ${x.rows.length} commodities — a national table needs >= 8 of the 12 pilot commodities`);
  const seen = new Set();
  for (const r of x.rows) {
    if (!plain(r)) { errs.push("IN: every row must be an object"); continue; }
    const c = byId.get(r.id);
    if (!c) { errs.push(`IN.${r.id}: unknown commodity id (not in registry.json)`); continue; }
    if (seen.has(r.id)) errs.push(`IN.${r.id}: duplicate row`);
    seen.add(r.id);
    const [lo, hi] = c.bandInrPerQuintal;
    for (const f of ["medianInrPerQuintal", "p25InrPerQuintal", "p75InrPerQuintal", "p10InrPerQuintal", "p90InrPerQuintal"]) {
      if (!(typeof r[f] === "number" && r[f] >= lo && r[f] <= hi))
        errs.push(`IN.${r.id}.${f}: ${r[f]} INR/quintal outside plausibility band ${lo}-${hi}`);
    }
    if (!(r.p10InrPerQuintal <= r.p25InrPerQuintal && r.p25InrPerQuintal <= r.medianInrPerQuintal && r.medianInrPerQuintal <= r.p75InrPerQuintal && r.p75InrPerQuintal <= r.p90InrPerQuintal))
      errs.push(`IN.${r.id}: quantiles out of order (p10<=p25<=median<=p75<=p90 required)`);
    if (!(Number.isInteger(r.markets) && r.markets >= 25)) errs.push(`IN.${r.id}: markets ${r.markets} < 25 — not a national aggregate`);
    if (!(Number.isInteger(r.states) && r.states >= 5 && r.states <= 36)) errs.push(`IN.${r.id}: states ${r.states} < 5 — not a national aggregate`);
    if (!(Number.isInteger(r.reports) && r.reports >= r.markets)) errs.push(`IN.${r.id}: reports must be an integer >= markets`);
    if (!validDay(r.latestDate) || days(r.latestDate) > 10 || days(r.latestDate) < -1)
      errs.push(`IN.${r.id}: latestDate ${r.latestDate} must be within the last 10 days`);
    else if (validDay(x.date) && r.latestDate > x.date)
      errs.push(`IN.${r.id}: latestDate ${r.latestDate} is after the snapshot date ${x.date}`);
  }
}
console.log(errs.length ? "FAIL\n" + errs.join("\n") : `OK (mandi IN: ${x.rows?.length ?? 0} commodities, status ${x.status})`);
process.exit(errs.length ? 1 : 0);
