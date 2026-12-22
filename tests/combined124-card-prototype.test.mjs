// Package 124 (card-prototype): share-card lookup maps were plain objects,
// so a prototype-colliding slug ("constructor", "toString", "__proto__")
// resolved through Object.prototype to a truthy non-asset, passed the
// documented 404 check, then threw in availableUnits outside the
// handler's try — a made-up card URL 500'd/hung instead of 404.
// Fix: null-prototype maps (BY_SLUG/BY_SYM/CC_CUR/UNIT_EN/costsFuel/
// goldPremium). Real slugs/countries render exactly as before.
// Run: node --test tests/combined124-card-prototype.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { mountCard } from "../card.js";

function fakeRes() {
  return {
    statusCode: 200, headers: {}, body: null,
    set(h) { Object.assign(this.headers, h); return this; },
    status(c) { this.statusCode = c; return this; },
    json(o) { this.body = o; return this; },
    send(b) { this.body = b; return this; },
  };
}
function mount() {
  const app = { routes: {}, get(p, h) { this.routes[p] = h; } };
  mountCard({
    app,
    limited: () => false,
    clientIp: () => "127.0.0.1",
    getOverview: async () => ({ items: { GOLD: { price: 2400, changePct: 1.25, t: Date.UTC(2026, 11, 5) } } }),
    getRates: () => ({ rates: { EGP: 50, USD: 1 } }),
    dailyHistory: async () => [],
    getCacheHistory: () => ({}),
  });
  return (cc, file) => {
    const res = fakeRes();
    return app.routes["/api/card/:cc/:file"](
      { params: { cc, file }, query: {}, headers: { accept: "text/html" } }, res).then(() => res);
  };
}

test("prototype-colliding slugs answer 404, never throw", async () => {
  const card = mount();
  for (const slug of ["constructor", "toString", "hasOwnProperty", "__proto__", "valueOf", "no-such-asset"]) {
    const res = await card("EG", `${slug}.png`);
    assert.equal(res.statusCode, 404, slug);
    assert.deepEqual(res.body, { error: "not found" }, slug);
    const share = await card("EG", slug);
    assert.equal(share.statusCode, 404, `share ${slug}`);
  }
});

test("unknown country answers 404; real gold card still renders", async () => {
  const card = mount();
  assert.equal((await card("XX", "gold.png")).statusCode, 404);
  const ok = await card("EG", "gold.png");
  assert.equal(ok.statusCode, 200);
  assert.match(ok.headers["Content-Type"], /^text\/html/);
  assert.match(String(ok.body), /gold\.png/);
});
