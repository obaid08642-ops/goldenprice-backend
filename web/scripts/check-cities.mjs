// Validates src/data/cities/<CC>.json (city-level prices, phase-2 city-depth stock).
// Same evidence rules as check-datasets: primary-source https URL, verbatim quote
// (>=20 chars) that literally contains the coded value, unit fixed per item, and a
// USD plausibility range per item. Usage (from web/): NODE_USE_ENV_PROXY=1 node scripts/check-cities.mjs
import fs from "node:fs";
const BLOCK = /globalpetrolprices|numbeo|zahabprice|goodreturns|statista|tradingeconomics|wikipedia|quora|reddit|blogspot|medium\.com|facebook|youtube/i;
const SPEC = {
  wheat_flour: ["bag20kg", 5, 20], rice: ["kg", 0.3, 2.5], bread: ["each", 0.08, 1.5],
  beef: ["kg", 2, 30], mutton: ["kg", 4, 30], chicken: ["kg", 0.8, 15], milk: ["litre", 0.3, 4],
  eggs: ["dozen", 0.5, 12], mustard_oil: ["kg", 0.8, 10], banana: ["dozen", 0.25, 4],
  lentils: ["kg", 0.4, 5], potato: ["kg", 0.1, 2.5], onion: ["kg", 0.1, 3.5], tomato: ["kg", 0.15, 5],
  sugar: ["kg", 0.2, 5], garlic: ["kg", 0.8, 8], electricity: ["kwh", 0.02, 0.8],
  petrol: ["litre", 0.4, 3], diesel: ["litre", 0.4, 3], lpg: ["cylinder11.67kg", 5, 35],
};
const fx = process.env.FX_JSON ? JSON.parse(fs.readFileSync(process.env.FX_JSON, "utf8")) : await (await fetch("https://open.er-api.com/v6/latest/USD")).json();
const errs = []; let n = 0, nCities = 0;
for (const f of fs.readdirSync("src/data/cities")) {
  if (!/^[A-Z]{2}\.json$/.test(f)) continue;
  const cc = f.slice(0, 2), e = JSON.parse(fs.readFileSync(`src/data/cities/${f}`, "utf8"));
  const rate = e.cur === "USD" ? 1 : fx.rates[e.cur];
  if (!rate) { errs.push(`${cc}: unknown currency ${e.cur}`); continue; }
  for (const [city, c] of Object.entries(e.cities || {})) {
    nCities++;
    for (const [item, x] of Object.entries(c.items || {})) {
      n++; const sp = SPEC[item]; const id = `${cc}.${city}.${item}`;
      if (!sp) { errs.push(`${id}: unknown item`); continue; }
      if (x.unit !== sp[0]) errs.push(`${id}: unit must be ${sp[0]}`);
      const u = x.value / rate; if (!(u >= sp[1] && u <= sp[2])) errs.push(`${id}: ${x.value} ${e.cur} = ${u.toFixed(2)} USD per ${sp[0]} outside ${sp[1]}-${sp[2]}`);
      if (!/^https:\/\//.test(x.url || "") || BLOCK.test(x.url)) errs.push(`${id}: url must be an official https page`);
      if (typeof x.quote !== "string" || x.quote.length < 20) errs.push(`${id}: quote required (>=20 chars)`);
      else if (!x.quote.includes(String(x.value))) errs.push(`${id}: quote does not contain the coded value ${x.value}`);
      if (!x.src || BLOCK.test(x.src)) errs.push(`${id}: src missing or not primary`);
      const age = (Date.now() - new Date(x.date).getTime()) / 864e5; if (isNaN(age) || age > 550 || age < -2) errs.push(`${id}: date out of range`);
    }
  }
}
console.log(errs.length ? "FAIL\n" + errs.slice(0, 40).join("\n") : `OK (${n} figures, ${nCities} cities)`); process.exit(errs.length ? 1 : 0);
