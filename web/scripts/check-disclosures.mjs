// Validates src/data/disclosures.json: every parallel-market/P2P disclosure
// needs a real body sentence, a named source, an https page, a verbatim
// quote, and a date within 18 months. Disclosures must not smuggle in a
// live parallel figure: body text may not contain a currency-rate-like
// number pattern (digits with a currency code) — historical figures belong
// in the quote with their date, labelled as history in the body.
import fs from "node:fs";
const BLOCK = /globalpetrolprices|numbeo|zahabprice|goodreturns|statista|tradingeconomics|wikipedia|quora|reddit/i;
const d = JSON.parse(fs.readFileSync("src/data/disclosures.json", "utf8"));
const errs = []; const now = Date.now();
const days = (x) => (now - new Date(x).getTime()) / 864e5;
let n = 0;
for (const [cc, kinds] of Object.entries(d)) {
  if (!/^[A-Z]{2}$/.test(cc)) { errs.push(`${cc}: bad country code`); continue; }
  for (const [kind, x] of Object.entries(kinds)) {
    n++; const id = `${cc}.${kind}`;
    if (!["fx", "crypto"].includes(kind)) errs.push(`${id}: kind must be fx|crypto`);
    if (!x.body || x.body.length < 60) errs.push(`${id}: body must be a real disclosure (60+ chars)`);
    if (x.body && /\b\d[\d.,]*\s?(USD|EUR|EGP|LYD|DZD|IQD|IRR|NGN|ARS)\b/.test(x.body)) errs.push(`${id}: body must not carry a live parallel figure`);
    if (!/^https:\/\//.test(x.url || "") || BLOCK.test(x.url)) errs.push(`${id}: url must be an https source page (not an aggregator)`);
    if (!x.src || BLOCK.test(x.src)) errs.push(`${id}: src must name the source body`);
    if (typeof x.quote !== "string" || x.quote.length < 20) errs.push(`${id}: quote (20+ chars) is required`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(x.date || "") || (!x.historical && days(x.date) > 550) || days(x.date) < -2) errs.push(`${id}: date must be within the last 18 months (historical facts declare historical:true)`);
    for (const fig of x.figures || []) {
      // Dated attributed figures (Argentina MEP/CCL): legal securities-derived
      // rates only, quote must contain the figure, freshness 45 days so a
      // stale close never renders as current.
      if (days(x.date) > 45) errs.push(`${id}: figures are stale (>45 days) — refresh or remove them`);
      const forms = [String(fig.value), fig.value.toLocaleString("de-DE", { minimumFractionDigits: 2 })];
      if (!forms.some((f) => (x.quote || "").includes(f))) errs.push(`${id}: quote does not contain figure ${fig.value}`);
      if (!fig.label || !fig.cur) errs.push(`${id}: figure needs label + cur`);
    }
  }
}
console.log(errs.length ? "FAIL\n" + errs.join("\n") : `OK (${n} disclosures)`); process.exit(errs.length ? 1 : 0);
