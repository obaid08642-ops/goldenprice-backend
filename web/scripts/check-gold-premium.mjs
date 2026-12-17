// Validates src/data/gold-premium/<CC>.json: every board gram figure needs a
// named association/official/market/retailer publisher, an https source page, a
// verbatim quote containing the figure as printed, a date within 45 days
// (gold moves daily; a stale board price must not keep rendering as the local
// market price), the verified local making-charge term, and a plausible
// USD-per-gram value. Mirrors scripts/check-costs.mjs discipline.
// Usage (from web/): node scripts/check-gold-premium.mjs   (needs network for
// exchange rates; set FX_JSON=path to use a saved copy)
//
// Narrow, evidence-bound allowances — none weakens the evidence bundle:
//  1) Tola denomination: a row may declare "quotedUnit": "tola" when the
//     publisher prints per tola (Pakistan sarafa associations; 1 tola =
//     11.6638 g exactly). The quote must contain the printed per-tola figure
//     and name the tola unit; plausibility is checked per gram after exact
//     division. Any other quotedUnit value is rejected.
//  2) German/Turkish number format: a figure printed with dot thousands and
//     comma decimal ("6.295,07") evidences the stored value when the digits
//     match exactly. No other format is loosened.
//  3) Space-thousands (French format, e.g. "24 200") as in check-costs.
import fs from "node:fs";
const BLOCK = /globalpetrolprices|numbeo|zahabprice|goodreturns|statista|tradingeconomics|wikipedia|quora|reddit|goldprice|livepriceofgold|saudigoldprice|isagha|kitco/i;
const dir = "src/data/gold-premium";
const files = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => /^[A-Z]{2}\.json$/.test(f)) : [];
// 0320: vacuous-pass refusal — a missing/emptied data dir used to pass OK with zero gold-premium countries.
const fx = process.env.FX_JSON ? JSON.parse(fs.readFileSync(process.env.FX_JSON, "utf8")) : await (await fetch("https://open.er-api.com/v6/latest/USD", { signal: AbortSignal.timeout(20000) })).json() // 0310: a hung FX endpoint stalled the build/check until the platform timeout;
const usd = (v, cur) => v / (cur === "USD" ? 1 : fx.rates[cur]);
const errs = []; const now = Date.now();
const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const spaceForms = (v) => { const [i, d] = String(v).split("."); if (i.length < 4) return []; const g = i.replace(/\B(?=(\d{3})+(?!\d))/g, " "); return [" ", " ", " "].flatMap((sp) => { const b = g.replaceAll(" ", sp); return d ? [`${b}.${d}`, `${b},${d}`] : [b, `${b},0`, `${b}.0`]; }); };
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
const numIn = (q, v) => {
  const frac = String(v).includes(".");
  const f = [[String(v), frac], [Number(v).toFixed(1), true], [Number(v).toFixed(2), true], [Number(v).toFixed(3), true], [Number(v).toLocaleString("en"), frac], [String(v).replace(".", ","), frac]];
  if (v >= 1000) f.push([v.toLocaleString("de-DE"), frac]); // allowance 2: dot thousands, comma decimal
  return f.some(([x, d]) => standalone(q, x, d)) || spaceForms(v).some((x) => standalone(q, x, frac || /[.,]0$/.test(x)));
};
const days = (d) => (now - new Date(d).getTime()) / 864e5;
// A regex-shaped but calendar-invalid date ("2026-99-99", "2026-02-30")
// must fail: new Date() yields NaN (every age comparison false, so the
// freshness cap passed) or silently rolls over to a different day.
const validDay = (s) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || ""); if (!m) return false; const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])); return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3]; };
const TOLA_G = 11.6638;
for (const f of files) {
  const cc = f.slice(0, 2);
  const x = JSON.parse(fs.readFileSync(`${dir}/${f}`, "utf8"));
  if (!/^https:\/\//.test(x.url || "") || BLOCK.test(x.url)) errs.push(`${cc}: url must be an https publisher page (not an aggregator): ${x.url}`);
  if (!x.src || BLOCK.test(x.src)) errs.push(`${cc}: src must name the publishing body`);
  if (!["association", "official", "market", "retailer"].includes(x.publisherType)) errs.push(`${cc}: publisherType must be association|official|market|retailer`);
  if (!x.term || !x.termEn) errs.push(`${cc}: verified local making-charge term (term + termEn) is required`);
  if (typeof x.includesMaking !== "boolean") errs.push(`${cc}: includesMaking must be declared true or false`);
  if (x.quotedUnit != null && x.quotedUnit !== "tola") errs.push(`${cc}: quotedUnit must be "tola" when declared`);
  if (!validDay(x.date) || days(x.date) > 45 || days(x.date) < -2) errs.push(`${cc}: date must be within the last 45 days (board prices go stale)`);
  if (!fx.rates[x.cur] && x.cur !== "USD") errs.push(`${cc}: unknown currency ${x.cur}`);
  const grams = x.grams || {};
  const karats = Object.keys(grams);
  if (!karats.length) errs.push(`${cc}: grams must carry at least one karat figure`);
  if (typeof x.quote !== "string" || x.quote.length < 20) errs.push(`${cc}: quote (verbatim sentence from the page, 20+ chars) is required`);
  else {
    for (const k of karats) if (!numIn(x.quote, grams[k])) errs.push(`${cc}: the quote does not contain the ${k}K figure ${grams[k]}`);
    for (const [k, v] of Object.entries(x.buyGrams || {})) if (!numIn(x.quote, v)) errs.push(`${cc}: the quote does not contain the ${k}K buy figure ${v}`);
    if (x.quotedUnit === "tola" && !/tola/i.test(x.quote)) errs.push(`${cc}: tola row quote must name the tola unit`);
  }
  const perGram = (v) => (x.quotedUnit === "tola" ? v / TOLA_G : v);
  for (const k of karats) {
    const karat = Number(k);
    if (![24, 22, 21, 18, 14].includes(karat)) { errs.push(`${cc}: unsupported karat ${k}`); continue; }
    const u24 = usd(perGram(grams[k]) * (24 / karat), x.cur);
    if (!(u24 > 60 && u24 < 250)) errs.push(`${cc}.${k}K: ${grams[k]} ${x.cur} = ${u24.toFixed(2)} USD per 24K gram is implausible`);
    if (x.buyGrams?.[k] != null && x.buyGrams[k] > grams[k]) errs.push(`${cc}.${k}K: buy price above sell price`);
  }
  // karat ratios must track purity (a transposed digit breaks this)
  const ks = karats.map(Number).sort((a, b) => b - a);
  for (let i = 1; i < ks.length; i++) {
    const ratio = grams[String(ks[i])] / grams[String(ks[0])];
    const pure = ks[i] / ks[0];
    if (Math.abs(ratio / pure - 1) > 0.2) errs.push(`${cc}: ${ks[i]}K/${ks[0]}K ratio ${ratio.toFixed(3)} vs purity ${pure.toFixed(3)} is implausible`);
  }
  const r = x.range;
  if (r != null) {
    if (!["per_gram", "per_tola", "pct"].includes(r.unit)) errs.push(`${cc}.range: unit must be per_gram|per_tola|pct`);
    if (!/^https:\/\//.test(r.url || "") || BLOCK.test(r.url)) errs.push(`${cc}.range: url must be an https source (not an aggregator)`);
    if (!r.src || BLOCK.test(r.src)) errs.push(`${cc}.range: src is required`);
    if (typeof r.quote !== "string" || r.quote.length < 20) errs.push(`${cc}.range: quote (20+ chars) is required`);
    else for (const v of [r.min, r.max]) if (!numIn(r.quote, v)) errs.push(`${cc}.range: the quote does not contain the figure ${v}`);
    if (!(r.min > 0 && r.max >= r.min)) errs.push(`${cc}.range: min/max implausible`);
    if (r.unit === "pct" && r.max > 60) errs.push(`${cc}.range: pct range implausibly wide`);
    if (r.date != null && (!validDay(r.date) || days(r.date) > 550 || days(r.date) < -2)) errs.push(`${cc}.range: date must be within the last 18 months`);
  }
  const METAL_BAND = { silver: [0.2, 5], platinum: [5, 80] }; // USD per gram, wide
  for (const [metal, mb] of Object.entries(x.metals || {})) {
    if (!METAL_BAND[metal]) { errs.push(`${cc}.metals.${metal}: no plausibility band defined — add one deliberately`); continue; }
    if (!["kg", "10g", "gram"].includes(mb.unit)) errs.push(`${cc}.metals.${metal}: unit must be kg|10g|gram`);
    if (typeof mb.quote !== "string" || mb.quote.length < 20 || !numIn(mb.quote, mb.price)) errs.push(`${cc}.metals.${metal}: quote (20+ chars) must contain the figure ${mb.price}`);
    const perGramUsd = usd(mb.price / (mb.unit === "kg" ? 1000 : mb.unit === "10g" ? 10 : 1), x.cur);
    const [lo, hi] = METAL_BAND[metal];
    if (!(perGramUsd > lo && perGramUsd < hi)) errs.push(`${cc}.metals.${metal}: ${mb.price} ${x.cur}/${mb.unit} = ${perGramUsd.toFixed(2)} USD/gram is implausible`);
  }
  const w = x.wedge;
  if (w != null) {
    if (!w.why || w.why.length < 20) errs.push(`${cc}.wedge: why must be a real explanation sentence`);
    if (!/^https:\/\//.test(w.url || "") || BLOCK.test(w.url)) errs.push(`${cc}.wedge: url must be an https source (not an aggregator)`);
    if (!w.src || BLOCK.test(w.src)) errs.push(`${cc}.wedge: src is required`);
    if (typeof w.quote !== "string" || w.quote.length < 20) errs.push(`${cc}.wedge: quote (20+ chars) is required`);
    if (!validDay(w.date) || days(w.date) > 550 || days(w.date) < -2) errs.push(`${cc}.wedge: date must be within the last 18 months`);
  }
}
if (!files.length) errs.push("no gold-premium countries found (vacuous pass refused)");
console.log(errs.length ? "FAIL\n" + errs.join("\n") : `OK (${files.length} countries)`); process.exit(errs.length ? 1 : 0);
