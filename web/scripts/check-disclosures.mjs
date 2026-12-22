// Validates src/data/disclosures.json: every parallel-market/P2P disclosure
// needs a real body sentence, a named source, an https page, a verbatim
// quote, and a date within 18 months. Disclosures must not smuggle in a
// live parallel figure: body text may not contain a currency-rate-like
// number pattern (digits with a currency code) — historical figures belong
// in the quote with their date, labelled as history in the body.
import fs from "node:fs";
const BLOCK = /globalpetrolprices|numbeo|zahabprice|goodreturns|statista|tradingeconomics|wikipedia|quora|reddit/i;
let d; try { d = JSON.parse(fs.readFileSync("src/data/disclosures.json", "utf8")); }
catch { console.log("FAIL\ndisclosures.json is not readable valid JSON"); process.exit(1); }
const isObj = (v) => !!v && typeof v === "object" && !Array.isArray(v);
const isStr = (v, min = 1) => typeof v === "string" && v.trim().length >= min;
const errs = []; const now = Date.now();
const days = (x) => (now - new Date(x).getTime()) / 864e5;
// A regex-shaped but calendar-invalid date ("2026-99-99", "2026-02-30")
// must fail: new Date() yields NaN (every age comparison false, so the
// freshness cap passed) or silently rolls over to a different day.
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
const validDay = (s) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || ""); if (!m) return false; const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])); return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3]; };
let n = 0;
for (const [cc, kinds] of Object.entries(isObj(d) ? d : {})) {
  if (!/^[A-Z]{2}$/.test(cc)) { errs.push(`${cc}: bad country code`); continue; }
  for (const [kind, x0] of Object.entries(isObj(kinds) ? kinds : {})) { const x = isObj(x0) ? x0 : {};
    n++; const id = `${cc}.${kind}`;
    if (!["fx", "crypto"].includes(kind)) errs.push(`${id}: kind must be fx|crypto`);
    if (!isStr(x.body, 60)) errs.push(`${id}: body must be a real disclosure (60+ chars)`);
    if (isStr(x.body) && /\b\d[\d.,]*\s?(USD|EUR|EGP|LYD|DZD|IQD|IRR|NGN|ARS)\b/i.test(x.body)) errs.push(`${id}: body must not carry a live parallel figure`);
    let urlOk = false; try { if (typeof x.url !== "string") throw 0; const u = new URL(x.url); urlOk = u.protocol === "https:" && !!u.hostname && !/\s/.test(x.url); } catch {}
    if (!urlOk || BLOCK.test(x.url)) errs.push(`${id}: url must be an https source page (not an aggregator)`);
    if (!isStr(x.src) || BLOCK.test(x.src)) errs.push(`${id}: src must name the source body`);
    if (!isStr(x.quote, 20)) errs.push(`${id}: quote (20+ chars) is required`);
    if (!validDay(x.date) || (x.historical !== true && days(x.date) > 550) || days(x.date) < -2) errs.push(`${id}: date must be within the last 18 months (historical facts declare historical:true)`);
    if (x.figures !== undefined && !Array.isArray(x.figures)) errs.push(`${id}: figures must be an array`);
    for (const fig0 of Array.isArray(x.figures) ? x.figures : []) { const fig = isObj(fig0) ? fig0 : {};
      // Dated attributed figures (Argentina MEP/CCL): legal securities-derived
      // rates only, quote must contain the figure, freshness 45 days so a
      // stale close never renders as current.
      if (days(x.date) > 45) errs.push(`${id}: figures are stale (>45 days) — refresh or remove them`);
      if (typeof fig.value !== "number" || !Number.isFinite(fig.value)) { errs.push(`${id}: figure value must be a finite number`); continue; }
      const forms = [[String(fig.value), String(fig.value).includes(".")], [fig.value.toLocaleString("de-DE", { minimumFractionDigits: 2 }), true]];
      if (!forms.some(([f, d]) => standalone(typeof x.quote === "string" ? x.quote : "", f, d))) errs.push(`${id}: quote does not contain figure ${fig.value} as a standalone number`);
      if (!isStr(fig.label) || !isStr(fig.cur)) errs.push(`${id}: figure needs label + cur`);
    }
  }
}
if (!n) errs.push("no disclosures found (vacuous pass refused)"); // 0320: an emptied {} passed OK
console.log(errs.length ? "FAIL\n" + errs.join("\n") : `OK (${n} disclosures)`); process.exit(errs.length ? 1 : 0);
