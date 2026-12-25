// Full simulation: every parallel route x every one of the 157 assets,
// against a mock origin, comparing parallel output to origin output
// field-by-field. Also exercises multi-source strategies per asset class.
// Run: node tools/simulate.mjs   (exit 1 on any mismatch — fix before اعتماد)
import { handle } from "../src/worker.js";
import { SYMBOLS } from "../src/catalog-symbols.js";
import { ROUTE_INVENTORY, CLASSES } from "../src/route-inventory.js";
import { fetchAsset, sweepPlan } from "../src/sources.js";
import { diffJson } from "../src/compare.js";
import { FEED } from "../src/feed-symbols.js";
import { sweepOnce } from "../src/fetch-sweep.js";

const env = { ORIGIN_URL: "https://origin.invalid" };
let failures = 0;
const fail = (msg) => { failures++; console.error("FAIL", msg); };

// 1) inventory completeness
for (const r of ROUTE_INVENTORY) if (!CLASSES.includes(r.cls)) fail(`unclassified ${r.path}`);
const byClass = {};
for (const r of ROUTE_INVENTORY) byClass[r.cls] = (byClass[r.cls] || 0) + 1;
console.log("routes by class:", byClass, "total", ROUTE_INVENTORY.length);

// 2) mock origin: deterministic per-symbol payloads (price derived from symbol)
const priceOf = (sym) => [...sym].reduce((a, c) => a + c.charCodeAt(0), 0) * 1.5;
const originFetch = async (url) => {
  const { pathname } = new URL(url);
  const m = /^\/api\/(?:history|chart|ticks|change)\/([A-Z0-9]+)$/.exec(pathname);
  const body = m ? { symbol: m[1], price: priceOf(m[1]), data: [priceOf(m[1])] }
    : { path: pathname, ts: 1, assets: [...SYMBOLS].map((s) => ({ sym: s, price: priceOf(s) })) };
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "content-type": "application/json", "cache-control": "public, s-maxage=60" },
  });
};
const cacheStore = new Map();
const cache = {
  async match(req) { const r = cacheStore.get(req.url); return r ? r.clone() : undefined; },
  async put(req, res) { cacheStore.set(req.url, res.clone()); },
};

// 3) every parallel route, concrete paths; symbol routes x all 157 assets
let checks = 0;
for (const r of ROUTE_INVENTORY.filter((x) => x.cls === "parallel")) {
  const paths = r.path.includes(":symbol")
    ? [...SYMBOLS].map((s) => r.path.replace(":symbol", s))
    : r.path.includes(":metal")
      ? ["gold", "silver", "platinum", "palladium", "copper"].map((m) => r.path.replace(":metal", m))
      : [r.path];
  for (const p of paths) {
    checks++;
    const originRes = await originFetch("https://origin.invalid" + p);
    const originBody = await originRes.json();
    const parRes = await handle(new Request("https://api.radarprice.org" + p), env, { fetch: originFetch, cache });
    if (parRes.status !== 200) { fail(`${p} status ${parRes.status}`); continue; }
    const parBody = await parRes.json();
    const d = diffJson(originBody, parBody);
    if (d.diffs.length) fail(`${p} diffs ${JSON.stringify(d.diffs.slice(0, 3))}`);
    if (p.includes("/history/") && parBody.symbol !== p.split("/").pop()) fail(`${p} symbol mixup ${parBody.symbol}`);
  }
}
console.log(`parallel route checks: ${checks} (incl. 157 assets x 4 symbol routes)`);

// 4) origin-only routes must fail closed in the parallel layer
for (const p of ["/api/admin/status", "/api/billing/checkout", "/api/keys", "/mcp", "/api/push/subscribe"]) {
  const res = await handle(new Request("https://x" + p, { method: "POST" }), env, { fetch: originFetch, cache });
  if (res.status !== 501) fail(`${p} expected 501 got ${res.status}`);
}
console.log("fail-closed checks done");

// 5) multi-source strategies across representative assets of every kind
const now = Date.now();
const goodSlot = async (slot, sym) => ({ symbol: sym, price: priceOf(sym) * (slot === "slot-b" ? 1.001 : 1), ts: now });
for (const sym of ["BTC", "ETH", "GOLD", "BRENT", "EURUSD", "AAPL", "WHEAT", "COPPER", "SP500"]) {
  for (const strategy of ["alternating", "parallel-race", "parallel-quorum"]) {
    const r = await fetchAsset(sym, { strategy, fetchSlot: goodSlot, nowMs: now });
    if (!r.ok) fail(`${sym} ${strategy} ${r.reason}`);
  }
  // one slot down / lying / stale -> still ok via others; all disagree -> reject
  const flaky = async (slot, s) => slot === "slot-a" ? { symbol: "WRONG", price: 1, ts: now } : goodSlot(slot, s);
  if (!(await fetchAsset(sym, { strategy: "alternating", fetchSlot: flaky, nowMs: now })).ok) fail(`${sym} failover`);
  const disagree = async (slot, s) => ({ symbol: s, price: priceOf(s) * (slot === "slot-a" ? 1 : 1.2), ts: now });
  const dq = await fetchAsset(sym, { strategy: "parallel-quorum", fetchSlot: disagree, nowMs: now });
  if (dq.ok || dq.reason !== "source-disagreement") fail(`${sym} quorum should reject disagreement`);
}
console.log("multi-source checks done; sweep plans:",
  ["alternating", "parallel-race", "parallel-quorum"].map((s) => sweepPlan(s)));

// 6) full-catalog adapter sweep: all 157 assets through the real fetch
// adapters (mock upstream per shape), default per-kind strategies.
{
  const priceOfFeed = (sym) => {
    const f = FEED[sym];
    return f.min && f.max ? Math.sqrt(f.min * f.max) : 100;
  };
  const byCode = new Map(Object.entries(FEED).filter(([, f]) => f.code).map(([s, f]) => [f.code, s]));
  const bySlug = new Map(Object.entries(FEED).map(([s, f]) => [f.slug, s]));
  const today = new Date(now).toISOString().slice(0, 10);
  const upstream = async (url) => {
    const u = new URL(url);
    const seg = decodeURIComponent(u.pathname.split("/").pop());
    const json = (b) => new Response(JSON.stringify(b), { status: 200, headers: { "content-type": "application/json" } });
    if (u.hostname.startsWith("a.") && u.pathname.startsWith("/chart/")) {
      const sym = byCode.get(seg);
      return json({ chart: { result: [{ meta: { symbol: seg, regularMarketPrice: priceOfFeed(sym) / FEED[sym].factor, regularMarketTime: now / 1000 } }] } });
    }
    if (u.hostname.startsWith("a.") && u.pathname.startsWith("/commodity/")) {
      const sym = Object.keys(FEED).find((s) => FEED[s].page === seg);
      const unit = sym === "URANIUM" ? "USD/Lbs" : "USD/T";
      return new Response(`<body>${seg} rose to ${priceOfFeed(sym).toFixed(2)} ${unit} today.</body>`, { status: 200 });
    }
    if (u.hostname.startsWith("a.") && u.pathname === "/monthly.json") {
      const series = {};
      for (const [sym, f] of Object.entries(FEED)) if (f.monthly) series[sym] = [[today, priceOfFeed(sym) / f.factor]];
      return json({ series });
    }
    if (u.hostname.startsWith("b.") && u.pathname === "/price") {
      const sym = u.searchParams.get("symbol");
      return json({ symbol: sym, price: String(priceOfFeed(sym)) });
    }
    if (u.hostname.startsWith("b.") && u.pathname === "/spot") {
      const sym = bySlug.get(u.searchParams.get("metal"));
      return json({ metal: FEED[sym].slug, currency: "USD", rate: { price: priceOfFeed(sym) } });
    }
    if (u.hostname.startsWith("b.") && u.pathname.startsWith("/q/")) {
      return json({ symbol: seg, value: priceOfFeed(seg) });
    }
    if (u.hostname.startsWith("c.") && u.pathname === "/simple") {
      const id = u.searchParams.get("ids");
      const sym = bySlug.get(id);
      return json({ [id]: { usd: priceOfFeed(sym), last_updated_at: now / 1000 } });
    }
    return json({ error: "no route" });
  };
  const env = {
    FEED_SLOTS_JSON: JSON.stringify({
      "slot-a": [
        { shape: "chart-meta", url: "https://a.invalid/chart/{code}", requires: "code" },
        { shape: "html-commodity", url: "https://a.invalid/commodity/{page}", requires: "page" },
        { shape: "monthly-json", url: "https://a.invalid/monthly.json", requires: "monthly" },
      ],
      "slot-b": [
        { shape: "price-field", url: "https://b.invalid/price?symbol={sym}", requires: "code" },
        { shape: "metal-spot", url: "https://b.invalid/spot?metal={slug}", requires: "page" },
        { shape: "json-path", url: "https://b.invalid/q/{sym}", pricePath: "value", symbolPath: "symbol", requires: "monthly" },
      ],
      "slot-c": [
        { shape: "crypto-simple", url: "https://c.invalid/simple?ids={id}", kinds: ["crypto"] },
      ],
    }),
  };
  const out = await sweepOnce(env, {
    fetch: upstream, nowMs: now, symbols: [...SYMBOLS],
    sleep: async () => {}, random: () => 0, now: () => now, lastRun: {}, lastGood: new Map(),
  });
  console.log("adapter sweep summary:", out.summary);
  if (out.summary.ok !== 157 || out.summary.failed !== 0) {
    fail(`adapter sweep ok=${out.summary.ok} failed=${out.summary.failed} ${JSON.stringify(out.summary.byReason)}`);
    for (const r of out.results.filter((x) => !x.ok)) console.error("  sweep fail", r.symbol, r.reason, r.attempts);
  }
  // No public-output leakage: no hosts/URLs in any result.
  if (JSON.stringify(out.results).includes(".invalid")) fail("sweep results leak upstream host");
}

console.log(failures ? `\nSIMULATION FAILED: ${failures}` : "\nSIMULATION OK: all routes/assets/strategies match");
process.exit(failures ? 1 : 0);
