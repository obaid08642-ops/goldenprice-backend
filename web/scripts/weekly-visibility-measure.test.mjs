// Contract tests for the weekly visibility measurement tool.
// Pins the honesty rules: unrun/blocker is never zero, deltas need both
// sides measured, the panel grid is the fixed 102 cells, and a missing
// Bing key is an explicit blocker. No network: fetch is injected.
// Run: node web/scripts/weekly-visibility-measure.test.mjs
import {
  BASELINE, PROMPT_ENGINES, parseSitemap, measureSitemap, measureBing,
  parseBingDate, summariseCrawlStats, panelTemplate, validatePanel,
  summarisePanel, summariseMentions, flattenMetrics, compareMetrics,
  buildReport, renderMarkdown,
} from "./weekly-visibility-measure.mjs";

let fails = 0;
const check = (name, ok) => { console.log(`${ok ? "OK  " : "FAIL"} ${name}`); if (!ok) fails++; };
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// --- baseline is the documented zero line, not invented numbers
check("baseline panel 0/72 cited, 0/10 named (2026-12-24)",
  BASELINE.date === "2026-12-24" && BASELINE.panel.cited === 0 && BASELINE.panel.run === 72 &&
  BASELINE.panel.named === 0 && BASELINE.panel.namedRun === 10);
check("baseline Bing indexed ~21.5% apex / ~0.95% world, inbound 0",
  BASELINE.bingIndexedPct.apex === 21.5 && BASELINE.bingIndexedPct.world === 0.95 && BASELINE.inboundLinks === 0);
check("unmeasured baseline fields stay null (referringDomains)",
  BASELINE.referringDomains === null);

// --- panel grid is exactly the fixed 102 cells
const grid = Object.values(PROMPT_ENGINES).reduce((a, e) => a + e.length, 0);
check("panel grid = 102 cells", grid === 102);
check("template has 102 unrun cells with blockers, validates clean", (() => {
  const t = panelTemplate("2026-12-31");
  return t.cells.length === 102 && t.cells.every((c) => c.status === "unrun" && c.cited === null && c.blocker) &&
    validatePanel(t).length === 0;
})());

// --- sitemap parsing / counting (injected fetch)
check("parseSitemap index + urlset + unknown + entity decode",
  parseSitemap("<sitemapindex><sitemap><loc>https://x/sitemap-1.xml?a=1&amp;b=2</loc></sitemap></sitemapindex>").locs[0] === "https://x/sitemap-1.xml?a=1&b=2" &&
  parseSitemap("<urlset><url><loc>https://x/</loc></url></urlset>").kind === "urlset" &&
  parseSitemap("<html>nope</html>").kind === "unknown");

const fakeFetch = (routes) => async (url) => {
  const body = routes[url];
  if (body === undefined) return { ok: false, status: 404, text: async () => "not found" };
  return { ok: true, status: 200, text: async () => body };
};
const host = { id: "apex", base: "https://example.test" };
const sm = await measureSitemap(host, { fetchImpl: fakeFetch({
  "https://example.test/sitemap.xml":
    "<sitemapindex><sitemap><loc>https://example.test/sitemap-1.xml</loc></sitemap><sitemap><loc>https://example.test/sitemap-2.xml</loc></sitemap></sitemapindex>",
  "https://example.test/sitemap-1.xml": "<urlset><url><loc>https://example.test/a</loc></url><url><loc>https://example.test/b</loc></url></urlset>",
  "https://example.test/sitemap-2.xml": "<urlset><url><loc>https://example.test/c</loc></url></urlset>",
  "https://example.test/sitemap-langs.json": JSON.stringify({ totalUrls: 3 }),
}) });
check("sitemap counted across children + declared cross-check match",
  sm.status === "measured" && sm.value === 3 && sm.crossCheck === "match" && sm.children.length === 2);

const smBroken = await measureSitemap(host, { fetchImpl: fakeFetch({
  "https://example.test/sitemap.xml":
    "<sitemapindex><sitemap><loc>https://example.test/sitemap-1.xml</loc></sitemap><sitemap><loc>https://example.test/gone.xml</loc></sitemap></sitemapindex>",
  "https://example.test/sitemap-1.xml": "<urlset><url><loc>https://example.test/a</loc></url></urlset>",
}) });
check("sitemap child failure = blocker with null value, partial kept aside",
  smBroken.status === "blocker" && smBroken.value === null && smBroken.partialUrls === 1);

// --- Bing: missing key is an explicit blocker, never zero
const noKey = await measureBing(host, { apiKey: undefined, fetchImpl: fakeFetch({}) });
check("Bing without BING_WM_API_KEY = blocker naming the env var",
  noKey.status === "blocker" && noKey.value === null && noKey.reason.includes("BING_WM_API_KEY"));

check("Bing /Date()/ parsing + latest crawl row wins",
  parseBingDate("/Date(1735689600000)/") === 1735689600000 &&
  summariseCrawlStats([
    { Date: "/Date(1735689600000)/", InIndex: 100, InLinks: 0 },
    { Date: "/Date(1736294400000)/", InIndex: "250", InLinks: 2 },
  ]).inIndex === 250);

const bingFetch = async (url) => {
  const body = url.includes("GetCrawlStats")
    ? { d: [{ Date: "/Date(1736294400000)/", InIndex: 4300, InLinks: 0 }] }
    : url.includes("GetFeeds")
      ? { d: [{ Url: "https://example.test/sitemap.xml", Status: "Success", UrlCount: 4, LastCrawled: "/Date(1736294400000)/" }] }
      : { d: [{ Query: "gold", Impressions: 10, Clicks: 1 }, { Query: "silver", Impressions: 5, Clicks: 0 }] };
  return { ok: true, status: 200, text: async () => JSON.stringify(body) };
};
const bing = await measureBing(host, { apiKey: "test-key", fetchImpl: bingFetch, sitemapUrls: 20000 });
check("Bing measured: InIndex, indexedPct vs same-run sitemap, feeds, queries",
  bing.indexedUrls.value === 4300 && bing.indexedPct.value === 21.5 &&
  bing.feeds[0].status === "Success" && bing.queries.impressions === 15 && bing.queries.clicks === 1);
const bingNoSitemap = await measureBing(host, { apiKey: "test-key", fetchImpl: bingFetch, sitemapUrls: null });
check("Bing indexedPct without sitemap count = blocker, count still measured",
  bingNoSitemap.indexedUrls.value === 4300 && bingNoSitemap.indexedPct.status === "blocker" &&
  bingNoSitemap.indexedPct.value === null);
const bing401 = await measureBing(host, {
  apiKey: "sekret", sitemapUrls: 10,
  fetchImpl: async () => ({ ok: false, status: 401, text: async () => "bad key sekret" }),
});
check("Bing failure = blocker and the key is redacted from the reason",
  bing401.status === "blocker" && !bing401.reason.includes("sekret") && bing401.reason.includes("<redacted>"));

// --- panel validation: the honesty rules are enforced, not advisory
const cell = (over) => ({ prompt: 1, engine: "ChatGPT", status: "run", cited: false, named: null, competitors: [], ...over });
check("unrun cell carrying a cited verdict is rejected",
  validatePanel({ date: "2026-12-31", cells: [cell({ status: "unrun", cited: false, blocker: "wall" })] }).length > 0);
check("unrun cell without blocker reason is rejected",
  validatePanel({ date: "2026-12-31", cells: [cell({ status: "unrun", cited: null })] }).length > 0);
check("duplicate cell + off-grid engine + >3 competitors rejected",
  validatePanel({ date: "2026-12-31", cells: [cell({}), cell({})] }).length > 0 &&
  validatePanel({ date: "2026-12-31", cells: [cell({ prompt: 11, engine: "Gemini" })] }).length > 0 &&
  validatePanel({ date: "2026-12-31", cells: [cell({ competitors: ["a", "b", "c", "d"] })] }).length > 0);
check("named required on 6/12, forbidden elsewhere; cited needs ourUrl",
  validatePanel({ date: "2026-12-31", cells: [cell({ prompt: 6 })] }).length > 0 &&
  validatePanel({ date: "2026-12-31", cells: [cell({ named: true })] }).length > 0 &&
  validatePanel({ date: "2026-12-31", cells: [cell({ cited: true })] }).length > 0);

// --- panel summary: unrun excluded from denominators, rate null at 0 run
const summary = summarisePanel([
  cell({ cited: true, ourUrl: "https://radarprice.org/en/eg/", competitors: ["kitco.com"] }),
  cell({ engine: "Perplexity", competitors: ["kitco.com", "goldprice.org"] }),
  cell({ prompt: 6, named: false, competitors: ["kitco.com"] }),
  cell({ engine: "Copilot", status: "unrun", cited: null, blocker: "sign-in wall" }),
]);
check("summary: cited/run, named, share, competitor tally, unrun separate",
  summary.run === 3 && summary.unrun === 1 && summary.cited === 1 &&
  summary.citationRatePct === 33.33 && summary.named === 0 && summary.namedRun === 1 &&
  summary.shareOfCitationsPct === 33.33 && summary.topCompetitors[0].domain === "kitco.com" &&
  summary.perEngine.Copilot.citationRatePct === null);

// --- mentions: absent = unrun, partial = per-field unrun, source required
check("mentions absent = unrun not zero; partial fields stay unrun",
  summariseMentions(null).status === "unrun" &&
  summariseMentions({ inboundLinks: 0, source: "Bing InLinks" }).inboundLinks.value === 0 &&
  summariseMentions({ inboundLinks: 0, source: "Bing InLinks" }).brandMentions.status === "unrun");
check("mentions without source rejected",
  validatePanel({ date: "2026-12-31", cells: [cell({})], mentions: { inboundLinks: 3 } }).length > 0);

// --- comparison: deltas only when both sides measured
const rows = compareMetrics(
  { "panel.cited": 2, "bing.apex.indexedPct": null, "mentions.referringDomains": 5 },
  { "panel.cited": 1, "bing.apex.indexedPct": 20 },
);
const row = (m) => rows.find((r) => r.metric === m);
check("delta vs baseline/previous computed when measured",
  row("panel.cited").deltaVsBaseline === 2 && row("panel.cited").deltaVsPrevious === 1);
check("unmeasured current = null delta, never 0 or 'no change'",
  row("bing.apex.indexedPct").current === null && row("bing.apex.indexedPct").deltaVsBaseline === null);
check("null baseline (referringDomains) = null delta even when current measured",
  row("mentions.referringDomains").deltaVsBaseline === null);

// --- end-to-end offline report: everything skipped/absent is labelled
const report = await buildReport({
  date: "2026-12-31", skipSitemap: true, skipBing: true, panelInput: null, timeoutMs: 1000,
});
const md = renderMarkdown(report);
check("offline report: panel/mentions unrun, metrics null, blockers listed",
  report.panel.status === "unrun" && report.metrics["panel.cited"] === null &&
  report.blockers.length >= 3 && md.includes("unrun") && md.includes("n/a means not measured"));
check("report never renders an unrun metric as 0",
  !md.includes("Cited 0/") && flattenMetrics(report)["bing.apex.indexedPct"] === null);
check("comparison rows cover every baseline metric",
  eq(report.comparison.map((r) => r.metric).sort(), Object.keys(flattenMetrics(report)).sort()));

if (fails) { console.log(`weekly-visibility-measure: ${fails} FAIL`); process.exit(1); }
console.log("weekly-visibility-measure: OK");
