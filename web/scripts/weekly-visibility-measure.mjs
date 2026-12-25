// Weekly visibility measurement — indexing, AI citation, brand mention.
//
// One instrument for the three numbers the growth plan is judged by:
//   1. Indexing  — live sitemap URL counts (both hosts) + Bing Webmaster
//      InIndex / feeds / query stats when BING_WM_API_KEY is in the env.
//   2. Citation  — the fixed 15-prompt AI panel (AI-VISIBILITY-PANEL.md),
//      entered by hand in a uniform JSON file; this tool validates and
//      summarises it, it does NOT query the AI engines (no API exists
//      that returns "who did engine X cite" — see the runbook).
//   3. Mention   — inbound links / referring domains / brand mentions,
//      also manual input (no free API measures these honestly).
//
// Honesty contract (the whole point of this file):
//   Every metric carries status "measured" | "unrun" | "blocker".
//   unrun/blocker metrics have value null and render as "unrun"/"blocker"
//   with the reason — NEVER as 0. A measured 0 (e.g. 0 citations in 72
//   run cells) is a finding; an unrun cell is not. Deltas are computed
//   only when both sides are measured, else null ("n/a").
//
// Zero new dependencies: Node >= 18 built-in fetch only.
//
// Usage:
//   node web/scripts/weekly-visibility-measure.mjs [--format=md|json]
//   node web/scripts/weekly-visibility-measure.mjs --panel=reading.json
//   node web/scripts/weekly-visibility-measure.mjs --panel-template > reading.json
//   node web/scripts/weekly-visibility-measure.mjs --panel=reading.json \
//        --ledger=docs/seo/weekly-visibility-readings.json --append-ledger
//   BING_WM_API_KEY=... node web/scripts/weekly-visibility-measure.mjs
//
// Flags: --date=YYYY-MM-DD --out=FILE --skip-sitemap --skip-bing
//        --apex-base=URL --world-base=URL --timeout-ms=N --strict
//        (--strict exits 2 when any metric is blocker/unrun; default 0,
//         because a blocker is data, not a crash. Invalid input exits 1.)
//
// Runbook: docs/seo/weekly-visibility-measurement.md
// Tests:   node web/scripts/weekly-visibility-measure.test.mjs
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { pathToFileURL } from "node:url";

// ---------------------------------------------------------------- hosts
export const HOSTS = [
  { id: "apex", base: "https://radarprice.org" },
  { id: "world", base: "https://world.radarprice.org" },
];

// ------------------------------------------------- documented zero line
// Recorded baseline this tool compares against. Sources:
// - Panel: AI-VISIBILITY-PANEL.md third formal reading, 2026-12-24:
//   cited 0/72 run cells, named 0/10 "best website" cells.
// - Bing indexed share: coordinator baseline 2026-12-24/25, approximate
//   (apex ~21.5%, world ~0.95% of sitemap URLs in Bing's index).
// - Sitemap sizes: live-marker verification 2026-12-25 (19,810 + 13,240).
// - Inbound links: zero at baseline (no inbound/brand mentions found).
// referringDomains baseline is null, not 0: it was not separately
// measured, and this tool does not invent a number by implication.
export const BASELINE = {
  date: "2026-12-24",
  panel: { cited: 0, run: 72, named: 0, namedRun: 10 },
  bingIndexedPct: { apex: 21.5, world: 0.95, approximate: true },
  sitemapUrls: { apex: 19810, world: 13240, date: "2026-12-25" },
  inboundLinks: 0,
  referringDomains: null,
};

// ------------------------------------------------------------ panel grid
// Fixed prompt x engine grid from AI-VISIBILITY-PANEL.md §2 (102 cells).
export const ENGINES = [
  "ChatGPT", "Perplexity", "AI Overviews", "Gemini",
  "Copilot", "Claude", "Grok", "AI Mode",
];
const ALL8 = ENGINES;
const NO_AIMODE = ENGINES.filter((e) => e !== "AI Mode");
export const PROMPT_ENGINES = {
  1: ALL8, 2: ALL8, 3: ALL8, 4: ALL8, 5: ALL8, 6: ALL8,
  7: ["ChatGPT", "Perplexity", "AI Overviews", "Claude", "Grok", "AI Mode"],
  8: NO_AIMODE, 9: NO_AIMODE, 10: NO_AIMODE,
  11: ["ChatGPT", "Perplexity", "AI Overviews", "Claude", "Grok"],
  12: NO_AIMODE,
  13: ["ChatGPT", "Perplexity", "AI Overviews", "Claude", "Grok"],
  14: ["ChatGPT", "Perplexity", "AI Overviews", "Claude", "Grok"],
  15: ["ChatGPT", "Perplexity", "AI Overviews", "Claude", "Grok"],
};
export const NAMED_PROMPTS = [6, 12]; // "best website" — Named? applies
export const PRICE_CHECKS = ["correct", "stale", "wrong", "no price"];

// --------------------------------------------------------- metric shape
export const measured = (value, extra = {}) => ({ status: "measured", value, ...extra });
export const unrun = (reason, extra = {}) => ({ status: "unrun", value: null, reason, ...extra });
export const blocker = (reason, extra = {}) => ({ status: "blocker", value: null, reason, ...extra });

// ------------------------------------------------------------- sitemaps
const decodeXml = (s) =>
  s.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
   .replace(/&quot;/g, '"').replace(/&apos;/g, "'");

// Parse a sitemap document. kind: "index" (children in locs),
// "urlset" (page URLs in locs), or "unknown" (not a sitemap we trust).
export function parseSitemap(xml) {
  if (typeof xml !== "string" || !xml.includes("<")) return { kind: "unknown", locs: [] };
  const locs = [...xml.matchAll(/<loc>\s*([^<]+?)\s*<\/loc>/g)].map((m) => decodeXml(m[1].trim()));
  if (/<sitemapindex[\s>]/.test(xml)) return { kind: "index", locs };
  if (/<urlset[\s>]/.test(xml)) return { kind: "urlset", locs };
  return { kind: "unknown", locs: [] };
}

async function fetchText(fetchImpl, url, timeoutMs) {
  const res = await fetchImpl(url, {
    headers: { "user-agent": "radarprice-weekly-visibility-measure/1.0" },
    signal: AbortSignal.timeout(timeoutMs),
    redirect: "follow",
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return res.text();
}

// Count live sitemap URLs for one host. Any child failure makes the
// total a blocker (partial count kept for diagnosis, never reported
// as the total). sitemap-langs.json totalUrls is a cross-check only.
export async function measureSitemap(host, { fetchImpl = fetch, timeoutMs = 30000, maxChildren = 200 } = {}) {
  const indexUrl = `${host.base}/sitemap.xml`;
  let indexXml;
  try {
    indexXml = await fetchText(fetchImpl, indexUrl, timeoutMs);
  } catch (e) {
    return blocker(`sitemap fetch failed: ${e.message}`, { indexUrl });
  }
  const parsed = parseSitemap(indexXml);
  if (parsed.kind === "unknown") {
    return blocker(`sitemap at ${indexUrl} is neither sitemapindex nor urlset`, { indexUrl });
  }
  let total = 0;
  const children = [];
  if (parsed.kind === "urlset") {
    total = parsed.locs.length;
    children.push({ url: indexUrl, urls: total });
  } else {
    if (parsed.locs.length > maxChildren) {
      return blocker(`sitemap index lists ${parsed.locs.length} children, cap is ${maxChildren}`, { indexUrl });
    }
    const failures = [];
    for (const childUrl of parsed.locs) {
      try {
        const child = parseSitemap(await fetchText(fetchImpl, childUrl, timeoutMs));
        if (child.kind !== "urlset") throw new Error(`child is ${child.kind}, expected urlset`);
        children.push({ url: childUrl, urls: child.locs.length });
        total += child.locs.length;
      } catch (e) {
        failures.push(`${childUrl}: ${e.message}`);
      }
    }
    if (failures.length) {
      return blocker(`sitemap child fetch failed (${failures.length}/${parsed.locs.length})`, {
        indexUrl, partialUrls: total, children, failures,
      });
    }
  }
  // Cross-check against the site's own declared count; a mismatch is
  // reported, not hidden, but does not invalidate the counted total.
  let declaredTotalUrls = null;
  let crossCheck = "unavailable";
  try {
    const langs = JSON.parse(await fetchText(fetchImpl, `${host.base}/sitemap-langs.json`, timeoutMs));
    if (Number.isFinite(langs?.totalUrls)) {
      declaredTotalUrls = langs.totalUrls;
      crossCheck = declaredTotalUrls === total ? "match" : "mismatch";
    }
  } catch { /* cross-check only; absence is noted via crossCheck */ }
  return measured(total, { indexUrl, children, declaredTotalUrls, crossCheck });
}

// ----------------------------------------------------------------- Bing
export const BING_ENV = "BING_WM_API_KEY"; // same name as kw-api-ingest.mjs
const BING_BASE = "https://ssl.bing.com/webmaster/api.svc/json";

// Bing dates arrive as "/Date(1735689600000)/" (sometimes with offset).
export function parseBingDate(v) {
  if (typeof v === "number") return v;
  const m = /\/Date\((-?\d+)/.exec(String(v ?? ""));
  return m ? Number(m[1]) : null;
}
const num = (v) => (v === null || v === undefined || v === "" ? null : Number.isFinite(Number(v)) ? Number(v) : null);

// Latest crawl-stats row wins; InIndex is Bing's indexed-URL count.
export function summariseCrawlStats(rows) {
  if (!Array.isArray(rows) || !rows.length) return null;
  const sorted = [...rows].sort((a, b) => (parseBingDate(a?.Date) ?? 0) - (parseBingDate(b?.Date) ?? 0));
  const last = sorted[sorted.length - 1];
  const inIndex = num(last?.InIndex);
  if (inIndex === null) return null;
  const t = parseBingDate(last?.Date);
  return { inIndex, inLinks: num(last?.InLinks), asOf: t ? new Date(t).toISOString().slice(0, 10) : null, rows: rows.length };
}

export function summariseFeeds(rows) {
  if (!Array.isArray(rows)) return null;
  return rows.map((f) => ({
    url: f?.Url ?? null, status: f?.Status ?? null, urlCount: num(f?.UrlCount),
    lastCrawled: (() => { const t = parseBingDate(f?.LastCrawled); return t ? new Date(t).toISOString() : null; })(),
  }));
}

export function summariseQueryStats(rows) {
  if (!Array.isArray(rows)) return null;
  let impressions = 0, clicks = 0;
  for (const r of rows) { impressions += num(r?.Impressions) ?? 0; clicks += num(r?.Clicks) ?? 0; }
  return { queries: rows.length, impressions, clicks };
}

const redactKey = (s, key) => (key ? String(s).split(key).join("<redacted>") : String(s));

// Bing Webmaster for one host. No key in env => explicit blocker, never
// a silent zero. indexedPct needs the same run's sitemap count; without
// it the count is still reported and the percentage is null + reason.
export async function measureBing(host, { apiKey, fetchImpl = fetch, timeoutMs = 30000, sitemapUrls = null } = {}) {
  if (!apiKey) {
    return blocker(`${BING_ENV} not set in environment — Bing Webmaster not queried`, {
      hint: `Set ${BING_ENV} (owner/CI secret; never commit it) and re-run. The Muse Bing connector credential is not readable by this repo script.`,
    });
  }
  const siteUrl = `${host.base}/`;
  const call = async (method) => {
    const url = `${BING_BASE}/${method}?siteUrl=${encodeURIComponent(siteUrl)}&apikey=${encodeURIComponent(apiKey)}`;
    const res = await fetchImpl(url, { signal: AbortSignal.timeout(timeoutMs), redirect: "manual" });
    const text = await res.text();
    if (!res.ok) throw new Error(`${method} HTTP ${res.status}: ${redactKey(text.slice(0, 200), apiKey)}`);
    const json = JSON.parse(text);
    return json?.d ?? json;
  };
  const out = { siteUrl, failures: [] };
  for (const [method, key, summarise] of [
    ["GetCrawlStats", "crawl", summariseCrawlStats],
    ["GetFeeds", "feeds", summariseFeeds],
    ["GetQueryStats", "queries", summariseQueryStats],
  ]) {
    try { out[key] = summarise(await call(method)); }
    catch (e) { out[key] = null; out.failures.push(redactKey(e.message, apiKey)); }
  }
  if (!out.crawl && !out.feeds && !out.queries) {
    return blocker(`Bing Webmaster queries failed: ${out.failures.join("; ")}`, out);
  }
  const inIndex = out.crawl?.inIndex ?? null;
  out.indexedUrls = inIndex === null
    ? blocker("GetCrawlStats returned no InIndex row")
    : measured(inIndex, { asOf: out.crawl.asOf });
  out.indexedPct = inIndex === null
    ? blocker("no InIndex, percentage not computable")
    : sitemapUrls === null
      ? blocker("sitemap count not measured this run, percentage not computable", { inIndex })
      : measured(Math.round((inIndex / sitemapUrls) * 10000) / 100, { inIndex, sitemapUrls });
  return measured(null, out); // container; real metrics are the sub-fields
}

// ---------------------------------------------------------------- panel
// Uniform manual input. Schema (see runbook for the full spec):
// { date, cells: [{ prompt, engine, status: "run"|"unrun",
//     cited: bool (run only), named: bool|null (prompts 6/12 only),
//     position, ourUrl, competitors: [<=3 domains], aioShown,
//     priceCheck, blocker (unrun only, required), notes }],
//   mentions: { inboundLinks, referringDomains, brandMentions,
//               source, asOf }  // optional; absent = unrun, not zero }
export function panelTemplate(date) {
  const cells = [];
  for (const [prompt, engines] of Object.entries(PROMPT_ENGINES)) {
    for (const engine of engines) {
      cells.push({
        prompt: Number(prompt), engine, status: "unrun", cited: null,
        named: null, // set true/false on run cells of prompts 6/12 only
        position: null, ourUrl: null, competitors: [],
        aioShown: engine === "AI Overviews" ? null : null,
        priceCheck: null, blocker: "not yet run", notes: "",
      });
    }
  }
  return { date, cells, mentions: null };
}

export function validatePanel(input) {
  const errors = [];
  if (!input || typeof input !== "object") return ["panel input is not a JSON object"];
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date ?? "")) errors.push("date must be YYYY-MM-DD");
  if (!Array.isArray(input.cells) || !input.cells.length) errors.push("cells must be a non-empty array");
  const seen = new Set();
  for (const [i, c] of (input.cells ?? []).entries()) {
    const at = `cells[${i}] (prompt ${c?.prompt}, ${c?.engine})`;
    if (!PROMPT_ENGINES[c?.prompt]) { errors.push(`${at}: prompt must be 1-15`); continue; }
    if (!PROMPT_ENGINES[c.prompt].includes(c.engine)) {
      errors.push(`${at}: engine not in the fixed grid for this prompt`); continue;
    }
    const key = `${c.prompt}|${c.engine}`;
    if (seen.has(key)) errors.push(`${at}: duplicate cell`);
    seen.add(key);
    if (c.status === "unrun") {
      // The core honesty rule: an unrun cell must not carry a verdict.
      if (c.cited !== null && c.cited !== undefined) errors.push(`${at}: unrun cell must have cited=null, not a verdict`);
      if (c.named !== null && c.named !== undefined) errors.push(`${at}: unrun cell must have named=null`);
      if (!c.blocker || typeof c.blocker !== "string") errors.push(`${at}: unrun cell requires a blocker reason`);
    } else if (c.status === "run") {
      if (typeof c.cited !== "boolean") errors.push(`${at}: run cell requires cited true/false`);
      if (NAMED_PROMPTS.includes(c.prompt) && typeof c.named !== "boolean") {
        errors.push(`${at}: prompts 6/12 run cells require named true/false`);
      }
      if (!NAMED_PROMPTS.includes(c.prompt) && c.named !== null && c.named !== undefined) {
        errors.push(`${at}: named applies only to prompts 6/12, else null`);
      }
      if (c.cited && !c.ourUrl) errors.push(`${at}: cited cell requires ourUrl (which template won)`);
      if (c.position !== null && c.position !== undefined && (!Number.isInteger(c.position) || c.position < 1)) {
        errors.push(`${at}: position must be a positive integer or null`);
      }
    } else {
      errors.push(`${at}: status must be "run" or "unrun"`);
    }
    if (c.competitors !== undefined && (!Array.isArray(c.competitors) || c.competitors.length > 3)) {
      errors.push(`${at}: competitors must be an array of at most 3 domains`);
    }
    if (c.priceCheck !== null && c.priceCheck !== undefined && !PRICE_CHECKS.includes(c.priceCheck)) {
      errors.push(`${at}: priceCheck must be one of ${PRICE_CHECKS.join("/")}`);
    }
  }
  const m = input.mentions;
  if (m !== null && m !== undefined) {
    for (const k of ["inboundLinks", "referringDomains", "brandMentions"]) {
      if (m[k] !== null && m[k] !== undefined && (!Number.isInteger(m[k]) || m[k] < 0)) {
        errors.push(`mentions.${k} must be a non-negative integer or null`);
      }
    }
    if (!m.source) errors.push("mentions.source is required when mentions are reported (where was this read?)");
  }
  return errors;
}

const rate = (n, d) => (d > 0 ? Math.round((n / d) * 10000) / 100 : null);

// Per-engine summary, never merged into one "AI score" (panel rule);
// the overall line is arithmetic context only. Unrun cells are counted
// separately and excluded from every denominator.
export function summarisePanel(cells) {
  const perEngine = {};
  for (const engine of ENGINES) {
    const rows = cells.filter((c) => c.engine === engine);
    if (!rows.length) continue;
    const run = rows.filter((c) => c.status === "run");
    const cited = run.filter((c) => c.cited).length;
    const citingAny = run.filter((c) => c.cited || (c.competitors?.length ?? 0) > 0).length;
    perEngine[engine] = {
      cells: rows.length, run: run.length, unrun: rows.length - run.length,
      cited, citationRatePct: rate(cited, run.length),
      rowsCitingAny: citingAny, shareOfCitationsPct: rate(cited, citingAny),
    };
  }
  const run = cells.filter((c) => c.status === "run");
  const cited = run.filter((c) => c.cited).length;
  const citingAny = run.filter((c) => c.cited || (c.competitors?.length ?? 0) > 0).length;
  const namedRun = run.filter((c) => NAMED_PROMPTS.includes(c.prompt));
  const competitors = {};
  for (const c of run) for (const d of c.competitors ?? []) competitors[d] = (competitors[d] ?? 0) + 1;
  return {
    cells: cells.length, run: run.length, unrun: cells.length - run.length,
    gridCells: Object.values(PROMPT_ENGINES).reduce((a, e) => a + e.length, 0),
    cited, citationRatePct: rate(cited, run.length),
    rowsCitingAny: citingAny, shareOfCitationsPct: rate(cited, citingAny),
    named: namedRun.filter((c) => c.named).length, namedRun: namedRun.length,
    namedRatePct: rate(namedRun.filter((c) => c.named).length, namedRun.length),
    perEngine,
    topCompetitors: Object.entries(competitors).sort((a, b) => b[1] - a[1]).slice(0, 10)
      .map(([domain, cellsCiting]) => ({ domain, cellsCiting })),
    blockers: [...new Set(cells.filter((c) => c.status === "unrun").map((c) => c.blocker))],
  };
}

export function summariseMentions(mentions) {
  if (!mentions) return unrun("no mentions input in panel file — inbound/brand counts not read this week");
  const pick = (k) => (Number.isInteger(mentions[k]) ? measured(mentions[k]) : unrun(`mentions.${k} not reported`));
  return {
    status: "measured", source: mentions.source, asOf: mentions.asOf ?? null,
    inboundLinks: pick("inboundLinks"),
    referringDomains: pick("referringDomains"),
    brandMentions: pick("brandMentions"),
  };
}

// ------------------------------------------------------------ comparison
// Flatten a report to the comparable numeric series. Null = not measured.
export function flattenMetrics(report) {
  const p = report.panel?.status === "measured" ? report.panel.summary : null;
  const m = report.mentions?.status === "measured" ? report.mentions : null;
  return {
    "sitemap.apex.urls": report.sitemaps?.apex?.value ?? null,
    "sitemap.world.urls": report.sitemaps?.world?.value ?? null,
    "bing.apex.indexedUrls": report.bing?.apex?.indexedUrls?.value ?? null,
    "bing.world.indexedUrls": report.bing?.world?.indexedUrls?.value ?? null,
    "bing.apex.indexedPct": report.bing?.apex?.indexedPct?.value ?? null,
    "bing.world.indexedPct": report.bing?.world?.indexedPct?.value ?? null,
    "panel.cited": p?.cited ?? null,
    "panel.run": p?.run ?? null,
    "panel.citationRatePct": p?.citationRatePct ?? null,
    "panel.named": p?.named ?? null,
    "panel.namedRun": p?.namedRun ?? null,
    "mentions.inboundLinks": m?.inboundLinks?.value ?? null,
    "mentions.referringDomains": m?.referringDomains?.value ?? null,
    "mentions.brandMentions": m?.brandMentions?.value ?? null,
  };
}

export const BASELINE_METRICS = {
  "sitemap.apex.urls": BASELINE.sitemapUrls.apex,
  "sitemap.world.urls": BASELINE.sitemapUrls.world,
  "bing.apex.indexedUrls": null, // only the % was recorded at baseline
  "bing.world.indexedUrls": null,
  "bing.apex.indexedPct": BASELINE.bingIndexedPct.apex,
  "bing.world.indexedPct": BASELINE.bingIndexedPct.world,
  "panel.cited": BASELINE.panel.cited,
  "panel.run": BASELINE.panel.run,
  "panel.citationRatePct": 0,
  "panel.named": BASELINE.panel.named,
  "panel.namedRun": BASELINE.panel.namedRun,
  "mentions.inboundLinks": BASELINE.inboundLinks,
  "mentions.referringDomains": BASELINE.referringDomains,
  "mentions.brandMentions": null,
};

const delta = (cur, ref) =>
  cur === null || cur === undefined || ref === null || ref === undefined
    ? null : Math.round((cur - ref) * 100) / 100;

// One row per metric: current vs zero-line baseline vs previous reading.
// A null current stays null with its status — it never becomes a delta.
export function compareMetrics(current, previousMetrics = null) {
  return Object.keys(BASELINE_METRICS).map((metric) => ({
    metric,
    baseline: BASELINE_METRICS[metric],
    previous: previousMetrics?.[metric] ?? null,
    current: current[metric] ?? null,
    deltaVsBaseline: delta(current[metric], BASELINE_METRICS[metric]),
    deltaVsPrevious: delta(current[metric], previousMetrics?.[metric]),
  }));
}

// --------------------------------------------------------------- report
const fmt = (v) => (v === null || v === undefined ? "n/a" : String(v));
const fmtDelta = (v) => (v === null || v === undefined ? "n/a" : v > 0 ? `+${v}` : String(v));
const statusOf = (m) => (m?.status === "measured" ? fmt(m.value) : `${m?.status ?? "unrun"} — ${m?.reason ?? "not measured"}`);

export function renderMarkdown(report) {
  const L = [];
  L.push(`# Weekly visibility measurement — ${report.date}`);
  L.push("");
  L.push(`Generated ${report.generatedAt}. Baseline (zero line): panel ${BASELINE.date} cited ${BASELINE.panel.cited}/${BASELINE.panel.run}, named ${BASELINE.panel.named}/${BASELINE.panel.namedRun}; Bing indexed ~${BASELINE.bingIndexedPct.apex}% apex / ~${BASELINE.bingIndexedPct.world}% world; inbound links ${BASELINE.inboundLinks}.`);
  L.push("");
  L.push("## Sitemap counts (live)");
  for (const h of HOSTS) {
    const s = report.sitemaps[h.id];
    L.push(`- ${h.id} (${h.base}/sitemap.xml): ${statusOf(s)}${s?.status === "measured" ? ` URLs, ${s.children.length} file(s), declared totalUrls ${fmt(s.declaredTotalUrls)} (cross-check: ${s.crossCheck})` : ""}`);
  }
  L.push("");
  L.push("## Bing Webmaster (indexing)");
  for (const h of HOSTS) {
    const b = report.bing[h.id];
    if (b?.status !== "measured") { L.push(`- ${h.id}: ${statusOf(b)}${b?.hint ? ` ${b.hint}` : ""}`); continue; }
    L.push(`- ${h.id}: indexed ${statusOf(b.indexedUrls)} URLs (${statusOf(b.indexedPct)}% of sitemap)` +
      `${b.feeds ? `; feeds ${b.feeds.map((f) => `${f.status ?? "?"} ${fmt(f.urlCount)} URLs`).join(", ")}` : ""}` +
      `${b.queries ? `; query stats ${b.queries.queries} queries, ${b.queries.impressions} impressions, ${b.queries.clicks} clicks` : ""}` +
      `${b.failures?.length ? `; failures: ${b.failures.join("; ")}` : ""}`);
  }
  L.push("");
  L.push("## AI panel (manual input)");
  if (report.panel.status !== "measured") {
    L.push(`- ${statusOf(report.panel)}`);
  } else {
    const s = report.panel.summary;
    L.push(`- Cited ${s.cited}/${s.run} run cells (${fmt(s.citationRatePct)}%), named ${s.named}/${s.namedRun}, share of citations ${fmt(s.shareOfCitationsPct)}% (${s.cited}/${s.rowsCitingAny}); unrun ${s.unrun}/${s.gridCells} grid cells.`);
    L.push("");
    L.push("| Engine | Run | Unrun | Cited | Citation rate | Share of citations |");
    L.push("|---|---:|---:|---:|---:|---:|");
    for (const [engine, e] of Object.entries(s.perEngine)) {
      L.push(`| ${engine} | ${e.run} | ${e.unrun} | ${e.cited} | ${e.citationRatePct === null ? "n/a (not run)" : e.citationRatePct + "%"} | ${e.shareOfCitationsPct === null ? "n/a" : e.shareOfCitationsPct + "%"} |`);
    }
    if (s.topCompetitors.length) {
      L.push("");
      L.push(`Top competitor domains cited: ${s.topCompetitors.map((c) => `${c.domain} ${c.cellsCiting}`).join(", ")}.`);
    }
    if (s.blockers.length) L.push(`Unrun blockers: ${s.blockers.join(" | ")}`);
  }
  L.push("");
  L.push("## Mentions / inbound (manual input)");
  if (report.mentions.status !== "measured") {
    L.push(`- ${statusOf(report.mentions)}`);
  } else {
    const m = report.mentions;
    L.push(`- Source: ${m.source}${m.asOf ? ` (as of ${m.asOf})` : ""}. Inbound links ${statusOf(m.inboundLinks)}, referring domains ${statusOf(m.referringDomains)}, brand mentions ${statusOf(m.brandMentions)}.`);
  }
  L.push("");
  L.push(`## Comparison (baseline ${BASELINE.date} / previous ${report.previousDate ?? "none"})`);
  L.push("");
  L.push("| Metric | Baseline | Previous | Current | Δ vs baseline | Δ vs previous |");
  L.push("|---|---:|---:|---:|---:|---:|");
  for (const r of report.comparison) {
    L.push(`| ${r.metric} | ${fmt(r.baseline)} | ${fmt(r.previous)} | ${fmt(r.current)} | ${fmtDelta(r.deltaVsBaseline)} | ${fmtDelta(r.deltaVsPrevious)} |`);
  }
  L.push("");
  L.push("n/a means not measured on one side (unrun/blocker) — never read it as zero or as no change.");
  if (report.blockers.length) {
    L.push("");
    L.push("## Blockers / unrun this week");
    for (const b of report.blockers) L.push(`- ${b}`);
  }
  L.push("");
  return L.join("\n");
}

// ------------------------------------------------------------------ CLI
export async function buildReport(opts) {
  const hosts = HOSTS.map((h) => ({ ...h, base: (opts.bases?.[h.id] ?? h.base).replace(/\/$/, "") }));
  const sitemaps = {}, bing = {}, blockers = [];
  for (const host of hosts) {
    sitemaps[host.id] = opts.skipSitemap
      ? unrun("--skip-sitemap given")
      : await measureSitemap(host, opts);
    if (sitemaps[host.id].status !== "measured") blockers.push(`sitemap ${host.id}: ${sitemaps[host.id].reason}`);
  }
  for (const host of hosts) {
    bing[host.id] = opts.skipBing
      ? unrun("--skip-bing given")
      : await measureBing(host, { ...opts, sitemapUrls: sitemaps[host.id].value });
    if (bing[host.id].status !== "measured") blockers.push(`bing ${host.id}: ${bing[host.id].reason}`);
    else if (bing[host.id].indexedPct.status !== "measured") blockers.push(`bing ${host.id} indexedPct: ${bing[host.id].indexedPct.reason}`);
  }
  let panel = unrun("no --panel file given — AI panel not entered this week");
  let mentions = unrun("no --panel file given — mentions not entered this week");
  if (opts.panelInput) {
    const errors = validatePanel(opts.panelInput);
    if (errors.length) throw new Error(`invalid panel input:\n- ${errors.join("\n- ")}`);
    panel = measured(null, { date: opts.panelInput.date, summary: summarisePanel(opts.panelInput.cells) });
    mentions = summariseMentions(opts.panelInput.mentions ?? null);
    if (panel.summary.unrun) blockers.push(`panel: ${panel.summary.unrun} unrun cells (${panel.summary.blockers.join(" | ")})`);
  } else {
    blockers.push(`panel: ${panel.reason}`);
  }
  if (mentions.status !== "measured") blockers.push(`mentions: ${mentions.reason}`);
  const report = {
    date: opts.date, generatedAt: new Date().toISOString(),
    baseline: BASELINE, sitemaps, bing, panel, mentions, blockers,
    previousDate: opts.previous?.date ?? null,
  };
  report.metrics = flattenMetrics(report);
  report.comparison = compareMetrics(report.metrics, opts.previous?.metrics ?? null);
  return report;
}

function parseArgs(argv) {
  const o = { format: "md", timeoutMs: 30000, date: new Date().toISOString().slice(0, 10), bases: {} };
  for (const a of argv) {
    const [k, v] = a.split(/=(.*)/s).filter((x) => x !== "");
    if (k === "--format") o.format = v;
    else if (k === "--panel") o.panelPath = v;
    else if (k === "--panel-template") o.panelTemplate = true;
    else if (k === "--ledger") o.ledgerPath = v;
    else if (k === "--append-ledger") o.appendLedger = true;
    else if (k === "--out") o.outPath = v;
    else if (k === "--date") o.date = v;
    else if (k === "--skip-sitemap") o.skipSitemap = true;
    else if (k === "--skip-bing") o.skipBing = true;
    else if (k === "--strict") o.strict = true;
    else if (k === "--apex-base") o.bases.apex = v;
    else if (k === "--world-base") o.bases.world = v;
    else if (k === "--timeout-ms") o.timeoutMs = Number(v);
    else if (k === "--help" || k === "-h") o.help = true;
    else throw new Error(`unknown flag: ${a} (see --help)`);
  }
  if (!["md", "json"].includes(o.format)) throw new Error("--format must be md or json");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(o.date)) throw new Error("--date must be YYYY-MM-DD");
  return o;
}

const HELP = `Weekly visibility measurement (indexing / AI citation / mentions).
  node web/scripts/weekly-visibility-measure.mjs [flags]
  --panel=FILE        manual panel+mentions JSON (see runbook)
  --panel-template    print the empty 102-cell panel JSON and exit
  --ledger=FILE       readings ledger JSON (previous-reading comparison)
  --append-ledger     append this reading to --ledger (refuses duplicate date)
  --format=md|json    default md        --out=FILE   write instead of stdout
  --date=YYYY-MM-DD   reading date      --strict     exit 2 if any blocker/unrun
  --skip-sitemap --skip-bing            record as unrun, never zero
  BING_WM_API_KEY env enables Bing Webmaster; absent = explicit blocker.`;

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) { console.log(HELP); return; }
  if (opts.panelTemplate) { console.log(JSON.stringify(panelTemplate(opts.date), null, 2)); return; }
  if (opts.panelPath) opts.panelInput = JSON.parse(readFileSync(opts.panelPath, "utf8"));
  let ledger = [];
  if (opts.ledgerPath && existsSync(opts.ledgerPath)) {
    ledger = JSON.parse(readFileSync(opts.ledgerPath, "utf8"));
    if (!Array.isArray(ledger)) throw new Error("ledger must be a JSON array of readings");
    opts.previous = [...ledger].filter((r) => r.date < opts.date).sort((a, b) => a.date.localeCompare(b.date)).at(-1) ?? null;
  }
  const report = await buildReport({ ...opts, apiKey: process.env[BING_ENV] });
  const text = opts.format === "json" ? JSON.stringify(report, null, 2) : renderMarkdown(report);
  if (opts.outPath) writeFileSync(opts.outPath, text + "\n"); else console.log(text);
  if (opts.appendLedger) {
    if (!opts.ledgerPath) throw new Error("--append-ledger requires --ledger=FILE");
    if (ledger.some((r) => r.date === opts.date)) {
      throw new Error(`ledger already has a reading for ${opts.date}; refusing to overwrite (edit the ledger by hand if this is a correction)`);
    }
    ledger.push({ date: report.date, generatedAt: report.generatedAt, metrics: report.metrics, blockers: report.blockers });
    writeFileSync(opts.ledgerPath, JSON.stringify(ledger, null, 2) + "\n");
    console.error(`appended reading ${report.date} to ${opts.ledgerPath}`);
  }
  if (opts.strict && report.blockers.length) process.exit(2);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((e) => { console.error(`weekly-visibility-measure: ${e.message}`); process.exit(1); });
}
