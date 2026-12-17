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
// 0320: vacuous-pass refusal — a missing/emptied data dir used to pass OK with zero admin notices.
const fx = process.env.FX_JSON ? JSON.parse(fs.readFileSync(process.env.FX_JSON, "utf8")) : await (await fetch("https://open.er-api.com/v6/latest/USD", { signal: AbortSignal.timeout(20000) })).json() // 0310: a hung FX endpoint stalled the build/check until the platform timeout;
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
  const f = [[String(v), frac], [Number(v).toFixed(1), true], [Number(v).toFixed(2), true], [String(v).replace(".", ","), frac], [Number(v).toFixed(2).replace(".", ","), true]];
  if (f.some(([x, d]) => standalone(q, x, d))) return true;
  return grouped(v).some((x) => standalone(q, x, false));
};
const days = (d) => (now - new Date(d).getTime()) / 864e5;
// A regex-shaped but calendar-invalid date ("2026-99-99", "2026-02-30")
// must fail: new Date() yields NaN (every age comparison false, so the
// freshness cap passed) or silently rolls over to a different day.
const validDay = (s) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || ""); if (!m) return false; const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])); return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3]; };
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
  if (!validDay(x.date) || days(x.date) > 400 || days(x.date) < -2) errs.push(`${id}: date must be within the last 400 days (annual season prices go stale)`);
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
if (!files.length) errs.push("no admin notices found (vacuous pass refused)");
console.log(errs.length ? "FAIL\n" + errs.join("\n") : `OK (${files.length} notices)`); process.exit(errs.length ? 1 : 0);
