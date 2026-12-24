// Fixture tests for local-history.js — run: node local-history.test.mjs
// No database needed: a fake tagged-template sql emulates the table's
// ON CONFLICT (dedupe_key) DO NOTHING semantics and the history SELECT.
import assert from "node:assert";
import { mkdtempSync, mkdirSync, writeFileSync, copyFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

// Build a fixture repo tree so collectObservations reads known rows:
// EU bulletin row (wins over extra), manual row, extra row with tiers +
// kerosene, month-precision date, gold board with buy + range, tola board.
const root = mkdtempSync(path.join(tmpdir(), "local-history-"));
const data = path.join(root, "web/src/data");
mkdirSync(path.join(data, "costs-extra"), { recursive: true });
mkdirSync(path.join(data, "gold-premium"), { recursive: true });
copyFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "local-history.js"),
  path.join(root, "local-history.js"));
// local-history.js imports the local-gap snapshot capture; the fixture
// tree needs it beside the copy or the import fails before any test runs.
copyFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "local-gap-snapshots.js"),
  path.join(root, "local-gap-snapshots.js"));
const w = (rel, obj) => writeFileSync(path.join(data, rel), JSON.stringify(obj));
w("costs.json", { fuel: { AT: { cur: "EUR", date: "2026-11-30", petrol95: 1.531, diesel: 1.901, src: "EU Weekly Oil Bulletin" } } });
w("costs-manual.json", { QA: { fuel: { cur: "QAR", date: "2026-12-01", petrol95: 2.1, diesel: 2.05, lpg: null, src: "QatarEnergy", url: "https://example.qa", quote: "diesel QR2.05, Super QR2.10" } } });
w("costs-extra/AT.json", { fuel: { cur: "EUR", date: "2026-01-01", petrol95: 9.99, src: "stale extra must lose to EU row" } });
w("costs-extra/EG.json", { fuel: { cur: "EGP", date: "2026-03-10", petrol95: 24, diesel: 20.5, lpg: null, src: "Ministry", url: "https://example.eg", quote: "24 EGP" } });
w("costs-extra/IR.json", { fuel: { cur: "IRR", date: "2026-09-08", petrol95: 15000, diesel: null, src: "Iran Daily", quote: "three rates", tiers: [
  { label: "quota_first", value: 15000, volume: 60, lead: true },
  { label: "quota_second", value: 30000, volume: 50 },
  { label: "unrestricted", value: 100000 } ] } });
w("costs-extra/VE.json", { fuel: { cur: "USD", date: "2026-12-09", petrol95: 0.5, src: "PDVSA via press", quote: "tres referencias", tiers: [
  { label: "subsidised", range: [0.01, 0.02] }, { label: "international", value: 0.5, lead: true } ] } });
w("costs-extra/JO.json", { fuel: { cur: "JOD", date: "2026-12-01", petrol95: 1.325, diesel: 0.9, kerosene: 0.55, src: "Petra", quote: "kerosene 0.55" } });
w("costs-extra/SC.json", { fuel: { cur: "SCR", date: "2026-07", petrol95: 24.68, diesel: 25.19, src: "SEYPEC" } });
w("gold-premium/EG.json", { cur: "EGP", date: "2026-12-09", src: "شعبة الذهب", url: "https://example.eg/gold", quote: "board",
  term: "المصنعية", termEn: "making charge", includesMaking: false,
  grams: { "24": 6100, "21": 5337.5 }, buyGrams: { "24": 6050 },
  range: { min: 100, max: 200, unit: "per_gram", src: "شعبة الذهب", url: "https://example.eg/gold", date: "2026-12-09", quote: "100 to 200" } });
w("gold-premium/PK.json", { cur: "PKR", date: "2026-12-09", src: "Sarafa", url: "https://example.pk", quote: "per tola",
  term: "making charges", termEn: "making charges", includesMaking: false, quotedUnit: "tola",
  grams: { "24": 400536 } });

const mod = await import(pathToFileURL(path.join(root, "local-history.js")).href);

// --- transform + census ---
const { observations, census } = mod.collectObservations();
assert.deepEqual(census, { fuelCountries: 7, goldCountries: 2, observations: 23 }, JSON.stringify(census));
const byKey = (cc, field) => observations.find((o) => o.country === cc && o.field === field);
assert.equal(byKey("AT", "petrol95").value, 1.531, "EU bulletin row wins over costs-extra");
assert.equal(byKey("EG", "petrol95").unit, "litre");
assert.equal(byKey("IR", "tier:quota_second").value, 30000);
assert.equal(byKey("VE", "tier:subsidised").valueHigh, 0.02, "range tier keeps both endpoints");
assert.equal(byKey("JO", "kerosene").value, 0.55);
assert.deepEqual([byKey("SC", "petrol95").effectiveDate, byKey("SC", "petrol95").datePrecision],
  ["2026-07-01", "month"], "month precision stored, not invented");
assert.equal(byKey("EG", "karat24_sell").value, 6100);
assert.equal(byKey("EG", "karat24_buy").value, 6050);
assert.equal(byKey("EG", "range").valueHigh, 200);
assert.equal(byKey("PK", "karat24_sell").unit, "tola", "tola values stored as printed");
assert.match(byKey("EG", "petrol95").quoteHash, /^[0-9a-f]{64}$/);
assert.equal(byKey("AT", "petrol95").quoteHash, null, "no quote -> no hash, never invented");
assert.equal(new Set(observations.map((o) => o.dedupeKey)).size, observations.length, "dedupe keys unique");

// --- fake sql with real dedupe semantics ---
const stored = new Map();
function fakeSql(strings, ...values) {
  const q = strings.join("?");
  if (q.includes("CREATE")) return Promise.resolve([]);
  if (q.includes("count(*)")) return Promise.resolve([{ n: stored.size }]);
  if (q.includes("INSERT INTO local_price_observations")) {
    const arrays = values.filter(Array.isArray);
    const [series, country, field, value, valueHigh, currency, unit, eff, prec, srcName, srcUrl, qh, dk] = arrays;
    const origin = values.find((v) => v === "backfill" || v === "capture");
    let inserted = 0;
    dk.forEach((key, i) => {
      if (stored.has(key)) return;
      stored.set(key, { series: series[i], country: country[i], field: field[i], value: value[i],
        valueHigh: valueHigh[i], currency: currency[i], unit: unit[i], effectiveDate: eff[i],
        datePrecision: prec[i], sourceName: srcName[i], sourceUrl: srcUrl[i], origin });
      inserted++;
    });
    return Promise.resolve(Array.from({ length: inserted }, () => ({ "?column?": 1 })));
  }
  if (q.includes("FROM local_price_observations")) {
    const [country, series, , field, , since, , limit] = values;
    const rows = [...stored.values()]
      .filter((r) => r.country === country)
      .filter((r) => !series || r.series === series)
      .filter((r) => !field || r.field === field)
      .filter((r) => !since || r.effectiveDate >= since)
      .sort((a, b) => b.effectiveDate.localeCompare(a.effectiveDate))
      .slice(0, limit);
    return Promise.resolve(rows);
  }
  throw new Error("unexpected query: " + q.slice(0, 80));
}

// --- backfill, then idempotent re-run, then a changed row appends ---
const first = await mod.ingestLocalHistory(fakeSql);
assert.equal(first.origin, "backfill");
assert.equal(first.inserted, 23);
const second = await mod.ingestLocalHistory(fakeSql);
assert.equal(second.origin, "capture");
assert.equal(second.inserted, 0, "re-running ingest never duplicates");
assert.equal(stored.size, 23);

w("costs-extra/EG.json", { fuel: { cur: "EGP", date: "2027-01-15", petrol95: 26, diesel: 22, lpg: null, src: "Ministry", url: "https://example.eg", quote: "26 EGP" } });
const third = await mod.ingestLocalHistory(fakeSql);
assert.equal(third.inserted, 2, "changed row appends new observations only");
assert.equal(stored.size, 25);

// --- history query correctness ---
const eg = await mod.localHistory(fakeSql, { country: "EG", limit: 100 });
assert.equal(eg[0].effectiveDate, "2027-01-15", "newest effective date first");
assert.ok(eg.some((r) => r.field === "petrol95" && r.value === 24), "old observation retained (append-only)");
const egFuel = await mod.localHistory(fakeSql, { country: "EG", series: "fuel", field: "petrol95", since: "2026-06-01", limit: 100 });
assert.deepEqual(egFuel.map((r) => r.value), [26], "series/field/since filters");
const ir = await mod.localHistory(fakeSql, { country: "IR", limit: 100 });
assert.equal(ir.length, 4, "lead field + 3 tiers");

// --- fail-safe: no DB and broken DB never throw ---
assert.deepEqual(await mod.ingestLocalHistory(null), { skipped: "no database" });
const broken = () => Promise.reject(new Error("boom"));
assert.match((await mod.ingestLocalHistory(broken)).error, /boom/);


// --- poison rows: impossible dates / coerced values never reach the DB ---
// parseEffectiveDate used to accept 2026-13-40 and 2026-02-31 verbatim:
// the DATE cast then failed the WHOLE 200-row chunk insert, so one bad
// data row silently blocked every observation, daily, forever. Values
// were Number()-coerced (true -> 1, "" -> 0, [] -> 0) and a tier range
// missing its high end stored valueHigh = NaN.
for (const bad of ["2026-13-40", "2026-02-31", "2026-02-29", "2026-00-10", "2026-13", "2026-00", "2026-12-09junk", "0000-01-01"])
  assert.equal(mod.parseEffectiveDate(bad), null, `impossible date rejected: ${bad}`);
assert.deepEqual(mod.parseEffectiveDate("2028-02-29"), { date: "2028-02-29", precision: "day" }, "leap day kept");
assert.deepEqual(mod.fuelObservations("EG", { cur: "EGP", date: "2026-13-40", petrol95: 24 }), [], "bad date drops the row, not the batch");
const coerced = mod.fuelObservations("EG", { cur: "EGP", date: "2026-12-01", petrol95: true, diesel: "", lpg: [], kerosene: -5,
  tiers: [{ label: "no-high", range: [10] }, { label: "inverted", range: [30, 20] }, { label: "ok", range: [10, 20] }] });
assert.deepEqual(coerced.map((o) => o.field), ["tier:ok"], "only the well-formed tier survives coercion checks");
assert.equal(coerced[0].valueHigh, 20);
const goldBad = mod.goldObservations("EG", { cur: "EGP", date: "2026-12-01",
  grams: { "24": true, x: 5, "21": 5337.5 }, range: { min: 200, max: 100 } });
assert.deepEqual(goldBad.map((o) => o.field), ["karat21_sell"], "boolean gram price, non-karat key and inverted range dropped");

// --- one failing chunk does not block the chunks after it ---
{
  let calls = 0;
  const flakySql = (strings) => {
    if (!strings.join("?").includes("INSERT INTO")) return Promise.resolve([]);
    calls += 1;
    if (calls === 1) return Promise.reject(new Error("chunk boom"));
    return Promise.resolve([{ "?column?": 1 }]);
  };
  const many = Array.from({ length: 201 }, (_, i) => ({ series: "fuel", country: "EG", field: "petrol95",
    value: i + 1, valueHigh: null, currency: "EGP", unit: "litre", effectiveDate: "2026-12-01",
    datePrecision: "day", sourceName: null, sourceUrl: null, quoteHash: null, dedupeKey: `k${i}` }));
  assert.equal(await mod.insertObservations(flakySql, many, "capture"), 1, "second chunk still inserted after first failed");
  assert.equal(calls, 2);
}

console.log("local-history tests OK (census, precedence, tiers, range, tola, month precision, idempotency, append-on-change, query filters, fail-safe, poison rows, chunk isolation)");
