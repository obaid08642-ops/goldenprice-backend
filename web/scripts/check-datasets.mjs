// Validates src/data/staples.json (food staples) and src/data/construction.json (building materials).
// Usage (from web/): NODE_USE_ENV_PROXY=1 node scripts/check-datasets.mjs
import fs from "node:fs";
const BLOCK = /globalpetrolprices|numbeo|zahabprice|goodreturns|statista|tradingeconomics|wikipedia|quora|reddit|blogspot|medium\.com|facebook|youtube/i;
const SPEC = {
  staples: { sugar: ["kg", 0.2, 5], rice: ["kg", 0.2, 8], wheat_flour: ["kg", 0.15, 6], cooking_oil: ["litre", 0.8, 8], eggs: ["dozen", 0.5, 12], milk: ["litre", 0.3, 4], chicken: ["kg", 1, 15], beef: ["kg", 2, 30], bread: ["loaf", 0.1, 5], tea: ["kg", 1, 60] },
  construction: { cement: ["bag50kg", 1.5, 20], cement_tonne: ["tonne", 30, 400], rebar: ["tonne", 300, 2500], bricks: ["1000pcs", 30, 600], sand: ["m3", 3, 80] },
};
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
// Same printed-form set as check-costs (exact, trailing-zero decimals,
// en/de thousands grouping, comma decimal, space thousands, native
// digits transliterated 1:1) — a quote that never prints the figure in
// any of these forms is not evidence for it. 0430: this containment was
// promised by the error text below ("containing the number") and by
// check-cities' header ("same evidence rules as check-datasets") but
// never actually checked; any 20+ char sentence passed.
const spaceForms = (v) => { const [i, d] = String(v).split("."); if (i.length < 4) return []; const g = i.replace(/\B(?=(\d{3})+(?!\d))/g, " "); return [" ", "\u00a0", "\u202f"].flatMap((sp) => { const b = g.replaceAll(" ", sp); return d ? [`${b}.${d}`, `${b},${d}`] : [b, `${b},0`, `${b}.0`]; }); };
const normDigits = (q) => q.replace(/[\u17e0-\u17e9\u0660-\u0669\u06f0-\u06f9]/g, (c) => String(c.codePointAt(0) % 16 % 10));
const numIn = (q0, v) => { const q = normDigits(q0); const frac = String(v).includes("."); const f = [[String(v), frac], [Number(v).toFixed(1), true], [Number(v).toFixed(2), true], [Number(v).toFixed(3), true], [Number(v).toLocaleString("en"), frac], [String(v).replace(".", ","), frac]]; if (v >= 1000) f.push([v.toLocaleString("de-DE"), frac], [v.toLocaleString("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2 }), true]); return f.some(([x, d]) => standalone(q, x, d)) || spaceForms(v).some((x) => standalone(q, x, frac || /[.,]0$/.test(x))); };
const validDay = (s) => {
  if (typeof s !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
};
const fx = process.env.FX_JSON ? JSON.parse(fs.readFileSync(process.env.FX_JSON, "utf8")) : await (await fetch("https://open.er-api.com/v6/latest/USD", { signal: AbortSignal.timeout(20000) })).json() // 0310: a hung FX endpoint stalled the build/check until the platform timeout;
const errs = []; let n = 0;
for (const kind of ["staples", "construction"]) {
  const data = {};
  for (const f of fs.readdirSync(`src/data/${kind}`)) if (/^[A-Z]{2}\.json$/.test(f)) data[f.slice(0, 2)] = JSON.parse(fs.readFileSync(`src/data/${kind}/${f}`, "utf8"));
  let kindN = 0;
  for (const [cc, e0] of Object.entries(data)) { const e = e0 && typeof e0 === "object" ? e0 : {};
    if (!/^[A-Z]{2}$/.test(cc)) { errs.push(`${kind}.${cc}: bad country code`); continue; }
    const rate = e.cur === "USD" ? 1 : fx.rates[e.cur]; if (!rate) { errs.push(`${kind}.${cc}: unknown currency ${e.cur}`); continue; }
    for (const [item, x0] of Object.entries(e.items && typeof e.items === "object" ? e.items : {})) {
      const x = x0 && typeof x0 === "object" ? x0 : {};
      n++; kindN++; const sp = SPEC[kind][item]; const id = `${kind}.${cc}.${item}`;
      if (!sp) { errs.push(`${id}: unknown item (allowed: ${Object.keys(SPEC[kind]).join(", ")})`); continue; }
      if (x.unit !== sp[0]) errs.push(`${id}: unit must be ${sp[0]}`);
      if (typeof x.value !== "number" || !Number.isFinite(x.value)) errs.push(`${id}: value must be a finite number`);
      const u = x.value / rate; if (!(u >= sp[1] && u <= sp[2])) errs.push(`${id}: ${x.value} ${e.cur} = ${u.toFixed(2)} USD per ${sp[0]} is outside ${sp[1]}-${sp[2]}`);
      if (!/^https:\/\//.test(x.url || "") || BLOCK.test(x.url)) errs.push(`${id}: url must be an official https page`);
      if (typeof x.quote !== "string" || x.quote.length < 20) errs.push(`${id}: quote (verbatim sentence from the page containing the number) is required`);
      else if (typeof x.value === "number" && Number.isFinite(x.value) && !numIn(x.quote, x.value)) errs.push(`${id}: quote does not contain the coded value ${x.value} as a standalone number`);
      if (!x.src || BLOCK.test(x.src)) errs.push(`${id}: src missing or not primary`);
      const age = (Date.now() - Date.parse(x.date)) / 864e5; if (!validDay(x.date) || age > 550 || age < -2) errs.push(`${id}: date must be a calendar-valid YYYY-MM-DD within the last 18 months`);
    }
  }
  if (!kindN) errs.push(`${kind}: no figures found (vacuous pass refused)`);
}
console.log(errs.length ? "FAIL\n" + errs.join("\n") : `OK (${n} figures)`); process.exit(errs.length ? 1 : 0);
