// Usage: node scripts/check-retail.mjs <CC> [<CC> ...]   (run from web/)
import fs from "node:fs";
let bad = 0;
const num = (v, lo, hi) => v === null || (typeof v === "number" && Number.isFinite(v) && v >= lo && v <= hi);
const validDay = (s) => {
  if (typeof s !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
};
// A source URL must be a real string whose host parses and is dotted;
// spaces are allowed in the path (real tariff PDFs carry them) but never
// in the host. Arrays/objects used to pass by implicit string coercion.
const validUrl = (u) => {
  if (typeof u !== "string") return false;
  const m = /^https?:\/\/([^/?#\s]+)/.exec(u);
  return !!m && m[1].includes(".");
};
const ccs = process.argv.slice(2);
if (!ccs.length) { console.log("FAIL: no country codes given (vacuous pass refused)"); process.exit(1); }
for (const cc of ccs) {
  if (!/^[A-Z]{2}$/.test(cc)) { console.log(`${cc}: FAIL\n  country code must be two uppercase letters`); bad++; continue; }
  const errs = []; let d;
  try { d = JSON.parse(fs.readFileSync(`src/data/retail/${cc}.json`, "utf8")); } catch (e) { console.log(`${cc}: INVALID JSON ${e.message}`); bad++; continue; }
  if (!d || typeof d !== "object" || Array.isArray(d)) { console.log(`${cc}: FAIL\n  top level must be an object`); bad++; continue; }
  if (d.country !== cc) errs.push("country code mismatch");
  if (![1, 2].includes(d.tier)) errs.push("tier must be 1 or 2");
  if (!validDay(d.verifiedAt)) errs.push("verifiedAt must be a calendar-valid YYYY-MM-DD date");
  else if ((Date.now() - Date.parse(d.verifiedAt)) / 864e5 < -2) errs.push(`verifiedAt ${d.verifiedAt} is in the future`);
  if (!["low", "medium", "high"].includes(d.confidence)) errs.push("confidence low|medium|high");
  if (!Array.isArray(d.sources) || d.sources.length < (d.tier === 1 ? 3 : 1)) errs.push(`need >= ${d.tier === 1 ? 3 : 1} sources`);
  else d.sources.forEach((s0, i) => { const s = s0 && typeof s0 === "object" && !Array.isArray(s0) ? s0 : {}; if (d.confidence !== "low" && (typeof s.quote !== "string" || s.quote.trim().length < 20)) errs.push(`sources[${i}].quote (verbatim sentence read on the page, 20+ chars) is required unless confidence is low`); if (!validUrl(s.url)) errs.push(`sources[${i}].url`); if (typeof s.what !== "string" || !s.what.trim()) errs.push(`sources[${i}].what`); });
  for (const m of ["gold", "silver"]) {
    const g = d[m]; if (!g || typeof g !== "object" || Array.isArray(g)) { errs.push(`missing ${m} object`); continue; }
    for (const k of ["vatJewelryPct", "vatBullionPct", "importDutyPct"]) if (!(k in g) || !num(g[k], 0, 40)) errs.push(`${m}.${k} must be number 0-40 or null`);
    for (const k of ["makingPct", "usedGoldDiscountPct"]) {
      const v = g[k]; if (v === undefined) { errs.push(`${m}.${k} missing (use null)`); continue; }
      if (v !== null && (typeof v !== "object" || Array.isArray(v))) errs.push(`${m}.${k} must be an object or null`);
      else if (v !== null) { for (const f of ["typical", "min", "max"]) if (f in v && !num(v[f], 0, k === "makingPct" ? 35 : 60)) errs.push(`${m}.${k}.${f} out of range`); if (typeof v.typical !== "number") errs.push(`${m}.${k}.typical required`); if (typeof v.min === "number" && typeof v.max === "number" && v.min > v.max) errs.push(`${m}.${k}.min > max`); if (typeof v.typical === "number" && typeof v.min === "number" && v.typical < v.min) errs.push(`${m}.${k}.typical < min`); if (typeof v.typical === "number" && typeof v.max === "number" && v.typical > v.max) errs.push(`${m}.${k}.typical > max`); }
    }
    if (!g.barPremiumPct || typeof g.barPremiumPct !== "object" || Array.isArray(g.barPremiumPct)) errs.push(`${m}.barPremiumPct must be an object (may be empty)`);
    else {
      const entries = Object.entries(g.barPremiumPct).sort((a, b) => parseFloat(a[0]) - parseFloat(b[0]));
      for (const [k, v] of entries) {
        if (!/^\d+(\.\d+)?g$/.test(k)) errs.push(`${m}.barPremiumPct key ${k}`);
        const cap = m === "silver" ? 90 : 60; // evidenced small silver bars reach 60-80% (wave1 EG/IN/TR)
        if (typeof v !== "number" || v < -2 || v > cap) errs.push(`${m}.barPremiumPct.${k} out of range`);
        // Plausibility bands: small bars carry the highest premium; a
        // large bar above 25% or a sub-gram bar below 0% is a data error.
        const gr = parseFloat(k);
        const bigCap = m === "silver" ? (gr >= 1000 ? 45 : 65) : 30;
        if (typeof v === "number" && gr >= 100 && v > bigCap) errs.push(`${m}.barPremiumPct.${k} implausible for >=100g`);
        if (typeof v === "number" && gr < 1 && v < 0) errs.push(`${m}.barPremiumPct.${k} implausible for <1g`);
      }
      // Monotonic shape: premium % must not rise with size (0.5pt
      // tolerance for seller rounding / mixed SKU brands).
      for (let i = 1; i < entries.length; i++) {
        if (entries[i][1] > entries[i - 1][1] + 0.5) errs.push(`${m}.barPremiumPct rises with size: ${entries[i - 1][0]}=${entries[i - 1][1]} -> ${entries[i][0]}=${entries[i][1]}`);
      }
      // Evidence + freshness: a coded ladder needs a sourced basis and
      // re-verification within 120 days (factors drift with tax/margin).
      if (entries.length >= 3) {
        if (!Array.isArray(d.sources) || !d.sources.some((x) => x && typeof x === "object" && validUrl(x.url) && typeof x.what === "string" && x.what.trim())) errs.push(`${m}.barPremiumPct ladder lacks sourced evidence`);
        const age = (Date.now() - Date.parse(d.verifiedAt)) / 864e5;
        if (!(age >= -1 && age <= 120)) errs.push(`${m}.barPremiumPct ladder stale: verifiedAt ${d.verifiedAt} (>120d)`);
      }
    }
    if (g.barBuybackDiscountPct !== null && g.barBuybackDiscountPct !== undefined && (typeof g.barBuybackDiscountPct !== "object" || Array.isArray(g.barBuybackDiscountPct) || typeof g.barBuybackDiscountPct.typical !== "number" || !num(g.barBuybackDiscountPct.typical, 0, 40))) errs.push(`${m}.barBuybackDiscountPct.typical`);
  }
  if (typeof d.notes !== "string" || d.notes.length > 400) errs.push("notes string <= 400 chars");
  console.log(errs.length ? `${cc}: FAIL\n  ` + errs.join("\n  ") : `${cc}: OK`); if (errs.length) bad++;
}
process.exit(bad ? 1 : 0);
