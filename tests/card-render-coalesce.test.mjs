// Card render coalescing (nextB).
// Defect: mountCard/mountBriefCard checked the render cache, then awaited
// the overview/history/render with nothing marking the key in flight, so
// a burst of identical concurrent requests each ran the full
// satori+resvg render, overview+history fetch and limiter charge for a
// byte-identical PNG (pre-fix proof: 20 concurrent same-key asset-card
// requests = 20 overview calls, 20 history calls, 20 limiter charges,
// ~1.7s wall; brief card the same). The render cache only ever helped
// requests arriving after a render had landed.
// Fix: claimRender — the first request for a key claims it, identical
// requests wait and serve the leader's render from the cache like a
// cache hit (no limiter charge); if the leader produced nothing
// cacheable (404/500) one waiter claims the retry. The in-flight map is
// capped at CARD_INFLIGHT_MAX distinct keys; past the cap a render
// proceeds uncoalesced instead of accumulating entries behind a hung
// upstream.
// Run: node --test tests/card-render-coalesce.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { mountCard, mountBriefCard, CARD_INFLIGHT_MAX } from "../card.js";
import { CATALOG } from "../catalog.js";

const T = Date.UTC(2026, 11, 5, 12, 0, 0);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const HTML_ACCEPT = "text/html,application/xhtml+xml,*/*;q=0.8";
const IMG_ACCEPT = "image/png,image/*;q=0.8,*/*;q=0.5";

function fakeRes() {
  return {
    statusCode: 200, headers: {}, body: null,
    set(h) { Object.assign(this.headers, h); return this; },
    status(c) { this.statusCode = c; return this; },
    json(o) { this.body = o; return this; },
    send(b) { this.body = b; return this; },
  };
}

function mount(over = {}) {
  const counters = { overview: 0, history: 0, limited: 0 };
  const deps = {
    limited: () => { counters.limited++; return false; },
    clientIp: () => "127.0.0.1",
    getOverview: async () => {
      counters.overview++;
      await sleep(30);
      return { items: { GOLD: { price: 2400, changePct: 1.25, t: T }, SILVER: { price: 30, changePct: -0.5, t: T } } };
    },
    getRates: () => ({ rates: { EGP: 50, SAR: 3.75, AED: 3.67, USD: 1 } }),
    dailyHistory: async () => {
      counters.history++;
      await sleep(10);
      return [1, 2, 3, 4, 5].map((i) => ({ date: `2026-12-0${i}`, value: 2340 + i * 10 }));
    },
    getCacheHistory: () => ({}),
    ...over,
  };
  const assetApp = { routes: {}, get(p, h) { this.routes[p] = h; } };
  const briefApp = { routes: {}, get(p, h) { this.routes[p] = h; } };
  mountCard({ app: assetApp, ...deps });
  mountBriefCard({ app: briefApp, ...deps });
  const asset = (cc, file, accept, query = {}) => {
    const res = fakeRes();
    return assetApp.routes["/api/card/:cc/:file"]({ params: { cc, file }, query, headers: { accept } }, res).then(() => res);
  };
  const brief = (accept, query = {}) => {
    const res = fakeRes();
    return briefApp.routes["/api/card/brief/today.png"]({ params: {}, query, headers: { accept } }, res).then(() => res);
  };
  return { counters, asset, brief };
}

test("20 concurrent identical asset-card PNGs render once", async () => {
  const { counters, asset } = mount();
  const rs = await Promise.all(Array.from({ length: 20 }, () => asset("EG", "gold.png", IMG_ACCEPT)));
  assert.equal(counters.overview, 1);
  assert.equal(counters.history, 1);
  assert.equal(counters.limited, 1);
  for (const r of rs) {
    assert.equal(r.statusCode, 200);
    assert.equal(r.headers["Content-Type"], "image/png");
    assert.ok(Buffer.compare(r.body, rs[0].body) === 0, "byte-identical PNG for every waiter");
  }
  assert.deepEqual([...rs[0].body.subarray(0, 4)], [0x89, 0x50, 0x4e, 0x47], "PNG magic");
  // Sequential repeat is a plain cache hit: still no new work or charge.
  const again = await asset("EG", "gold.png", IMG_ACCEPT);
  assert.equal(again.statusCode, 200);
  assert.equal(counters.overview, 1);
  assert.equal(counters.limited, 1);
});

test("concurrent identical brief-card PNGs render once", async () => {
  const { counters, brief } = mount();
  const rs = await Promise.all(Array.from({ length: 10 }, () => brief(IMG_ACCEPT)));
  assert.equal(counters.overview, 1);
  assert.equal(counters.limited, 1);
  for (const r of rs) {
    assert.equal(r.statusCode, 200);
    assert.ok(Buffer.compare(r.body, rs[0].body) === 0);
  }
});

test("distinct keys are not coalesced", async () => {
  const { counters, asset } = mount();
  const rs = await Promise.all(["EG", "SA", "AE"].map((cc) => asset(cc, "gold.png", IMG_ACCEPT)));
  assert.equal(counters.overview, 3);
  assert.equal(counters.limited, 3);
  for (const r of rs) assert.equal(r.statusCode, 200);
});

test("leader 404: one waiter retries, the rest join the retry", async () => {
  let calls = 0;
  const { counters, asset } = mount({
    getOverview: async () => {
      calls++;
      await sleep(20);
      return calls === 1
        ? { items: {} }
        : { items: { GOLD: { price: 2400, changePct: 1.25, t: T } } };
    },
  });
  const rs = await Promise.all(Array.from({ length: 5 }, () => asset("EG", "gold.png", HTML_ACCEPT)));
  assert.equal(calls, 2, "leader + exactly one retry");
  assert.equal(counters.limited, 2, "only the two producers are charged");
  assert.deepEqual(rs.map((r) => r.statusCode).sort(), [200, 200, 200, 200, 404]);
});

test("limited PNG clients still 429 without producing; limited HTML coalesces", async () => {
  const png = mount({ limited: () => true });
  const rs = await Promise.all(Array.from({ length: 3 }, () => png.asset("EG", "gold.png", IMG_ACCEPT)));
  for (const r of rs) assert.equal(r.statusCode, 429);
  assert.equal(png.counters.overview, 0);

  let limitedCalls = 0;
  const html = mount({ limited: () => { limitedCalls++; return true; } });
  const pages = await Promise.all(Array.from({ length: 5 }, () => html.asset("EG", "gold.png", HTML_ACCEPT)));
  for (const r of pages) {
    assert.equal(r.statusCode, 200);
    assert.match(r.headers["Content-Type"], /^text\/html/);
    assert.equal(r.body, pages[0].body);
  }
  assert.equal(html.counters.overview, 1);
  assert.equal(limitedCalls, 1, "waiters are served like cache hits, uncharged");
});

test("in-flight map is capped: past the cap renders proceed uncoalesced", async () => {
  let overview = 0;
  let release;
  const gate = new Promise((r) => { release = r; });
  const { asset } = mount({
    getOverview: async () => { overview++; await gate; return { items: {} }; },
  });
  const slugs = CATALOG.slice(0, CARD_INFLIGHT_MAX + 1).map((c) => c.slug);
  assert.equal(new Set(slugs).size, CARD_INFLIGHT_MAX + 1);
  const pending = slugs.map((slug) => asset("EG", `${slug}.png`, HTML_ACCEPT));
  // A duplicate of the (cap+1)-th key: that leader could not be
  // registered, so the duplicate produces its own attempt instead of
  // joining — the map never grows past the cap behind a hung upstream.
  pending.push(asset("EG", `${slugs[CARD_INFLIGHT_MAX]}.png`, HTML_ACCEPT));
  for (let i = 0; i < 100 && overview < CARD_INFLIGHT_MAX + 2; i++) await sleep(10);
  assert.equal(overview, CARD_INFLIGHT_MAX + 2);
  release();
  const rs = await Promise.all(pending);
  for (const r of rs) assert.equal(r.statusCode, 404, "no price in stub overview");
  assert.equal(overview, CARD_INFLIGHT_MAX + 2, "no waiter retries after the 404s");
});
