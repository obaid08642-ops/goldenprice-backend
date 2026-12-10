// Validates src/data/costs-manual.json: every figure needs an official-looking https source, a recent date and a plausible value.
// Usage (from web/): node scripts/check-costs.mjs     (needs network for exchange rates; set FX_JSON=path to use a saved copy)
//
// Four narrow, evidence-bound allowances (owner sourcing rules, 2026-12-09) — none weakens the
// evidence bundle (official https source + named body + verbatim quote + in-window date), which is
// always enforced in full:
//  1) Denomination evidence: a fuel row may declare "subunit": 1000 when its official source prints
//     prices only in the currency subunit (KWD/JOD/BHD fils, OMR baisa, TND millimes; 1000 per unit). The quote may
//     then evidence a value with the printed subunit figure (exact x1000, standalone number next to
//     the subunit name) instead of the decimal form. Any other subunit value is rejected.
//  2) Sub-floor administered prices: a fuel value whose USD conversion falls at/below the 0.05
//     plausibility floor is accepted only when the row declares "floor_exception": "administered"
//     (e.g. Libya's state price of LYD 0.15/L, frozen for decades, is ~USD 0.023). The exception
//     waives ONLY the lower bound; the upper bound and every other check still apply, and any other
//     floor_exception value is rejected.
//  3) Gallon denomination evidence: a fuel row may declare "quoted_unit": "us_gallon" when its
//     official source prints prices only per US gallon (3.785411784 litres exactly; the legal fuel
//     gallon in CO/DO/EC/HN/HT — imperial gallons are NOT accepted). The verbatim quote must name
//     the gallon unit (galón/galones/gallon/gallons) and contain the printed per-gallon figure;
//     the stored per-litre value must be that figure divided by 3.785411784, rounded to the stored
//     value's own decimal precision (tolerance: half a unit in its last decimal place). Any other
//     quoted_unit value, or quoted_unit on a non-fuel row, is rejected.
//  4) Space-thousands quote matching: a figure printed with a space (regular, no-break, or narrow
//     no-break) as thousands separator (French format, e.g. MG "5 300") evidences the stored value
//     when the digits otherwise match exactly, as a standalone number. No other format is loosened.
import fs from "node:fs";
const BLOCK = /globalpetrolprices|numbeo|zahabprice|goodreturns|statista|tradingeconomics|wikipedia|quora|reddit/i;
const data = JSON.parse(fs.readFileSync("src/data/costs-manual.json", "utf8"));
for (const f of fs.readdirSync("src/data/costs-extra")) if (/^[A-Z]{2}\.json$/.test(f)) data[f.slice(0, 2)] = JSON.parse(fs.readFileSync(`src/data/costs-extra/${f}`, "utf8"));
const fx = process.env.FX_JSON ? JSON.parse(fs.readFileSync(process.env.FX_JSON, "utf8")) : await (await fetch("https://open.er-api.com/v6/latest/USD")).json();
const usd = (v, cur) => v / (cur === "USD" ? 1 : fx.rates[cur]);
const errs = []; const now = Date.now();
// every figure must carry the verbatim sentence it was read from, and that sentence must contain the number
const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
// space-thousands forms (allowance 4 above): exact digits, space/NBSP/narrow-NBSP grouping only
const spaceForms = (v) => { const [i, d] = String(v).split("."); if (i.length < 4) return []; const g = i.replace(/\B(?=(\d{3})+(?!\d))/g, " "); return [" ", "\u00a0", "\u202f"].flatMap((sp) => { const b = g.replaceAll(" ", sp); return d ? [`${b}.${d}`, `${b},${d}`] : [b]; }); };
const numIn = (q, v) => { const f = [String(v), Number(v).toFixed(1), Number(v).toFixed(2), Number(v).toFixed(3), Number(v).toLocaleString("en"), String(v).replace(".", ",")]; return f.some((x) => q.includes(x)) || spaceForms(v).some((x) => new RegExp(`(^|[^0-9])${escRe(x)}(?![0-9]|[.,][0-9])`).test(q)); };
// denomination evidence (allowance 1 above): the printed subunit figure must be a standalone number
// in the quote, accompanied by the subunit name for the row's currency
const SUBUNIT_WORD = { KWD: ["fils"], JOD: ["fils"], OMR: ["baisa", "bzs"], BHD: ["fils"], TND: ["millimes"] };
const denomIn = (q, v, x) => { if (x.subunit !== 1000) return false; const words = SUBUNIT_WORD[x.cur]; if (!words) return false; const n = v * 1000; if (Math.abs(n - Math.round(n)) > 1e-9) return false; const num = new RegExp(`(^|[^0-9])${Math.round(n)}([^0-9]|$)`); return num.test(q) && words.some((w) => new RegExp(`\\b${w}\\b`, "i").test(q)); };
const days = (d) => (now - new Date(d).getTime()) / 864e5;
// gallon denomination evidence (allowance 3 above): extract the printed figures from the quote
// (decimal comma/dot and thousands-grouped forms) and require an exact conversion match
const US_GALLON_LITRES = 3.785411784;
const printedNumbers = (q) => { const toks = q.match(/(?<![0-9])[0-9]{1,3}(?:[ \u00a0\u202f][0-9]{3})+(?:[.,][0-9]+)?(?![0-9])|(?<![0-9])[0-9]+(?:[.,][0-9]+)?(?![0-9])/g) || []; const out = []; for (const t of toks) { const s = t.replace(/[ \u00a0\u202f]/g, ""); out.push(Number(s.replace(",", "."))); if (/^[0-9]{1,3}([.,][0-9]{3})+$/.test(s)) out.push(Number(s.replace(/[.,]/g, ""))); } return out; };
const gallonIn = (q, v, x) => { if (x.quoted_unit !== "us_gallon") return false; if (!/(?<![A-Za-zÀ-ÿ])(gal[oó]n(es)?|gallons?)(?![A-Za-zÀ-ÿ])/i.test(q)) return false; const dec = String(v).includes(".") ? String(v).split(".")[1].length : 0; const tol = 0.5 * 10 ** -dec + 1e-9; return printedNumbers(q).some((n) => Math.abs(n / US_GALLON_LITRES - v) <= tol); };
for (const [cc, e] of Object.entries(data)) {
  if (!/^[A-Z]{2}$/.test(cc)) { errs.push(`${cc}: bad country code`); continue; }
  for (const k of ["fuel", "electricity"]) {
    const x = e[k]; if (!x) continue;
    const when = x.date || x.period;
    if (!/^https:\/\//.test(x.url || "") || BLOCK.test(x.url)) errs.push(`${cc}.${k}: url must be an official https page (not an aggregator): ${x.url}`);
    if (typeof x.quote !== "string" || x.quote.length < 20) errs.push(`${cc}.${k}: quote (verbatim sentence from the page, 20+ chars) is required`);
    else { const vals = k === "fuel" ? ["petrol95", "diesel", "lpg"].filter((f) => x[f] != null).map((f) => x[f]) : [x.kwh]; for (const v of vals) if (!numIn(x.quote, v) && !(k === "fuel" && (denomIn(x.quote, v, x) || gallonIn(x.quote, v, x)))) errs.push(`${cc}.${k}: the quote does not contain the number ${v}`); }
    if (/\b(report|reports|reported|news|wire|according to)\b/i.test(x.src || "")) errs.push(`${cc}.${k}: src must name the official body that publishes the figure, not a report about it`);
    if (!x.src || BLOCK.test(x.src)) errs.push(`${cc}.${k}: src name missing or an aggregator`);
    if (x.subunit != null && x.subunit !== 1000) errs.push(`${cc}.${k}: subunit must be 1000 when declared`);
    if (x.floor_exception != null && x.floor_exception !== "administered") errs.push(`${cc}.${k}: floor_exception must be "administered" when declared`);
    if (x.quoted_unit != null && (k !== "fuel" || x.quoted_unit !== "us_gallon")) errs.push(`${cc}.${k}: quoted_unit must be "us_gallon" on a fuel row when declared`);
    if (!/^\d{4}-\d{2}(-\d{2})?/.test(when || "") || days(when.length === 7 ? when + "-28" : when) > 550 || days(when.length === 7 ? when + "-28" : when) < -2) errs.push(`${cc}.${k}: date must be within the last 18 months`);
    if (!fx.rates[x.cur] && x.cur !== "USD") errs.push(`${cc}.${k}: unknown currency ${x.cur}`);
    if (k === "fuel") for (const f of ["petrol95", "diesel", "lpg"]) if (x[f] != null) { const u = usd(x[f], x.cur); const subFloor = u > 0 && u <= 0.05 && x.floor_exception === "administered"; if (!((u > 0.05 || subFloor) && u < 4)) errs.push(`${cc}.fuel.${f}: ${x[f]} ${x.cur}/litre = ${u.toFixed(2)} USD is implausible (per litre, not per gallon)`); }
    if (k === "electricity") { const u = usd(x.kwh, x.cur); if (!(u > 0.005 && u < 1)) errs.push(`${cc}.electricity: ${x.kwh} ${x.cur}/kWh = ${u.toFixed(3)} USD is implausible`); }
  }
}
console.log(errs.length ? "FAIL\n" + errs.join("\n") : `OK (${Object.keys(data).length} countries)`); process.exit(errs.length ? 1 : 0);
