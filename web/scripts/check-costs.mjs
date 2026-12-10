// Validates src/data/costs-manual.json: every figure needs an official-looking https source, a recent date and a plausible value.
// Usage (from web/): node scripts/check-costs.mjs     (needs network for exchange rates; set FX_JSON=path to use a saved copy)
//
// Two narrow, evidence-bound allowances (owner sourcing rules, 2026-12-09) — neither weakens the
// evidence bundle (official https source + named body + verbatim quote + in-window date), which is
// always enforced in full:
//  1) Denomination evidence: a fuel row may declare "subunit": 1000 when its official source prints
//     prices only in the currency subunit (KWD/JOD fils, OMR baisa; 1000 per unit). The quote may
//     then evidence a value with the printed subunit figure (exact x1000, standalone number next to
//     the subunit name) instead of the decimal form. Any other subunit value is rejected.
//  2) Sub-floor administered prices: a fuel value whose USD conversion falls at/below the 0.05
//     plausibility floor is accepted only when the row declares "floor_exception": "administered"
//     (e.g. Libya's state price of LYD 0.15/L, frozen for decades, is ~USD 0.023). The exception
//     waives ONLY the lower bound; the upper bound and every other check still apply, and any other
//     floor_exception value is rejected.
import fs from "node:fs";
const BLOCK = /globalpetrolprices|numbeo|zahabprice|goodreturns|statista|tradingeconomics|wikipedia|quora|reddit/i;
const data = JSON.parse(fs.readFileSync("src/data/costs-manual.json", "utf8"));
for (const f of fs.readdirSync("src/data/costs-extra")) if (/^[A-Z]{2}\.json$/.test(f)) data[f.slice(0, 2)] = JSON.parse(fs.readFileSync(`src/data/costs-extra/${f}`, "utf8"));
const fx = process.env.FX_JSON ? JSON.parse(fs.readFileSync(process.env.FX_JSON, "utf8")) : await (await fetch("https://open.er-api.com/v6/latest/USD")).json();
const usd = (v, cur) => v / (cur === "USD" ? 1 : fx.rates[cur]);
const errs = []; const now = Date.now();
// every figure must carry the verbatim sentence it was read from, and that sentence must contain the number
// dot-thousands (Spanish official printing, e.g. Paraguay "G. 8.690") is accepted only for
// integer values >= 1000, where the dot cannot be a decimal separator for the stored figure
const numIn = (q, v) => { const f = [String(v), Number(v).toFixed(1), Number(v).toFixed(2), Number(v).toFixed(3), Number(v).toLocaleString("en"), String(v).replace(".", ",")]; if (Number.isInteger(v) && v >= 1000) f.push(v.toLocaleString("de-DE")); return f.some((x) => q.includes(x)); };
// denomination evidence (allowance 1 above): the printed subunit figure must be a standalone number
// in the quote, accompanied by the subunit name for the row's currency
const SUBUNIT_WORD = { KWD: ["fils"], JOD: ["fils"], OMR: ["baisa", "bzs"], BHD: ["fils"] };
const denomIn = (q, v, x) => { if (x.subunit !== 1000) return false; const words = SUBUNIT_WORD[x.cur]; if (!words) return false; const n = v * 1000; if (Math.abs(n - Math.round(n)) > 1e-9) return false; const num = new RegExp(`(^|[^0-9])${Math.round(n)}([^0-9]|$)`); return num.test(q) && words.some((w) => new RegExp(`\\b${w}\\b`, "i").test(q)); };
const days = (d) => (now - new Date(d).getTime()) / 864e5;
for (const [cc, e] of Object.entries(data)) {
  if (!/^[A-Z]{2}$/.test(cc)) { errs.push(`${cc}: bad country code`); continue; }
  for (const k of ["fuel", "electricity"]) {
    const x = e[k]; if (!x) continue;
    const when = x.date || x.period;
    if (!/^https:\/\//.test(x.url || "") || BLOCK.test(x.url)) errs.push(`${cc}.${k}: url must be an official https page (not an aggregator): ${x.url}`);
    if (typeof x.quote !== "string" || x.quote.length < 20) errs.push(`${cc}.${k}: quote (verbatim sentence from the page, 20+ chars) is required`);
    else { const vals = k === "fuel" ? ["petrol95", "diesel", "lpg"].filter((f) => x[f] != null).map((f) => x[f]) : [x.kwh]; for (const v of vals) if (!numIn(x.quote, v) && !(k === "fuel" && denomIn(x.quote, v, x))) errs.push(`${cc}.${k}: the quote does not contain the number ${v}`); }
    if (/\b(report|reports|reported|news|wire|according to)\b/i.test(x.src || "")) errs.push(`${cc}.${k}: src must name the official body that publishes the figure, not a report about it`);
    if (!x.src || BLOCK.test(x.src)) errs.push(`${cc}.${k}: src name missing or an aggregator`);
    if (x.subunit != null && x.subunit !== 1000) errs.push(`${cc}.${k}: subunit must be 1000 when declared`);
    if (x.floor_exception != null && x.floor_exception !== "administered") errs.push(`${cc}.${k}: floor_exception must be "administered" when declared`);
    if (!/^\d{4}-\d{2}(-\d{2})?/.test(when || "") || days(when.length === 7 ? when + "-28" : when) > 550 || days(when.length === 7 ? when + "-28" : when) < -2) errs.push(`${cc}.${k}: date must be within the last 18 months`);
    if (!fx.rates[x.cur] && x.cur !== "USD") errs.push(`${cc}.${k}: unknown currency ${x.cur}`);
    if (k === "fuel") for (const f of ["petrol95", "diesel", "lpg"]) if (x[f] != null) { const u = usd(x[f], x.cur); const subFloor = u > 0 && u <= 0.05 && x.floor_exception === "administered"; if (!((u > 0.05 || subFloor) && u < 4)) errs.push(`${cc}.fuel.${f}: ${x[f]} ${x.cur}/litre = ${u.toFixed(2)} USD is implausible (per litre, not per gallon)`); }
    if (k === "electricity") { const u = usd(x.kwh, x.cur); if (!(u > 0.005 && u < 1)) errs.push(`${cc}.electricity: ${x.kwh} ${x.cur}/kWh = ${u.toFixed(3)} USD is implausible`); }
  }
}
console.log(errs.length ? "FAIL\n" + errs.join("\n") : `OK (${Object.keys(data).length} countries)`); process.exit(errs.length ? 1 : 0);
