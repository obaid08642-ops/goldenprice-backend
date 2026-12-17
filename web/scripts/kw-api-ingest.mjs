// Keyword API ingestion pipeline (Master Plan Phase 2, section 2.2/2.8).
// Prepared 2026-12-06 from gp-growth/KW-EXPANSION-SOURCES-2026-12-06.md
// (every source verdict there is tied to the vendor's official docs).
//
// What it does: takes candidate phrases from the keyword-mastery records
// (src/data/kw2/records/*.json, non-DENIED only) and enriches them with the
// evidence only official APIs can give — real impression/query data (Bing,
// Search Console), modelled volume ranges (Google Ads), real monthly volumes
// for Korea (Naver) — plus Gemini candidate classification (NEVER evidence).
// Output is a JSONL staging file per source under --out (default
// ./kw-api-out/); nothing is written into src/data by this script. Promotion
// from staging into the keyword model is a reviewed step, by design.
//
// No keys exist yet (owner account steps: gp-growth/FREE-API-GUIDE-AR.md).
// With no env configured the script reports each source as SKIP with the
// exact missing variables and exits 0 — it invents no data, ever.
//
// Usage (from web/):
//   node scripts/kw-api-ingest.mjs --list                 # readiness + counts
//   node scripts/kw-api-ingest.mjs --source=bing --slugs=gold --langs=en,ar --limit=200
//   node scripts/kw-api-ingest.mjs --source=gemini --slugs=nickel --limit=50
// Config is env-only (see kw-api.env.example). Keys live in the owner's
// vault / local environment — never in this repo.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

const root = path.dirname(new URL(import.meta.url).pathname) + "/..";
const args = process.argv.slice(2);
const arg = (k, d) => { const a = args.find((x) => x.startsWith(`--${k}=`)); return a ? a.split("=").slice(1).join("=") : d; };
const listOnly = args.includes("--list");
const onlySource = arg("source", "");
const onlySlugs = arg("slugs", "").split(",").filter(Boolean);
const onlyLangs = arg("langs", "").split(",").filter(Boolean);
const limit = Number(arg("limit", "200"));
// 0325: --limit=abc made limit NaN, every slice(0, NaN) empty, and the
// run still printed DONE with 0 rows (vacuous success). Fail loud.
if (!Number.isInteger(limit) || limit <= 0) { console.error(`kw-api-ingest: --limit must be a positive integer, got "${arg("limit", "200")}"`); process.exit(2); }
const outDir = arg("out", path.join(root, "..", "kw-api-out"));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// 0325: no adapter fetch had a timeout — one hung upstream stalled the
// whole ingestion run forever (harvest scripts already bound theirs).
const fetchT = (url, init = {}) => fetch(url, { ...init, signal: AbortSignal.timeout(30000) });
const today = new Date().toISOString().slice(0, 10);

// ---------- candidates from the mastery records ----------
function candidates() {
  const dir = path.join(root, "src/data/kw2/records");
  const out = [];
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith(".json")).sort()) {
    const rec = JSON.parse(fs.readFileSync(path.join(dir, f), "utf8"));
    if (onlySlugs.length && !onlySlugs.includes(rec.slug)) continue;
    for (const p of rec.phrases ?? []) {
      if (String(p.satisfiable_by ?? "").startsWith("DENIED")) continue;
      if (onlyLangs.length && !onlyLangs.includes(p.lang)) continue;
      out.push({ slug: rec.slug, phrase: p.text, lang: p.lang, markets: p.markets ?? [], intent: p.intent });
    }
  }
  return out;
}

// ---------- source registry (mirrors docs/seo/phase-2/KEYWORD_SOURCE_REGISTRY.json) ----------
const SOURCES = {
  bing: {
    label: "Bing Webmaster Tools API — GetKeywordStats / GetRelatedKeywords",
    env: ["BING_WM_API_KEY"],
    evidence: "observed search query (Bing market demand)",
    note: "Real impression history by country/language. First wire in the adopted stack.",
  },
  "google-ads": {
    label: "Google Ads API — KeywordPlanIdeaService.GenerateHistoricalMetrics",
    env: ["GOOGLE_ADS_ACCESS_TOKEN", "GOOGLE_ADS_CUSTOMER_ID"],
    evidence: "keyword-tool estimate (modelled, rounded/ranged for non-spending accounts)",
    note: "Access token is minted by the owner's OAuth flow against a brand-verified Google Cloud project at Basic access (developer tokens were sunset 2026-09-09). Endpoint constant below must be smoke-verified on first activation — the operation semantics are in the annex.",
  },
  gsc: {
    label: "Google Search Console API — searchanalytics.query",
    env: ["GSC_ACCESS_TOKEN", "GSC_SITE_URL"],
    evidence: "observed search query (real clicks/impressions for our own pages)",
    note: "Yield is ~0 until indexation grows; wired early on purpose.",
  },
  gemini: {
    label: "Gemini API (free tier) — candidate classification ONLY",
    env: ["GEMINI_API_KEY"],
    evidence: "machine-generated candidate awaiting validation",
    note: "Output is candidate metadata (intent/language hygiene). It is never demand evidence and must never validate a phrase.",
  },
  naver: {
    label: "Naver Search Ad API — RelKwdStat (/keywordstool), Korea only",
    env: ["NAVER_CUSTOMER_ID", "NAVER_API_KEY", "NAVER_SECRET_KEY"],
    evidence: "keyword-tool estimate (previous-month actual counts, PC/mobile)",
    note: "Signed requests (HMAC-SHA256). Volumes under 10 searches are floored to '<10' by Naver.",
  },
};
const missing = (id) => SOURCES[id].env.filter((v) => !process.env[v]);

// ---------- adapters ----------
async function bing(cands, emit) {
  const key = process.env.BING_WM_API_KEY;
  const base = "https://ssl.bing.com/webmaster/api.svc/json";
  let n = 0;
  for (const c of cands.slice(0, limit)) {
    const q = encodeURIComponent(c.phrase);
    const stats = await (await fetchT(`${base}/GetKeywordStats?q=${q}&country=${(c.markets[0] ?? "").toLowerCase()}&language=${c.lang}&apikey=${key}`)).json().catch(() => null);
    emit({ ...c, source: "bing-webmaster-api", evidence_class: SOURCES.bing.evidence, raw: stats?.d ?? null, volume_kind: "impressions" });
    if (++n % 20 === 0) await sleep(250);
  }
}

const GOOGLE_ADS_ENDPOINT = "https://googleads.googleapis.com/v18/customers/{customerId}/keywordPlanIdeas:generateHistoricalMetrics"; // smoke-verify on first activation
async function googleAds(cands, emit) {
  const token = process.env.GOOGLE_ADS_ACCESS_TOKEN, customer = process.env.GOOGLE_ADS_CUSTOMER_ID;
  const byLang = new Map();
  for (const c of cands.slice(0, limit)) { const k = c.lang; if (!byLang.has(k)) byLang.set(k, []); byLang.get(k).push(c); }
  for (const [, group] of byLang) {
    const body = { keywords: group.map((g) => g.phrase), keywordPlanNetwork: "GOOGLE_SEARCH_AND_PARTNERS" };
    const r = await fetchT(GOOGLE_ADS_ENDPOINT.replace("{customerId}", customer), {
      method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify(body),
    });
    const j = await r.json().catch(() => null);
    for (const g of group) emit({ ...g, source: "google-ads-keyword-plan", evidence_class: SOURCES["google-ads"].evidence, raw: j?.results?.find((x) => x.text === g.phrase)?.keywordMetrics ?? null, volume_kind: "modelled-range" });
    await sleep(250);
  }
}

async function gsc(cands, emit) {
  const token = process.env.GSC_ACCESS_TOKEN, site = process.env.GSC_SITE_URL;
  const end = new Date(), start = new Date(Date.now() - 90 * 864e5);
  const body = { startDate: start.toISOString().slice(0, 10), endDate: end.toISOString().slice(0, 10), dimensions: ["query", "country"], rowLimit: 25000 };
  const r = await fetchT(`https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(site)}/searchAnalytics/query`, {
    method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify(body),
  });
  const j = await r.json().catch(() => ({ rows: [] }));
  const wanted = new Set(cands.map((c) => c.phrase.toLowerCase()));
  for (const row of j.rows ?? []) {
    const [query, country] = row.keys;
    if (!wanted.has(String(query).toLowerCase())) continue;
    emit({ slug: null, phrase: query, lang: null, markets: [String(country).toUpperCase()], source: "google-search-console", evidence_class: SOURCES.gsc.evidence, volume: row.impressions, clicks: row.clicks, position: row.position, volume_kind: "impressions" });
  }
}

async function gemini(cands, emit) {
  const key = process.env.GEMINI_API_KEY, model = process.env.GEMINI_MODEL || "gemini-flash-latest"; // confirm the current free-tier model name in AI Studio at activation
  const batch = cands.slice(0, limit);
  const prompt = "Classify each keyword phrase: return a JSON array with {phrase, intent} where intent is one of F1 current price, F2 live price, F3 per-unit price, F7 chart/history, F8 conversion, F10 bare head, OTHER. Phrases:\n" + batch.map((c) => c.phrase).join("\n");
  const r = await fetchT(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method: "POST", headers: { "x-goog-api-key": key, "Content-Type": "application/json" },
    body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] }),
  });
  const j = await r.json().catch(() => null);
  const text = j?.candidates?.[0]?.content?.parts?.map((p) => p.text).join("") ?? "";
  emit({ source: "gemini-classification", evidence_class: SOURCES.gemini.evidence, raw: text.slice(0, 20000), batch_size: batch.length, volume_kind: null });
}

async function naver(cands, emit) {
  const customer = process.env.NAVER_CUSTOMER_ID, apiKey = process.env.NAVER_API_KEY, secret = process.env.NAVER_SECRET_KEY;
  const kr = cands.filter((c) => c.lang === "ko" || (c.markets ?? []).includes("KR")).slice(0, limit);
  for (let i = 0; i < kr.length; i += 5) {
    const group = kr.slice(i, i + 5);
    const uri = "/keywordstool";
    const ts = String(Date.now());
    const sig = crypto.createHmac("sha256", secret).update(`${ts}.GET.${uri}`).digest("base64");
    const url = `https://api.searchad.naver.com${uri}?hintKeywords=${encodeURIComponent(group.map((g) => g.phrase.replace(/\s/g, "")).join(","))}&showDetail=1`;
    const r = await fetchT(url, { headers: { "X-Timestamp": ts, "X-API-KEY": apiKey, "X-Customer": customer, "X-Signature": sig } });
    const j = await r.json().catch(() => null);
    for (const g of group) {
      const hit = (j?.keywordList ?? []).find((k) => String(k.relKeyword).replace(/\s/g, "") === g.phrase.replace(/\s/g, ""));
      emit({ ...g, source: "naver-relkwdstat", evidence_class: SOURCES.naver.evidence, volume: hit ? { pc: hit.monthlyPcQcCnt, mobile: hit.monthlyMobileQcCnt, competition: hit.compIdx } : null, volume_kind: "actual-monthly" });
    }
    await sleep(250);
  }
}
const ADAPTERS = { bing, "google-ads": googleAds, gsc, gemini, naver };

// ---------- main ----------
const cands = candidates();
if (listOnly) {
  console.log(`candidates: ${cands.length} (records, non-DENIED${onlySlugs.length ? `, slugs=${onlySlugs}` : ""}${onlyLangs.length ? `, langs=${onlyLangs}` : ""})`);
  for (const [id, s] of Object.entries(SOURCES)) {
    const miss = missing(id);
    console.log(`${id.padEnd(11)} ${miss.length ? `NOT READY — missing env: ${miss.join(", ")}` : "READY"} — ${s.label}`);
  }
  console.log("Owner steps for every key: gp-growth/FREE-API-GUIDE-AR.md (Arabic, step-by-step).");
  process.exit(0);
}
// 0325: a typo'd --source matched nothing and exited 0 silently.
if (onlySource && !SOURCES[onlySource]) { console.error(`kw-api-ingest: unknown --source "${onlySource}" (known: ${Object.keys(SOURCES).join(", ")})`); process.exit(2); }
fs.mkdirSync(outDir, { recursive: true });
let failed = 0;
for (const id of Object.keys(SOURCES)) {
  if (onlySource && onlySource !== id) continue;
  const miss = missing(id);
  if (miss.length) { console.log(`SKIP ${id}: missing env ${miss.join(", ")} — see FREE-API-GUIDE-AR.md`); continue; }
  const file = path.join(outDir, `${id}-${today}.jsonl`);
  const lines = [];
  const emit = (row) => lines.push(JSON.stringify({ ...row, collected_at: today }));
  // 0325: one adapter throwing (network/timeout) used to abort the run
  // and lose every later source; isolate per source, keep partial rows
  // already emitted, and exit non-zero at the end if any source failed.
  try {
    await ADAPTERS[id](cands, emit);
    fs.writeFileSync(file, lines.join("\n") + (lines.length ? "\n" : ""));
    console.log(`DONE ${id}: ${lines.length} rows -> ${file}`);
  } catch (e) {
    failed++;
    if (lines.length) fs.writeFileSync(file, lines.join("\n") + "\n");
    console.error(`FAIL ${id}: ${e?.message || e} (${lines.length} partial rows ${lines.length ? `kept in ${file}` : "discarded"})`);
  }
}
if (failed) process.exit(1);
