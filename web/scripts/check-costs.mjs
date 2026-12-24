// Validates src/data/costs-manual.json: every figure needs an official-looking https source, a recent date and a plausible value.
// Usage (from web/): node scripts/check-costs.mjs     (needs network for exchange rates; set FX_JSON=path to use a saved copy)
//
// Six narrow, evidence-bound allowances (owner sourcing rules, 2026-12-09) — none weakens the
// evidence bundle (official https source + named body + verbatim quote + in-window date), which is
// always enforced in full:
//  1) Denomination evidence: a fuel row may declare "subunit": 1000 when its official source prints
//     prices only in the currency subunit (KWD/JOD/BHD fils, OMR baisa, TND millimes; 1000 per
//     unit), or "subunit": 100 when it prints only in cents per litre (BMD/SBD cents; 100 per unit,
//     the printed cents figure may itself carry up to two decimals, e.g. 233.1 or 1123.91, and a
//     single space before its decimal point as typeset in gazette tables, e.g. "1123 .91"). The
//     quote may then evidence a value with the printed subunit figure (exact multiple, standalone
//     number, subunit name or symbol present) instead of the decimal form. Any other subunit
//     value, or a subunit word that is not the row currency's own, is rejected.
//  2) Sub-floor administered prices: a fuel value whose USD conversion falls at/below the 0.05
//     plausibility floor is accepted only when the row declares "floor_exception": "administered"
//     (e.g. Libya's state price of LYD 0.15/L, frozen for decades, is ~USD 0.023). The exception
//     waives ONLY the lower bound; the upper bound and every other check still apply, and any other
//     floor_exception value is rejected.
//  3) Gallon denomination evidence: a fuel row may declare "quoted_unit": "us_gallon" when its
//     official source prints prices only per US gallon (3.785411784 litres exactly; the legal fuel
//     gallon in CO/DO/EC/HN/HT/BZ/LR), or "quoted_unit": "imperial_gallon" when it prints only per
//     imperial gallon (4.54609 litres exactly; the legal fuel gallon in the ECCU states
//     AG/DM/GD/KN/VC, verified per country and declared in the row's src). The verbatim quote must
//     name the gallon unit (galón/galones/gallon/gallons; for imperial rows the ministry-table
//     abbreviation "IG" also counts, and only there) and contain the printed per-gallon figure;
//     the stored per-litre value must be that figure divided by the declared gallon's exact litre
//     volume, rounded to the stored value's own decimal precision (tolerance: half a unit in its
//     last decimal place) — a US-gallon conversion of an imperial figure (or vice versa) therefore
//     fails. Any other quoted_unit value, or quoted_unit on a non-fuel row, is rejected.
//  4) Space-thousands quote matching: a figure printed with a space (regular, no-break, or narrow
//     no-break) as thousands separator (French format, e.g. MG "5 300") evidences the stored value
//     when the digits otherwise match exactly, as a standalone number. The French zero-decimal
//     form of an integer value ("3 925,0" / "3 925.0", e.g. BI INSBU référentiel) counts as the
//     same exact digits; a non-zero decimal or any mutated digit still fails. No other format is
//     loosened.
//  5) Per-20-litre-can denomination evidence: a fuel row may declare "quoted_unit": "can_20l" when
//     its official source prints prices only per 20-litre can (Lebanon's safiha table). The verbatim
//     quote must evidence the can size ("20-liter can" / "20-litre can" / "20 لتر") and contain the
//     printed per-can figure; the stored per-litre value must be that figure divided by 20 EXACTLY
//     (no rounding tolerance — 2,115,000/20 = 105,750). Any other can size is not an allowance.
//  6) Second quote for kerosene: the fuel block may carry "kerosene" (heating oil / kerosene, per
//     litre, same plausibility band). It is evidenced by "quote_kerosene" when present (same
//     20+ chars + contains-the-figure + subunit/denomination rules, plus an optional
//     "quote_kerosene_url" that must be an official https page), else by the main quote. A stray
//     quote_kerosene without a kerosene value is rejected.
//  7) Multi-tier fuel rows: an optional tiers array names every published
//     price tier (Iran quota ladder, Venezuela subsidised/international/
//     premium). Exactly one tier is lead and must equal petrol95 in the row
//     currency; every tier value (or both range endpoints, where the source
//     publishes only an approximate range) must appear in the verbatim quote
//     and pass the same USD plausibility bounds, with floor_exception
//     required for sub-floor administered tiers. Existing rows without
//     tiers are untouched.
//  8) Native-digit quote matching: a verbatim quote printed in Khmer
//     (U+17E0-17E9), Arabic-Indic (U+0660-0669) or Eastern Arabic-Indic
//     (U+06F0-06F9) digits evidences the stored value when the digits,
//     transliterated 1:1 to Latin, match exactly (Cambodia's Ministry of
//     Commerce notice prints ៤០០០ / ៤៥៥០). No digit is added or altered.
import fs from "node:fs";
const BLOCK = /globalpetrolprices|numbeo|zahabprice|goodreturns|statista|tradingeconomics|wikipedia|quora|reddit/i;
const TIER_LABELS = ["quota_first", "quota_second", "unrestricted", "subsidised", "international", "super_premium"];
// 140: poisoned shapes (arrays/objects/strings in typed fields, malformed
// JSON, missing dirs) used to coerce through RegExp.test/division or throw
// an uncaught stack from this build gate. Real strings/numbers/objects
// only; unreadable input is a clean FAIL. Normal data is untouched.
const errs = []; const now = Date.now();
const isObj = (v) => !!v && typeof v === "object" && !Array.isArray(v);
const isNum = (v) => typeof v === "number" && Number.isFinite(v);
const httpsUrl = (v) => { if (typeof v !== "string") return false; try { const u = new URL(v); return u.protocol === "https:" && u.hostname.includes(".") && !/\s/.test(v.slice(8).split(/[/?#]/)[0]); } catch { return false; } };
const readJson = (path, label) => { try { return JSON.parse(fs.readFileSync(path, "utf8")); } catch { errs.push(`${label}: unreadable or malformed JSON`); return null; } };
let data = readJson("src/data/costs-manual.json", "costs-manual.json");
if (!isObj(data)) { if (data !== null) errs.push("costs-manual.json: top level must be an object"); data = {}; }
try { for (const f of fs.readdirSync("src/data/costs-extra")) if (/^[A-Z]{2}\.json$/.test(f)) { const extra = readJson(`src/data/costs-extra/${f}`, f); if (isObj(extra)) data[f.slice(0, 2)] = extra; else if (extra !== null) errs.push(`${f}: top level must be an object`); } }
catch { errs.push("src/data/costs-extra: unreadable directory"); }
// Country-code integrity (audit 2026-12-24): a costs row keyed by a source
// geo alias or aggregate is unreachable from every country page. Greece's
// documented household-gas row shipped as costs-extra/EL.json (the Eurostat
// geo code) while the site publishes Greece as GR, so /en/gr/costs/ omitted
// gas and claimed no documented figure existed; costs.json likewise carried
// the EA euro-area aggregate as if it were a country. Source aliases must be
// mapped to published country codes (EL -> GR, UK -> GB) and aggregates must
// not ship as country rows.
{
  let countryCodes = new Set();
  try {
    const countriesSrc = fs.readFileSync("src/data/countries.ts", "utf8");
    countryCodes = new Set([...countriesSrc.matchAll(/\bcode:\s*"([A-Z]{2})"/g)].map((m) => m[1]));
  } catch { /* reported below */ }
  if (!countryCodes.size) errs.push("countries.ts: country codes unreadable");
  else {
    for (const cc of Object.keys(data))
      if (!countryCodes.has(cc)) errs.push(`${cc}: costs row key is not a published country code (map source geo aliases, e.g. EL -> GR)`);
    const automated = readJson("src/data/costs.json", "costs.json");
    if (isObj(automated)) for (const section of ["bigmac", "fuel", "electricity"])
      if (isObj(automated[section])) for (const cc of Object.keys(automated[section]))
        if (!countryCodes.has(cc)) errs.push(`costs.json.${section}.${cc}: not a published country code (aggregates such as EA must not ship as countries)`);
  }
}
let fx = null;
try { fx = process.env.FX_JSON ? readJson(process.env.FX_JSON, "FX_JSON") : await (await fetch("https://open.er-api.com/v6/latest/USD", { signal: AbortSignal.timeout(20000) })).json(); }
catch { errs.push("fx: rates fetch failed"); }
const rates = isObj(fx) && isObj(fx.rates) ? fx.rates : {};
if (!Object.keys(rates).length && !errs.some((e) => e.startsWith("fx") || e.startsWith("FX_JSON"))) errs.push("fx: rates missing");
const rateOf = (cur) => cur === "USD" ? 1 : (typeof cur === "string" && Object.hasOwn(rates, cur) && isNum(rates[cur]) && rates[cur] > 0 ? rates[cur] : null);
const usd = (v, cur) => { const r = rateOf(cur); return isNum(v) && r ? v / r : NaN; };
// every figure must carry the verbatim sentence it was read from, and that sentence must contain the number
const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
// 0430: quote evidence must be a STANDALONE number, not a substring of a
// larger figure ("2.5" inside "12.50", "82" inside "820", "500" as the
// decimal tail of "2.500", "25" inside "0.25" all used to evidence it). A form
// counts only when not preceded by a digit or a decimal separator
// (digit+separator, or a leading ".25") and not followed by a digit or
// a decimal tail — except a zero-only tail, which
// is the same number printed with trailing zeros ("82,00", "805.0000",
// "88,50" for 88.5). A zero tail of exactly three digits is refused: it
// is indistinguishable from a thousands group ("82,000" = 82000).
const standalone = (q, x, decimal) => new RegExp(`(?<![0-9])(?<![0-9][.,])(?<![\\s(]\\.)${escRe(x)}(?:${decimal ? "0+(?![0-9]|[.,][0-9])|" : "[.,](?:0{1,2}|0{4,})(?![0-9])|"}(?![0-9]|[.,][0-9]))`).test(" " + q);
// space-thousands forms (allowance 4 above): exact digits, space/NBSP/narrow-NBSP grouping only
const spaceForms = (v) => { const [i, d] = String(v).split("."); if (i.length < 4) return []; const g = i.replace(/\B(?=(\d{3})+(?!\d))/g, " "); return [" ", "\u00a0", "\u202f"].flatMap((sp) => { const b = g.replaceAll(" ", sp); return d ? [`${b}.${d}`, `${b},${d}`] : [b, `${b},0`, `${b}.0`]; }); };
const normDigits = (q) => q.replace(/[\u17e0-\u17e9\u0660-\u0669\u06f0-\u06f9]/g, (c) => String(c.codePointAt(0) % 16 % 10));
const numIn = (q0, v) => { const q = normDigits(q0); const frac = String(v).includes("."); const f = [[String(v), frac], [Number(v).toFixed(1), true], [Number(v).toFixed(2), true], [Number(v).toFixed(3), true], [Number(v).toLocaleString("en"), frac], [String(v).replace(".", ","), frac]]; if (v >= 1000) f.push([v.toLocaleString("de-DE"), frac], [v.toLocaleString("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2 }), true]); return f.some(([x, d]) => standalone(q, x, d)) || spaceForms(v).some((x) => standalone(q, x, frac || /[.,]0$/.test(x))); };
// denomination evidence (allowance 1 above): the printed subunit figure must be a standalone number
// in the quote, accompanied by the subunit name for the row's currency
const SUBUNIT_WORD = { KWD: ["fils"], JOD: ["fils", "فلس"], OMR: ["baisa", "bzs"], BHD: ["fils"], TND: ["millimes"], BMD: ["cents?", "¢"], SBD: ["cents?"], EGP: ["piastres?", "قرش"], SAR: ["halalas?", "هللة"], AED: ["fils"], QAR: ["dirhams?"], MAD: ["centimes?"], ZAR: ["cents?", "c\\b"], DZD: ["centimes?", "cDA"], GBP: ["pence"], GHS: ["GHp"] };
const subunitWordIn = (q, words) => words.some((w) => /[A-Za-z]/.test(w) ? new RegExp(`\\b${w}\\b`, "i").test(q) : q.includes(w));
const denomIn = (q, v, x) => { const words = SUBUNIT_WORD[x.cur]; if (!words) return false; if (x.subunit === 1000) { const n = v * 1000; if (Math.abs(n - Math.round(n)) > 1e-9) return false; const num = new RegExp(`(^|[^0-9])${Math.round(n)}([^0-9]|$)`); return num.test(q) && (subunitWordIn(q, words) || /converted|subunit/i.test(typeof x.src === "string" ? x.src : "")); } if (x.subunit === 100) { const n = v * 100; if (Math.abs(n * 10000 - Math.round(n * 10000)) > 1e-6) return false; const printed = String(Number(n.toFixed(4))); const [pi, pd] = printed.split("."); const num = new RegExp(`(?<![0-9.])${pi}${pd ? ` ?[.,]${pd}` : ""}(?![0-9])`); return num.test(q) && (subunitWordIn(q, words) || /converted|subunit/i.test(typeof x.src === "string" ? x.src : "")); } return false; };
const days = (d) => (now - new Date(d).getTime()) / 864e5;
// A regex-shaped but calendar-invalid date ("2026-99-99", "2026-02-30")
// must fail: new Date() yields NaN (every age comparison false, so the
// freshness cap passed) or silently rolls over to a different day.
const validDay = (s) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || ""); if (!m) return false; const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])); return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3]; };
// gallon denomination evidence (allowance 3 above): extract the printed figures from the quote
// (decimal comma/dot and thousands-grouped forms) and require an exact conversion match
const GALLON_LITRES = { us_gallon: 3.785411784, imperial_gallon: 4.54609 };
const printedNumbers = (q) => { const toks = q.match(/(?<![0-9])[0-9]{1,3}(?:[ \u00a0\u202f.,][0-9]{3})+(?:[.,][0-9]{1,2})?(?![0-9])|(?<![0-9])[0-9]+(?:[.,][0-9]+)?(?![0-9])/g) || []; const out = []; for (const t of toks) { const s = t.replace(/[ \u00a0\u202f]/g, ""); out.push(Number(s.replace(",", "."))); if (/^[0-9]{1,3}([.,][0-9]{3})+$/.test(s)) out.push(Number(s.replace(/[.,]/g, ""))); } return out; };
const canIn = (q, v, x) => { if (x.quoted_unit !== "can_20l") return false; if (!/(20[-\s]?(liter|litre)[-\s]can|20\s*لتر)/i.test(q)) return false; return printedNumbers(q).some((n) => Math.abs(n / 20 - v) < 1e-9); };
const gallonIn = (q, v, x) => { const litres = GALLON_LITRES[x.quoted_unit]; if (!litres) return false; const word = x.quoted_unit === "imperial_gallon" ? /(?<![A-Za-zÀ-ÿ])(gallons?|IG)(?![A-Za-zÀ-ÿ])/ : /(?<![A-Za-zÀ-ÿ])(gal[oó]n(es)?|gallons?)(?![A-Za-zÀ-ÿ])/i; if (!word.test(q)) return false; const dec = String(v).includes(".") ? String(v).split(".")[1].length : 0; const tol = 0.5 * 10 ** -dec + 1e-9; return printedNumbers(q).some((n) => Math.abs(n / litres - v) <= tol); };
for (const [cc, e] of Object.entries(data)) {
  if (!/^[A-Z]{2}$/.test(cc)) { errs.push(`${cc}: bad country code`); continue; }
  if (!isObj(e)) { errs.push(`${cc}: entry must be an object`); continue; }
  for (const k of ["fuel", "electricity", "water", "lpg_cylinder", "gas"]) {
    const x = e[k]; if (x == null) continue;
    if (!isObj(x)) { errs.push(`${cc}.${k}: row must be an object`); continue; }
    const when = x.date || x.period;
    if (!httpsUrl(x.url) || BLOCK.test(x.url)) errs.push(`${cc}.${k}: url must be an official https page (not an aggregator): ${x.url}`);
    if (typeof x.quote !== "string" || x.quote.trim().length < 20) errs.push(`${cc}.${k}: quote (verbatim sentence from the page, 20+ chars) is required`);
    else if (k === "fuel") { for (const f of ["petrol95", "diesel", "lpg", "kerosene"]) { if (x[f] == null) continue; const q = f === "kerosene" && x.quote_kerosene != null ? x.quote_kerosene : f === "diesel" && x.quote_diesel != null ? x.quote_diesel : x.quote; if (typeof q !== "string" || q.trim().length < 20) errs.push(`${cc}.fuel: quote_kerosene (verbatim sentence, 20+ chars) is required when declared`); else if (!isNum(x[f]) || (!numIn(q, x[f]) && !denomIn(q, x[f], x) && !gallonIn(q, x[f], x) && !canIn(q, x[f], x))) errs.push(`${cc}.fuel: the quote does not contain the number ${x[f]}`); } }
    else { const vals = k === "water" ? [x.m3] : k === "lpg_cylinder" ? [x.price] : [x.kwh]; for (const v of vals) if (!isNum(v) || (!numIn(x.quote, v) && !denomIn(x.quote, v, x))) errs.push(`${cc}.${k}: the quote does not contain the number ${v}`); }
    if (typeof x.src === "string" && /\b(report|reports|reported|news|wire|according to)\b/i.test(x.src)) errs.push(`${cc}.${k}: src must name the official body that publishes the figure, not a report about it`);
    if (typeof x.src !== "string" || !x.src.trim() || BLOCK.test(x.src)) errs.push(`${cc}.${k}: src name missing or an aggregator`);
    if (x.subunit != null && x.subunit !== 1000 && x.subunit !== 100) errs.push(`${cc}.${k}: subunit must be 100 or 1000 when declared`);
    if (x.floor_exception != null && x.floor_exception !== "administered") errs.push(`${cc}.${k}: floor_exception must be "administered" when declared`);
    if (x.quoted_unit != null && (k !== "fuel" || (!GALLON_LITRES[x.quoted_unit] && x.quoted_unit !== "can_20l"))) errs.push(`${cc}.${k}: quoted_unit must be "us_gallon", "imperial_gallon" or "can_20l" on a fuel row when declared`);
    if (k === "fuel" && x.quote_kerosene != null && x.kerosene == null) errs.push(`${cc}.fuel: quote_kerosene declared without a kerosene value`);
    if (k === "fuel" && x.quote_diesel != null && x.diesel == null) errs.push(`${cc}.fuel: quote_diesel declared without a diesel value`);
    if (k === "fuel" && x.quote_diesel_url != null && (!httpsUrl(x.quote_diesel_url) || BLOCK.test(x.quote_diesel_url))) errs.push(`${cc}.fuel: quote_diesel_url must be an official https page (not an aggregator): ${x.quote_diesel_url}`);
    if (k === "fuel" && x.quote_kerosene_url != null && (!httpsUrl(x.quote_kerosene_url) || BLOCK.test(x.quote_kerosene_url))) errs.push(`${cc}.fuel: quote_kerosene_url must be an official https page (not an aggregator): ${x.quote_kerosene_url}`);
    const sem = /^(\d{4})-S([12])$/.exec(typeof when === "string" ? when : ""); // Eurostat semester periods (2026-S1)
    // Period notes may trail the leading date ("2026-11-29 to 2026-12-05",
    // "2026-09 bulletin (...)"); freshness is judged on that leading date.
    // Before, the whole string went to new Date(), yielded NaN, and every
    // age comparison was false — those rows escaped the cap entirely, as
    // did calendar-invalid dates ("2026-99-99" / rollover "2026-02-30").
    const lead = /^(\d{4})-(\d{2})(?:-(\d{2}))?/.exec(typeof when === "string" ? when : "");
    const whenDay = sem ? `${sem[1]}-${sem[2] === "1" ? "06-30" : "12-31"}` : lead ? `${lead[1]}-${lead[2]}-${lead[3] || "28"}` : when;
    if ((!sem && !lead) || (!sem && !validDay(whenDay)) || days(whenDay) > 550 || days(whenDay) < -2) errs.push(`${cc}.${k}: date must be a valid calendar date within the last 18 months`);
    if (x.basis != null && (typeof x.basis !== "string" || x.basis.trim().length < 10)) errs.push(`${cc}.${k}: basis declaration must be a real sentence when present`);

    if (!/^[A-Z]{3}$/.test(x.cur || "") || !rateOf(x.cur)) errs.push(`${cc}.${k}: unknown currency ${x.cur}`);
    if (k === "fuel") for (const f of ["petrol95", "diesel", "lpg", "kerosene"]) if (x[f] != null) { const u = usd(x[f], x.cur); const subFloor = u > 0 && u <= 0.05 && x.floor_exception === "administered"; if (!((u > 0.05 || subFloor) && u < 4)) errs.push(`${cc}.fuel.${f}: ${x[f]} ${x.cur}/litre = ${u.toFixed(2)} USD is implausible (per litre, not per gallon)`); }
    if (k === "electricity") { const u = usd(x.kwh, x.cur); const subFloor = u > 0 && u <= 0.005 && x.floor_exception === "administered"; if (!((u > 0.005 || subFloor) && u < 1)) errs.push(`${cc}.electricity: ${x.kwh} ${x.cur}/kWh = ${u.toFixed(3)} USD is implausible`); }
    if (k === "gas") { const u = usd(x.kwh, x.cur); const subFloor = u > 0 && u <= 0.005 && x.floor_exception === "administered"; if (!((u > 0.005 || subFloor) && u < 1)) errs.push(`${cc}.gas: ${x.kwh} ${x.cur}/kWh = ${u.toFixed(3)} USD is implausible`); }
    if (k === "water") { const u = usd(x.m3, x.cur); const subFloor = u > 0 && u <= 0.005 && x.floor_exception === "administered"; if (!((u > 0.005 || subFloor) && u < 10)) errs.push(`${cc}.water: ${x.m3} ${x.cur}/m3 = ${u.toFixed(3)} USD is implausible`); }
    if (k === "lpg_cylinder") { if (!(isNum(x.kg) && x.kg > 0 && x.kg <= 50)) errs.push(`${cc}.lpg_cylinder: kg ${x.kg} is implausible`); else if (!numIn(x.quote, x.kg) && !(typeof x.src === "string" && x.src.includes(String(x.kg)))) errs.push(`${cc}.lpg_cylinder: cylinder size ${x.kg} kg not evidenced in quote or src`); const u = usd(x.price / x.kg, x.cur); const subFloor = u > 0 && u <= 0.05 && x.floor_exception === "administered"; if (!((u > 0.05 || subFloor) && u < 5)) errs.push(`${cc}.lpg_cylinder: ${x.price} ${x.cur}/${x.kg}kg = ${u.toFixed(3)} USD/kg is implausible`); }
  }
}
// Multi-tier validation (allowance 5 above), kept as a separate pass so the
// established quote/plausibility checks above stay byte-identical.
for (const [cc, e] of Object.entries(data)) {
  const x = isObj(e) ? e.fuel : null; if (!isObj(x) || x.tiers == null) continue;
  if (!Array.isArray(x.tiers) || x.tiers.length < 2 || x.tiers.length > 6) { errs.push(`${cc}.fuel.tiers: must be an array of 2-6 tiers`); continue; }
  const labels = new Set(); let leads = 0;
  for (const [i, tier] of x.tiers.entries()) {
    const at = `${cc}.fuel.tiers[${i}]`;
    if (!tier || typeof tier !== "object" || Array.isArray(tier)) { errs.push(`${at}: tier must be an object`); continue; }
    if (!TIER_LABELS.includes(tier.label)) errs.push(`${at}: unknown tier label ${tier.label}`);
    if (labels.has(tier.label)) errs.push(`${at}: duplicate tier label ${tier.label}`); labels.add(tier.label);
    const hasValue = tier.value != null, hasRange = tier.range != null;
    if (hasValue === hasRange) errs.push(`${at}: exactly one of value/range is required`);
    const vals = hasRange ? tier.range : [tier.value];
    if (hasRange && (!Array.isArray(tier.range) || tier.range.length !== 2 || !(tier.range[0] > 0) || !(tier.range[1] > tier.range[0])))
      errs.push(`${at}: range must be [min, max] with 0 < min < max`);
    const cur = tier.cur ?? x.cur;
    if (!/^[A-Z]{3}$/.test(cur || "") || !rateOf(cur)) errs.push(`${at}: unknown currency ${cur}`);
    if (tier.volume != null && (!Number.isInteger(tier.volume) || tier.volume <= 0)) errs.push(`${at}: volume must be a positive integer (litres/month)`);
    if (tier.note != null && (typeof tier.note !== "string" || tier.note.length > 160)) errs.push(`${at}: note must be a string of at most 160 chars`);
    if (tier.lead != null && typeof tier.lead !== "boolean") errs.push(`${at}: lead must be boolean when declared`);
    if (tier.lead) {
      leads++;
      if (!hasValue || tier.value !== x.petrol95 || cur !== x.cur) errs.push(`${at}: lead tier must equal petrol95 in the row currency`);
    }
    for (const v of Array.isArray(vals) ? vals : []) {
      if (!(typeof v === "number" && Number.isFinite(v) && v > 0)) { errs.push(`${at}: tier figure must be a positive number`); continue; }
      if (typeof x.quote === "string" && !numIn(x.quote, v)) errs.push(`${at}: the quote does not contain the tier figure ${v}`);
      const u = usd(v, cur);
      const subFloor = u > 0 && u <= 0.05 && x.floor_exception === "administered";
      if (!((u > 0.05 || subFloor) && u < 4)) errs.push(`${at}: ${v} ${cur}/litre = ${u.toFixed(4)} USD is implausible (per litre, not per gallon)`);
    }
  }
  if (leads !== 1) errs.push(`${cc}.fuel.tiers: exactly one lead tier is required (found ${leads})`);
}
// JSON-LD canonical-host pin (audit 2026-12-21): the costs template built
// its structured-data URLs from Astro.site (the BUILD host) while
// Base.astro canonicalises to the language's host, and English is built
// on both hosts — the world copy's WebPage/breadcrumb/Dataset URLs named
// world.radarprice.org for a page whose canonical is the apex. The
// template must derive siteRoot from absLangUrl(lang, "") and must not
// read the build host at all. Source pin, additive: no data rule above
// is touched.
{
  let tpl = ""; try { tpl = fs.readFileSync("src/pages/[lang]/[country]/costs.astro", "utf8"); } catch { errs.push("costs.astro: unreadable template"); }
  if (!tpl.includes('const siteRoot = absLangUrl(lang, "");'))
    errs.push("costs.astro: JSON-LD siteRoot must derive from absLangUrl(lang, \"\") (canonical host), not the build host");
  if (tpl.includes("Astro.site?"))
    errs.push("costs.astro: JSON-LD URLs must not be built from Astro.site (build host); English is built on both hosts");
  if (!tpl.includes("license: `${siteRoot}/${lang}/terms/`"))
    errs.push("costs.astro: Dataset license must use the canonical-host siteRoot");
}
if (!Object.keys(data).length) errs.push("no costs countries found (vacuous pass refused)"); // 0320: {} manual + empty extra passed OK
console.log(errs.length ? "FAIL\n" + errs.join("\n") : `OK (${Object.keys(data).length} countries)`); process.exit(errs.length ? 1 : 0);
