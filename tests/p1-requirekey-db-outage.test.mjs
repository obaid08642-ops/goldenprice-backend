// Phase 1 follow-up (audit H6): DB-outage key handling in requireKey.
// Before: a failed SELECT was indistinguishable from "no such key", so a
// database outage negative-cached VALID keys as 401 for 15 minutes, and a
// failed api_hits sum re-based day/month/byte quotas to zero (fresh
// allowance for everyone). Now: query-failed != row-absent; serve the
// stale cached row with counters untouched, or an honest 503; true
// negatives cache for 60 s only.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { mountClients } from "../clients.js";

const VALID = "gp_" + "a".repeat(36);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function harness({ keyTtl = 900000, negTtl = 60000, retry = 1 } = {}) {
  process.env.API_KEY_TTL_MS = String(keyTtl);
  process.env.API_KEY_NEG_TTL_MS = String(negTtl);
  process.env.API_KEY_DB_RETRY_MS = String(retry);
  const routes = [];
  const app = {
    use: () => {}, post: () => {}, put: () => {}, delete: () => {},
    get: (path, ...handlers) => routes.push({ path, handlers }),
  };
  const state = { client: "ok", hits: "ok", d: 0, m: 0, b: 0, selects: 0 };
  const sqlImpl = (strings) => {
    const q = strings.join("?");
    if (q.includes("FROM api_clients")) {
      state.selects++;
      if (state.client === "error") return Promise.reject(new Error("db down"));
      return Promise.resolve(state.client === "absent" ? []
        : [{ id: 1, plan: "free", scopes: ["gold"], status: "approved", expires_at: null, approved_at: null }]);
    }
    if (q.includes("FROM api_hits")) {
      if (state.hits === "error") return Promise.reject(new Error("db down"));
      return Promise.resolve([{ d: state.d, m: state.m, b: state.b }]);
    }
    return Promise.resolve([]);
  };
  mountClients({
    app, okAdmin: () => false, limited: () => false, clientIp: () => "1.2.3.4",
    EMAIL_RE: /@/, clean: (s) => String(s || ""), getOverview: async () => ({ items: {} }),
    getRates: async () => ({}), BY_SYM: {}, CATALOG: [], sendMail: async () => {}, sqlImpl,
  });
  const requireKey = routes.find((r) => r.path === "/v1/overview").handlers[0];
  const call = async (key = VALID) => {
    const res = { code: 200, body: null, headers: {},
      status(c) { this.code = c; return this; },
      json(b) { this.body = b; return this; },
      set(h) { Object.assign(this.headers, h); return this; } };
    let nexted = false;
    await requireKey({ headers: { "x-api-key": key }, path: "/v1/price", body: {} }, res, () => { nexted = true; });
    return { code: res.code, body: res.body, headers: res.headers, nexted };
  };
  return { call, state };
}

test("DB error on first sight is 503 storage_unavailable, never a 401, and is not negative-cached", async () => {
  const h = harness();
  h.state.client = "error";
  const r1 = await h.call();
  assert.equal(r1.code, 503);
  assert.equal(r1.body.code, "storage_unavailable");
  assert.equal(r1.nexted, false);
  h.state.client = "ok"; // DB recovers: the same key must work at once
  await sleep(5); // past the 1 ms retry throttle
  const r2 = await h.call();
  assert.equal(r2.nexted, true, "valid key was not negative-cached by the outage");
});

test("outage retries are throttled: second 503 costs no extra SELECT", async () => {
  const h = harness({ retry: 60000 });
  h.state.client = "error";
  assert.equal((await h.call()).code, 503);
  assert.equal((await h.call()).code, 503);
  assert.equal(h.state.selects, 1);
});

test("true negative (query ok, no row) is 401 and cached; short TTL lets a new key in", async () => {
  const h = harness({ negTtl: 1 });
  h.state.client = "absent";
  assert.equal((await h.call()).code, 401);
  h.state.client = "ok";
  await sleep(5); // past the shortened negative TTL (60 s in production)
  assert.equal((await h.call()).nexted, true);
});

test("stale row is served during an outage with quota bases and counters intact", async () => {
  const h = harness({ keyTtl: 1, retry: 1 });
  h.state.d = 1000; h.state.m = 1000; // free daily burst cap is 1050
  const r1 = await h.call();
  assert.equal(r1.nexted, true);
  assert.equal(r1.headers["X-RateLimit-Remaining-Day"], "49"); // 1050-1000-1
  await sleep(5); // snapshot expires, next call refreshes
  h.state.client = "error"; // DB outage at refresh time
  const r2 = await h.call();
  assert.equal(r2.nexted, true, "stale approved row keeps serving");
  // Bases NOT zeroed and the in-memory charge kept: 1050-(1000+1)-1 = 48.
  // The old code answered 1049 here (fresh allowance).
  assert.equal(r2.headers["X-RateLimit-Remaining-Day"], "48");
  await sleep(5);
  const r3 = await h.call();
  assert.equal(r3.headers["X-RateLimit-Remaining-Day"], "47", "counters keep accruing during the outage");
});

test("api_hits sum failure on first sight is 503, never zero quota bases", async () => {
  const h = harness();
  h.state.hits = "error";
  const r1 = await h.call();
  assert.equal(r1.code, 503);
  assert.equal(r1.nexted, false);
  h.state.hits = "ok"; h.state.d = 1000; h.state.m = 1000;
  await sleep(5);
  const r2 = await h.call();
  assert.equal(r2.nexted, true);
  assert.equal(r2.headers["X-RateLimit-Remaining-Day"], "49", "real persisted base, not zero");
});

test("api_hits sum failure with a stale row keeps stale bases", async () => {
  const h = harness({ keyTtl: 1, retry: 1 });
  h.state.d = 1000; h.state.m = 1000;
  assert.equal((await h.call()).headers["X-RateLimit-Remaining-Day"], "49");
  await sleep(5);
  h.state.hits = "error"; // client row reads fine, usage sum fails
  const r = await h.call();
  assert.equal(r.nexted, true);
  assert.equal(r.headers["X-RateLimit-Remaining-Day"], "48", "stale base + kept counter, not zeroed");
});

test("web companion: both developers pages stash before redirect and auto-check on payment=done", () => {
  for (const p of ["../web/src/pages/en/developers.astro", "../web/src/pages/[lang]/developers.astro"]) {
    const src = readFileSync(new URL(p, import.meta.url), "utf8");
    assert.match(src, /sessionStorage\.setItem\(STASH_KEY, JSON\.stringify\(\{ id: Number\(id\), statusToken:/, p);
    const stashAt = src.indexOf("stashCheckout(j.id, j.statusToken)");
    const redirectAt = src.indexOf("location.href = j.url");
    assert.ok(stashAt > -1 && redirectAt > stashAt, `${p}: stash happens before the checkout redirect`);
    assert.match(src, /q\.get\("payment"\) === "done"/, p);
    assert.match(src, /check\(String\(stash\.id\), stash\.statusToken\)/, p);
    assert.match(src, /if \(j\.status === "approved"\) clearStash\(\);/, p);
    assert.doesNotMatch(src, /[?&]token=\$\{[^}]*statusToken/, `${p}: status token never put in a URL`);
  }
});

test("payment_events DDL lives in db.js initDb; lazy guard stays in clients.js", () => {
  const db = readFileSync(new URL("../db.js", import.meta.url), "utf8");
  const initDb = db.slice(db.indexOf("export async function initDb"));
  assert.match(initDb, /CREATE TABLE IF NOT EXISTS payment_events \(/);
  assert.match(initDb, /UNIQUE \(provider, event_ref\)/);
  const clients = readFileSync(new URL("../clients.js", import.meta.url), "utf8");
  assert.match(clients, /ensureLedger = \(\) => \(ledgerReady \?\?= db`CREATE TABLE IF NOT EXISTS payment_events/);
});
