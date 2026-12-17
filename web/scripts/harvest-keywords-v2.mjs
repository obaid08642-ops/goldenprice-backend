// Harvester v2 — real Google-autocomplete phrases for ALL catalog assets (164),
// per language x country in the matrix (countries.ts langs + en).
// Extends harvest-keywords.mjs: per-kind intent seeds from each language's own
// kw vocabulary (today / per-gram / ounce / bar / chart), and a country filter
// that drops phrases naming a DIFFERENT country (localized names via Intl).
// Usage (from web/): NODE_USE_ENV_PROXY=1 node scripts/harvest-keywords-v2.mjs [--only=lang-cc,...] [--force] [--pools=google,yahoo,bing]
// Resumable: combos whose file already covers >=150 asset keys are skipped.
// Pools (Phase 2, KW-EXPANSION-SOURCES wiring order #1): google is the default
// and the historical behaviour; yahoo (independent Bing-powered pool) and bing
// (osjson variant — needs a browser UA + market param; the AS/Suggestions
// variant returns empty and is NOT used) are opt-in additions. All three are
// undocumented web-UI endpoints: keep rates human-scale, expect throttling,
// and treat every phrase as a candidate (evidence class: autocomplete).
import fs from "node:fs";
import { CATALOG } from "../../catalog.js";
const root = new URL("..", import.meta.url).pathname;
const countriesSrc = fs.readFileSync(root + "src/data/countries.ts", "utf8");
const COUNTRIES = [...countriesSrc.matchAll(/\{ code: "(\w+)", cur: "(\w+)", langs: \[([^\]]*)\]/g)].map((m) => ({ code: m[1], langs: m[3].split(",").map((s) => s.trim().replace(/"/g, "")).filter(Boolean) }));
const BCP = { zh: "zh-CN", "zh-tw": "zh-TW" };
const args = process.argv.slice(2);
const only = ((args.find((a) => a.startsWith("--only=")) || "").replace("--only=", "")).split(",").filter(Boolean);
const force = args.includes("--force");
const pools = ((args.find((a) => a.startsWith("--pools=")) || "--pools=google").replace("--pools=", "")).split(",").map((s) => s.trim()).filter(Boolean);
const dict = (l) => JSON.parse(fs.readFileSync(`${root}src/i18n/lang/${l}.json`, "utf8"));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function suggest(q, hl, gl) {
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch(`https://suggestqueries.google.com/complete/search?client=firefox&q=${encodeURIComponent(q)}&hl=${hl}&gl=${gl}`, { signal: AbortSignal.timeout(15000) });
      if (r.ok) return (await r.json())[1] || [];
    } catch {}
    await sleep(700 * (i + 1));
  }
  return [];
}
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36";
async function suggestYahoo(q) {
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch(`https://search.yahoo.com/sugg/gossip/gossip-us-ura/?output=sd1&command=${encodeURIComponent(q)}`, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(15000) });
      if (r.ok) { const j = await r.json(); return (j.r || []).map((x) => x.k).filter(Boolean); }
    } catch {}
    await sleep(700 * (i + 1));
  }
  return [];
}
async function suggestBing(q, hl, gl) {
  const market = hl.includes("-") ? hl : `${hl}-${gl.toUpperCase()}`;
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch(`https://api.bing.com/osjson.aspx?query=${encodeURIComponent(q)}&market=${market}`, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(15000) });
      if (r.ok) { const j = await r.json(); return j[1] || []; }
    } catch {}
    await sleep(700 * (i + 1));
  }
  return [];
}
async function suggestAll(q, hl, gl) {
  const out = [];
  if (pools.includes("google")) out.push(...await suggest(q, hl, gl));
  if (pools.includes("yahoo")) out.push(...await suggestYahoo(q));
  if (pools.includes("bing")) out.push(...await suggestBing(q, hl, gl));
  return out;
}
const jobs = [];
for (const c of COUNTRIES) for (const l of new Set([...c.langs, "en"])) if (!only.length || only.includes(`${l}-${c.code.toLowerCase()}`)) jobs.push({ l, cc: c.code });
const CORE = CATALOG.filter((a) => !a.tail), TAIL = CATALOG.filter((a) => a.tail);
let done = 0;
async function run({ l, cc }) {
  const out = `${root}src/data/keywords/${l}-${cc.toLowerCase()}.json`;
  let res = {};
  if (fs.existsSync(out) && !force) { try { res = JSON.parse(fs.readFileSync(out, "utf8")); } catch {} }
  if (!force && Object.keys(res).length >= 150) { done++; return; }
  const d = dict(l), kw = d.kw || {}, hl = (BCP[l] || l).slice(0, 5), gl = cc.toLowerCase();
  let dn; try { dn = new Intl.DisplayNames([BCP[l] || l], { type: "region" }); } catch { dn = null; }
  const mine = dn ? (dn.of(cc) || "").toLowerCase() : "";
  const others = dn ? COUNTRIES.map((c) => (dn.of(c.code) || "").toLowerCase()).filter((n) => n && n.length >= 4 && n !== mine) : [];
  const ti = (d.ui && d.ui.title) || "", pi = kw.price ? ti.toLowerCase().indexOf(kw.price.toLowerCase()) : -1, ai = ti.indexOf("{a}");
  const priceFirst = pi >= 0 && ai >= 0 && pi < ai;
  const harvest = async (a) => {
    const name = (d.assets && d.assets[a.slug]) || a.name;
    const seeds = [];
    if (kw.price) seeds.push(priceFirst ? `${kw.price} ${name}` : `${name} ${kw.price}`);
    if (kw.today) seeds.push(`${name} ${kw.today}`);
    if (a.kind === "precious") {
      if (kw.per_gram) seeds.push(`${name} ${kw.per_gram}`);
      if (kw.ounce) seeds.push(`${name} ${kw.ounce}`);
      if (kw.bar) seeds.push(`${kw.bar} ${name}`);
    }
    if (kw.chart && (a.kind === "crypto" || a.kind === "index" || a.kind === "forex")) seeds.push(`${name} ${kw.chart}`);
    const seen = new Set();
    for (const q of seeds) for (const s of await suggestAll(q, hl, gl)) {
      const t = s.trim(); if (!t || t.toLowerCase() === q.toLowerCase()) continue;
      const low = t.toLowerCase();
      if (others.some((n) => low.includes(n)) && !(mine && low.includes(mine))) continue; // names another country, not ours
      seen.add(t);
    }
    return [...seen].slice(0, 12);
  };
  for (const a of [...CORE, ...TAIL]) {
    if (force || !res[a.slug]?.length) {
      const got = await harvest(a);
      // 0325: suggest pools swallow failures into [], so an outage used
      // to overwrite stored phrases with [] (force) or pin a slug to []
      // forever (!res[slug] is false for []). Empty means "no evidence
      // this run": keep whatever was stored, retry next run.
      if (got.length || !res[a.slug]?.length) res[a.slug] = got;
    }
  }
  if (!Object.values(res).some((a) => Array.isArray(a) && a.length)) { console.log(`SKIP ${l}-${gl}: harvest empty (network?) — existing file kept`); done++; return; }
  fs.writeFileSync(out, JSON.stringify(res, null, 1));
  done++; console.log(`${done}/${jobs.length} ${l}-${gl}`);
}
const queue = [...jobs];
await Promise.all(Array.from({ length: 4 }, async () => { while (queue.length) await run(queue.shift()); }));
console.log("done", done);
