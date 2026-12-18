// Change-watch for verified local fuel prices (src/data/fuel-watch.json).
//
// Owner rule: a local price stays fixed when the global price moves; it changes
// only when a verified local update replaces it; if no update source exists, it
// stays as-is. This checker therefore NEVER invents or estimates a price:
//   - mode "automated" (EU Weekly Oil Bulletin): already refreshed by
//     fetch-costs.py / costs.yml; here we only flag a stale pipeline.
//   - mode "auto": the source page is stable and machine-readable, so a due row
//     is re-verified by scraping it (owner's relaxed sourcing rules allow
//     scraping). Extracted figures become a candidate evidence bundle and must
//     pass the same rules check-costs.mjs enforces (official https source,
//     named body, verbatim quote >=20 chars containing every figure, in-window
//     date, plausible USD/L). A candidate is only WRITTEN with --apply, only
//     when the bundle validates AND the effective date was extracted from the
//     source itself. Any extraction failure falls back to the due-list.
//   - mode "due-list": announcement-style sources (committee decisions carried
//     by press, dated PDFs). The checker emits a precise due-list — country,
//     source, URL, window, what to check — instead of guessing.
//
// Usage (from web/):
//   node scripts/change-watch.mjs [--today=YYYY-MM-DD] [--offline]
//                                 [--apply] [--out=report.md]
//                                 [--fixture-dir=dir]   (tests: CC.html overrides fetch)
// Exit: 0 nothing due · 2 due-list items · 3 validated candidate(s) found ·
//       1 hard error (row past the 550-day cap, unreadable registry/data).
// FX for plausibility: live open.er-api.com, or FX_JSON=path like check-costs.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const HARD_CAP_DAYS = 550; // same freshness window check-costs enforces
const BLOCK = /globalpetrolprices|numbeo|zahabprice|goodreturns|statista|tradingeconomics|wikipedia|quora|reddit/i;
const SUBUNIT_WORD = { KWD: ["fils"], JOD: ["fils"], OMR: ["baisa", "bzs"], BHD: ["fils"] };

// Calendar-valid YYYY-MM-DD only: a garbage/rollover date must become an
// Invalid Date (NaN age) that callers explicitly reject, never silently
// roll to a different day or slip past the 550-day cap via NaN comparisons.
export const validDay = (s) => {
  if (typeof s !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
};
export const parseDate = (s) => validDay(s) ? new Date(`${s}T00:00:00Z`) : new Date(NaN);
// Some boards publish month-precision row dates only ("2025-12" = the
// December 2025 reference month; no day exists in the source, so none may
// be invented in the stored/displayed value — check-costs.mjs and
// local-history.js already treat YYYY-MM this way). A fuel ROW date may
// therefore be YYYY-MM; registry bookkeeping dates (lastVerified, nextDue,
// dueAnchor) and extracted candidate dates stay strict YYYY-MM-DD.
// For age/cap arithmetic a month row is judged at its earliest possible
// instant (the 1st, internal bound only): the 550-day cap then bites at
// most a month early, never late, and a future month still fails.
export const validMonth = (s) => typeof s === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(s);
export const validRowDate = (s) => validDay(s) || validMonth(s);
export const parseRowDate = (s) => validMonth(s) ? new Date(`${s}-01T00:00:00Z`) : parseDate(s);
export const iso = (d) => d.toISOString().slice(0, 10);
const addMonths = (d, n) => { const x = new Date(d); const day = x.getUTCDate(); x.setUTCDate(1); x.setUTCMonth(x.getUTCMonth() + n); const dim = new Date(Date.UTC(x.getUTCFullYear(), x.getUTCMonth() + 1, 0)).getUTCDate(); x.setUTCDate(Math.min(day, dim)); return x; };
const step = (cadence, d) => cadence === "weekly" ? new Date(d.getTime() + 7 * 864e5)
  : cadence === "monthly" ? addMonths(d, 1)
  : cadence === "quarterly" ? addMonths(d, 3)
  : addMonths(d, 12); // annual | frozen
export function nextDue(entry) {
  if (!validDay(entry.lastVerified) || (entry.dueAnchor && !validDay(entry.dueAnchor))) return "invalid-date";
  const last = parseDate(entry.lastVerified);
  if (entry.cadence === "automated") { // costs.yml runs monthly on day 3
    const settle = new Date(last.getTime() + 14 * 864e5);
    let cand = new Date(Date.UTC(settle.getUTCFullYear(), settle.getUTCMonth(), 3));
    if (cand <= settle) cand = addMonths(cand, 1);
    return iso(cand);
  }
  let d = parseDate(entry.dueAnchor || entry.lastVerified);
  do { d = step(entry.cadence, d); } while (d <= last);
  return iso(d);
}

export function loadAll(root = ".") {
  const read = (p) => JSON.parse(fs.readFileSync(path.join(root, p), "utf8"));
  const registry = read("src/data/fuel-watch.json");
  const manual = read("src/data/costs-manual.json");
  const data = { ...manual }; const extra = new Set();
  for (const f of fs.readdirSync(path.join(root, "src/data/costs-extra")))
    if (/^[A-Z]{2}\.json$/.test(f)) { data[f.slice(0, 2)] = read(`src/data/costs-extra/${f}`); extra.add(f.slice(0, 2)); }
  const auto = read("src/data/costs.json");
  return { registry, manual, data, extra, auto };
}

const printedNumbers = (q) => { const toks = q.match(/(?<![0-9])[0-9]{1,3}(?:[ \u00a0\u202f.,][0-9]{3})+(?:[.,][0-9]{1,2})?(?![0-9])|(?<![0-9])[0-9]+(?:[.,][0-9]+)?(?![0-9])/g) || []; const out = []; for (const t of toks) { const s = t.replace(/[ \u00a0\u202f]/g, ""); out.push(Number(s.replace(",", "."))); if (/^[0-9]{1,3}([.,][0-9]{3})+$/.test(s)) out.push(Number(s.replace(/[.,]/g, ""))); } return out; };
const GALLON_LITRES = { us_gallon: 3.785411784, imperial_gallon: 4.54609 };
const gallonIn = (q, v, x) => { const litres = GALLON_LITRES[x.quoted_unit]; if (!litres) return false; const word = x.quoted_unit === "imperial_gallon" ? /(?<![A-Za-zÀ-ÿ])(gallons?|IG)(?![A-Za-zÀ-ÿ])/ : /(?<![A-Za-zÀ-ÿ])(gal[oó]n(es)?|gallons?)(?![A-Za-zÀ-ÿ])/i; if (!word.test(q)) return false; const dec = String(v).includes(".") ? String(v).split(".")[1].length : 0; const tol = 0.5 * 10 ** -dec + 1e-9; return printedNumbers(q).some((n) => Math.abs(n / litres - v) <= tol); };
const canIn = (q, v, x) => { if (x.quoted_unit !== "can_20l") return false; if (!/(20[-\s]?(liter|litre)[-\s]can|20\s*لتر)/i.test(q)) return false; return printedNumbers(q).some((n) => Math.abs(n / 20 - v) < 1e-9); };
const normDigits = (q) => q.replace(/[\u17e0-\u17e9\u0660-\u0669\u06f0-\u06f9]/g, (c) => String(c.codePointAt(0) % 16 % 10));
const numIn = (q0, v) => { const q = normDigits(q0); return [String(v), Number(v).toFixed(1), Number(v).toFixed(2), Number(v).toFixed(3),
  Number(v).toLocaleString("en"), String(v).replace(".", ",")].some((x) => q.includes(x)); };
const denomIn = (q, v, x) => {
  if (x.subunit !== 1000 || !SUBUNIT_WORD[x.cur]) return false;
  const n = v * 1000; if (Math.abs(n - Math.round(n)) > 1e-9) return false;
  return new RegExp(`(^|[^0-9])${Math.round(n)}([^0-9]|$)`).test(q)
    && SUBUNIT_WORD[x.cur].some((w) => new RegExp(`\\b${w}\\b`, "i").test(q));
};

// The check-costs evidence bundle, applied to a candidate fuel row. Returns error list.
export function validateBundle(cc, x, fx, today) {
  const errs = [];
  if (!/^https:\/\//.test(x.url || "") || BLOCK.test(x.url)) errs.push(`${cc}: url must be an official https page: ${x.url}`);
  if (typeof x.quote !== "string" || x.quote.length < 20) errs.push(`${cc}: quote (verbatim, 20+ chars) is required`);
  else for (const f of ["petrol95", "diesel", "lpg", "kerosene"]) { if (x[f] == null) continue; const q = f === "kerosene" && x.quote_kerosene != null ? x.quote_kerosene : x.quote; if (typeof q !== "string" || q.length < 20 || (!numIn(q, x[f]) && !denomIn(q, x[f], x) && !gallonIn(q, x[f], x) && !canIn(q, x[f], x))) errs.push(`${cc}: the quote does not contain the number ${x[f]}`); }
  if (x.quote_kerosene != null && x.kerosene == null) errs.push(`${cc}: quote_kerosene declared without a kerosene value`);
  if (x.quote_kerosene_url != null && (!/^https:\/\//.test(x.quote_kerosene_url) || BLOCK.test(x.quote_kerosene_url))) errs.push(`${cc}: quote_kerosene_url must be an official https page: ${x.quote_kerosene_url}`);
  if (x.quoted_unit != null && !GALLON_LITRES[x.quoted_unit] && x.quoted_unit !== "can_20l") errs.push(`${cc}: bad quoted_unit ${x.quoted_unit}`);
  if (!x.src || BLOCK.test(x.src) || /\b(report|reports|reported|news|wire|according to)\b/i.test(x.src))
    errs.push(`${cc}: src must name the official body, not a report about it`);
  const age = (today - parseDate(x.date)) / 864e5;
  if (!validDay(x.date) || age > HARD_CAP_DAYS || age < -2)
    errs.push(`${cc}: date ${x.date} outside the 18-month window`);
  if (x.subunit != null && x.subunit !== 1000) errs.push(`${cc}: subunit must be 1000 when declared`);
  if (x.floor_exception != null && x.floor_exception !== "administered") errs.push(`${cc}: bad floor_exception`);
  if (!fx) errs.push(`${cc}: FX unavailable, plausibility unverified`);
  else for (const f of ["petrol95", "diesel", "lpg", "kerosene"]) if (x[f] != null) {
    const rate = x.cur === "USD" ? 1 : fx.rates[x.cur];
    if (!rate) { errs.push(`${cc}: unknown currency ${x.cur}`); break; }
    const u = x[f] / rate;
    const subFloor = u > 0 && u <= 0.05 && x.floor_exception === "administered";
    if (!((u > 0.05 || subFloor) && u < 4)) errs.push(`${cc}.${f}: ${x[f]} ${x.cur}/litre = ${u.toFixed(2)} USD is implausible`);
  }
  return errs;
}

const MONTHS = { january: 0, february: 1, march: 2, april: 3, may: 4, june: 5, july: 6, august: 7, september: 8, october: 9, november: 10, december: 11 };
export function htmlToText(html) {
  return html.replace(/<script[\s\S]*?<\/script>/gi, " ").replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/\s+/g, " ").trim();
}

// Extract a candidate row from a scraped source page. Returns {row, effectiveDate|null}
// or {error}. Fail-safe: any missing pattern is an error, never a guess.
export function extractCandidate(cc, entry, current, text, today) {
  const ex = entry.extract; const grab = (pat) => { const m = text.match(new RegExp(pat, "i")); return m ? m[1] : null; };
  const rawP = ex.petrol95 ? grab(ex.petrol95) : null;
  const rawD = ex.diesel ? grab(ex.diesel) : null;
  if ((ex.petrol95 && rawP == null) || (ex.diesel && rawD == null))
    return { error: `extraction failed (petrol95=${rawP}, diesel=${rawD}); source layout may have changed` };
  const div = current.subunit === 1000 ? 1000 : 1;
  const quoteM = ex.quoteSpan ? text.match(new RegExp(ex.quoteSpan, "i")) : null;
  if (!quoteM) return { error: "extraction failed (quote span not found)" };
  let effective = null;
  if (ex.effective) {
    const s = grab(ex.effective); const m = s && s.match(/(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})/);
    if (m && MONTHS[m[2].toLowerCase()] != null) {
      const cand = iso(new Date(Date.UTC(Number(m[3]), MONTHS[m[2].toLowerCase()], Number(m[1]))));
      // "31 February" must not roll over to 3 March and get written as the
      // board's effective date; an impossible date is no effective date.
      if (validDay(cand) && Number(cand.slice(8, 10)) === Number(m[1])) effective = cand;
    }
  } else if (ex.month) {
    const s = grab(ex.month); const mi = s ? MONTHS[s.toLowerCase()] : null;
    if (mi != null) { let y = today.getUTCFullYear(); if (mi > today.getUTCMonth() + 1) y -= 1; effective = iso(new Date(Date.UTC(y, mi, 1))); }
  }
  const row = { ...current };
  if (rawP != null) row.petrol95 = Number(rawP) / div;
  if (rawD != null) row.diesel = Number(rawD) / div;
  row.quote = quoteM[0].replace(/\s+/g, " ").trim();
  row.url = ex.url;
  row.date = effective || iso(today);
  row.src = `${entry.source} — effective ${row.date}`;
  return { row, effectiveDate: effective };
}

async function main() {
  const args = Object.fromEntries(process.argv.slice(2).map((a) => {
    const m = a.match(/^--([^=]+)(?:=(.*))?$/); return m ? [m[1], m[2] ?? true] : [a, true];
  }));
  const today = parseDate(args.today || process.env.CHANGE_WATCH_TODAY || iso(new Date()));
  if (Number.isNaN(today.getTime())) { console.error("hard error: --today/CHANGE_WATCH_TODAY is not a calendar-valid YYYY-MM-DD date"); process.exit(1); }
  const { registry, data, extra, auto } = loadAll(".");
  let fx = null;
  // 0310: bounded FX fetch — a hung endpoint stalled the run until the platform timeout
  try { fx = process.env.FX_JSON ? JSON.parse(fs.readFileSync(process.env.FX_JSON, "utf8"))
    : await (await fetch("https://open.er-api.com/v6/latest/USD", { signal: AbortSignal.timeout(20000) })).json(); } catch { fx = null; }

  const dueList = [], verified = [], candidates = [], hard = [], pipeline = [];
  let notDue = 0;
  for (const [cc, e] of Object.entries(registry.countries).sort()) {
    const row = e.mode === "automated" ? auto.fuel[cc] : data[cc]?.fuel;
    if (!row) { hard.push(`${cc}: registry entry has no fuel row`); continue; }
    if (!validRowDate(row.date)) hard.push(`${cc}: fuel row date ${row.date} is not a calendar-valid YYYY-MM-DD or YYYY-MM (month-precision) date`);
    const rowAge = (today - parseRowDate(row.date)) / 864e5;
    if (e.mode !== "automated" && rowAge > HARD_CAP_DAYS)
      hard.push(`${cc}: row date ${row.date} is ${Math.floor(rowAge)}d old — past the ${HARD_CAP_DAYS}d cap; check-costs will fail and the build guard blocks deploys until re-verified`);
    if (e.mode === "automated") {
      if (rowAge > 45) pipeline.push(`${cc}: EU bulletin row ${row.date} is ${Math.floor(rowAge)}d old — costs.yml pipeline may be broken`);
      continue;
    }
    if (parseDate(e.nextDue) > today) { notDue++; continue; }
    if (e.mode === "auto" && !args.offline) {
      let text = null, fetchErr = null;
      try {
        if (args["fixture-dir"]) text = htmlToText(fs.readFileSync(path.join(args["fixture-dir"], `${cc}.html`), "utf8"));
        else {
          const r = await fetch(e.extract.url, { headers: { "User-Agent": "Mozilla/5.0 (RadarPrice change-watch)" }, signal: AbortSignal.timeout(30000) }); // 0310: one hung source page stalled the whole watch run
          if (!r.ok) throw new Error(`HTTP ${r.status}`);
          text = htmlToText(await r.text());
        }
      } catch (err) { fetchErr = String(err.message || err); }
      if (fetchErr) { dueList.push({ cc, e, why: `auto fetch failed: ${fetchErr}` }); continue; }
      const { row: cand, effectiveDate, error } = extractCandidate(cc, e, row, text, today);
      if (error) { dueList.push({ cc, e, why: error }); continue; }
      const errs = validateBundle(cc, cand, fx, today);
      const changed = cand.petrol95 !== row.petrol95 || cand.diesel !== row.diesel;
      if (errs.length) { dueList.push({ cc, e, why: `extracted candidate failed evidence validation: ${errs.join("; ")}` }); continue; }
      if (!changed && effectiveDate && effectiveDate <= e.lastVerified) {
        verified.push(`${cc}: scraped ${e.extract.url} — figures unchanged (${cand.petrol95}/${cand.diesel} ${cand.cur}), board effective ${effectiveDate}`);
        continue;
      }
      candidates.push({ cc, e, cand, changed, effectiveDate });
      continue;
    }
    dueList.push({ cc, e, why: e.mode === "auto" ? "offline run; auto-verification skipped" : "announcement-style source; human/agent re-verification required" });
  }

  // --apply: write validated candidates that carry a source-extracted effective
  // date, only into costs-extra files, and refresh the registry entry.
  const applied = [];
  if (args.apply) for (const c of candidates) {
    if (!c.effectiveDate) { c.applyNote = "not applied: no effective date extracted from source"; continue; }
    if (!extra.has(c.cc)) { c.applyNote = "not applied: row lives in costs-manual.json (apply via PR)"; continue; }
    const sorted = Object.fromEntries(Object.entries(c.cand).sort(([a], [b]) => a.localeCompare(b)));
    fs.writeFileSync(`src/data/costs-extra/${c.cc}.json`, JSON.stringify({ fuel: sorted }));
    const reg = JSON.parse(fs.readFileSync("src/data/fuel-watch.json", "utf8"));
    reg.countries[c.cc].rowDate = c.cand.date;
    reg.countries[c.cc].lastVerified = c.cand.date;
    reg.countries[c.cc].nextDue = nextDue(reg.countries[c.cc]);
    fs.writeFileSync("src/data/fuel-watch.json", JSON.stringify(reg, null, 1) + "\n");
    applied.push(c.cc);
  }

  const L = [`# Fuel change-watch — ${iso(today)}`, ""];
  if (hard.length) L.push("## HARD ERRORS", ...hard.map((s) => `- ${s}`), "");
  if (pipeline.length) L.push("## Automated pipeline warnings", ...pipeline.map((s) => `- ${s}`), "");
  if (candidates.length) {
    L.push("## Validated candidates (evidence bundle passed; price changes only via --apply or PR)");
    for (const c of candidates) L.push(`- ${c.cc}: ${c.changed ? "FIGURES CHANGED" : "figures unchanged, newer board"} — petrol95 ${c.cand.petrol95}, diesel ${c.cand.diesel} ${c.cand.cur}/L, effective ${c.cand.date}${c.effectiveDate ? "" : " (extraction date; effective date not on page)"}; quote: "${c.cand.quote}"; source: ${c.cand.url}${applied.includes(c.cc) ? " — APPLIED" : ""}${c.applyNote ? ` — ${c.applyNote}` : ""}`);
    L.push("");
  }
  if (verified.length) L.push("## Auto-verified unchanged", ...verified.map((s) => `- ${s}`), "");
  if (dueList.length) {
    L.push("## Due-list (re-verify by hand/agent; price stays as-is until a verified update replaces it)");
    for (const { cc, e, why } of dueList)
      L.push(`- ${cc} (${e.cadence}, due ${e.nextDue}, last verified ${e.lastVerified}): ${e.source} — ${e.url} — window: ${e.window}. ${e.note} [${why}]`);
    L.push("");
  }
  L.push(`Not yet due: ${notDue}. Automated EU rows checked: ${Object.values(registry.countries).filter((e) => e.mode === "automated").length}.`);
  const report = L.join("\n") + "\n";
  if (args.out) fs.writeFileSync(args.out, report); else process.stdout.write(report);
  process.exit(hard.length ? 1 : candidates.length ? 3 : (dueList.length || pipeline.length) ? 2 : 0);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
