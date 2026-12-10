// Validates src/data/admin-notices/<slug>-<CC>.json: every administered
// figure needs a named official/association publisher, an https source page,
// a verbatim quote containing the figure as printed, a season, the local
// unit with its exact kg weight, a date within 400 days (MSP/farmgate
// seasons are annual; a stale season must not keep rendering as current),
// and a plausible USD-per-kg value for the asset. Mirrors
// scripts/check-gold-premium.mjs discipline.
// Usage (from web/): node scripts/check-admin-notices.mjs (needs network
// for exchange rates; set FX_JSON=path to use a saved copy)
//
// Narrow, evidence-bound allowances — none weakens the evidence bundle:
//  1) Space-thousands (French format, e.g. "2 250") and dot-thousands
//     ("2.250") evidence the stored integer when digits match exactly as a
//     standalone number, as in check-costs/check-gold-premium.
//  2) Indian digit grouping ("2,585" / "1,00,000" lakh style) evidences the
//     stored integer when digits match exactly.
import fs from "node:fs";
const BLOCK = /globalpetrolprices|numbeo|zahabprice|goodreturns|statista|tradingeconomics|wikipedia|quora|reddit|goldprice|livepriceofgold|saudigoldprice|isagha|kitco/i;
const dir = "src/data/admin-notices";
const files = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => /^[a-z0-9-]+-[A-Z]{2}\.json$/.test(f)) : [];
const fx = process.env.FX_JSON ? JSON.parse(fs.readFileSync(process.env.FX_JSON, "utf8")) : await (await fetch("https://open.er-api.com/v6/latest/USD")).json();
const usd = (v, cur) => v / (cur === "USD" ? 1 : fx.rates[cur]);
const errs = []; const now = Date.now();
const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const grouped = (v) => {
  if (!Number.isInteger(v) || v < 1000) return [];
  const s = String(v), out = [];
  out.push(s.replace(/\B(?=(\d{3})+(?!\d))/g, ",")); // 2,585
  out.push(s.replace(/\B(?=(\d{3})+(?!\d))/g, ".")); // 2.250
  for (const sp of [" ", " ", " "]) out.push(s.replace(/\B(?=(\d{3})+(?!\d))/g, sp)); // 2 250
  // Indian lakh grouping: last 3, then pairs
  if (s.length > 4) { const tail = s.slice(-3); let head = s.slice(0, -3); const parts = []; while (head.length > 2) { parts.unshift(head.slice(-2)); head = head.slice(0, -2); } parts.unshift(head); out.push(parts.join(",") + "," + tail); }
  return out;
};
const numIn = (q, v) => {
  const f = [String(v), Number(v).toFixed(1), Number(v).toFixed(2), String(v).replace(".", ","), Number(v).toFixed(2).replace(".", ",")];
  if (f.some((x) => new RegExp(`(^|[^0-9])${escRe(x)}(?![0-9]|[.,][0-9])`).test(q))) return true;
  return grouped(v).some((x) => new RegExp(`(^|[^0-9])${escRe(x)}(?![0-9]|[.,][0-9])`).test(q));
};
const days = (d) => (now - new Date(d).getTime()) / 864e5;
// Exact kg weight per declared local unit (litre has no exact mass factor).
const UNIT_KG = { quintal: 100, ardeb: 150, bag45: 45, bag50: 50, bag60: 60, bag64: 64, kilo: 1, ton: 1000, litre: null, bushel56: 25.40117272, bushel60: 27.2155422, maund40: 40, rabta830: 0.83, rabta1050: 1.05, tola: 0.011664, bhori: 0.011664, loaf: null }; // bushel = 56/60 lb exactly (0.45359237 kg/lb)
// Plausible USD-per-kg band per asset (administered floor/farmgate levels,
// deliberately wide; catches transposed digits and unit errors, not policy).
const BAND = { wheat: [0.05, 2], rice: [0.05, 3], sugar: [0.01, 3], cocoa: [0.5, 30], "palm-oil": [0.1, 5], corn: [0.05, 2], soybeans: [0.05, 3], cotton: [0.1, 5], urea: [0.02, 2], dap: [0.05, 3], jowar: [0.05, 2], bajra: [0.05, 2], ragi: [0.05, 3], tur: [0.1, 4], moong: [0.1, 4], urad: [0.1, 4], groundnut: [0.1, 4], sunflower: [0.05, 3], sesamum: [0.1, 5], nigerseed: [0.1, 5], barley: [0.05, 2], gram: [0.05, 3], lentil: [0.05, 4], rapeseed: [0.05, 3], safflower: [0.05, 3], jute: [0.05, 3], copra: [0.1, 6], sugarcane: [0.005, 0.5], bread: [0.001, 5], coffee: [0.5, 30], silver: [500, 4000] };
for (const f of files) {
  const m = f.match(/^(.+)-([A-Z]{2})\.json$/); const slug = m[1], cc = m[2], id = `${slug}-${cc}`;
  const x = JSON.parse(fs.readFileSync(`${dir}/${f}`, "utf8"));
  if (!BAND[slug]) errs.push(`${id}: no plausibility band defined for slug ${slug} — add one deliberately`);
  if (!/^https:\/\//.test(x.url || "") || BLOCK.test(x.url)) errs.push(`${id}: url must be an https publisher page (not an aggregator): ${x.url}`);
  if (!x.src || BLOCK.test(x.src)) errs.push(`${id}: src must name the publishing body`);
  if (!["official", "association"].includes(x.publisherType)) errs.push(`${id}: publisherType must be official|association`);
  if (!x.label || !x.season) errs.push(`${id}: label and season are required`);
  if (!(x.unit in UNIT_KG)) errs.push(`${id}: unit must be one of ${Object.keys(UNIT_KG).join("|")}`);
  else if (x.kgPerUnit !== UNIT_KG[x.unit]) errs.push(`${id}: kgPerUnit must be exactly ${UNIT_KG[x.unit]} for unit ${x.unit}`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(x.date || "") || days(x.date) > 400 || days(x.date) < -2) errs.push(`${id}: date must be within the last 400 days (annual season prices go stale)`);
  if (!fx.rates[x.cur] && x.cur !== "USD") errs.push(`${id}: unknown currency ${x.cur}`);
  if (!(x.value > 0)) errs.push(`${id}: value must be positive`);
  if (x.valueMax != null && !(x.valueMax >= x.value)) errs.push(`${id}: valueMax must be >= value`);
  if (typeof x.quote !== "string" || x.quote.length < 20) errs.push(`${id}: quote (verbatim sentence from the page, 20+ chars) is required`);
  else {
    const subIn = (x.subunit === 100 || x.subunit === 1000) && numIn(x.quote, Math.round(x.value * x.subunit)) && /(قرش|قروش|piastres?|millimes?|مليم)/i.test(x.quote);
    const scaleIn = x.quote_scale === 1000 && x.value >= 1000 && numIn(x.quote, x.value / 1000) && /(ألف|thousand)/i.test(x.quote);
    if (x.subunit != null && x.subunit !== 100 && x.subunit !== 1000) errs.push(`${id}: subunit must be 100 or 1000 when declared`);
    if (x.quote_scale != null && x.quote_scale !== 1000) errs.push(`${id}: quote_scale must be 1000 when declared`);
    if (!numIn(x.quote, x.value) && !subIn && !scaleIn) errs.push(`${id}: the quote does not contain the figure ${x.value}`);
    if (x.valueMax != null && !numIn(x.quote, x.valueMax) && !((x.subunit === 100 || x.subunit === 1000) && numIn(x.quote, Math.round(x.valueMax * x.subunit)))) errs.push(`${id}: the quote does not contain the range figure ${x.valueMax}`);
  }
  if (BAND[slug] && x.kgPerUnit) {
    const perKg = usd(x.value, x.cur) / x.kgPerUnit;
    const [lo, hi] = BAND[slug];
    if (!(perKg >= lo && perKg <= hi)) errs.push(`${id}: ${x.value} ${x.cur}/${x.unit} = ${perKg.toFixed(3)} USD/kg is outside the ${slug} band [${lo}, ${hi}]`);
  }
}
console.log(errs.length ? "FAIL\n" + errs.join("\n") : `OK (${files.length} notices)`); process.exit(errs.length ? 1 : 0);
