import test from "node:test";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import {
  validateNativeAlert, tokenHashOf, isTokenHash, crossed,
  nativeAlertPayload, checkNativeAlerts, NATIVE_ALERTS_DDL,
} from "../native-price-alerts.js";

const BY_SYM = { GOLD: { slug: "gold" }, BTC: { slug: "bitcoin", tail: true } };
const TOKEN = "fcm-token-".padEnd(40, "x");
const good = { token: TOKEN, platform: "android", sym: "gold", dir: "above", target: 3000, label: "3000", lang: "ar", cc: "eg" };

test("validate: accepts contract payload, normalises sym/cc, hashes token", () => {
  const r = validateNativeAlert(good, BY_SYM);
  assert.equal(r.ok, true);
  assert.equal(r.value.sym, "GOLD");
  assert.equal(r.value.cc, "EG");
  assert.equal(r.value.tokenHash, tokenHashOf(TOKEN));
  assert.ok(isTokenHash(r.value.tokenHash));
});

test("validate: rejects short/overlong token, web platform, unknown sym, bad target", () => {
  for (const bad of [
    { ...good, token: "short" },
    { ...good, token: "x".repeat(513) },
    { ...good, platform: "web" },
    { ...good, sym: "NOPE" },
    { ...good, target: 0 },
    { ...good, target: "abc" },
    null, undefined, "x",
  ]) assert.equal(validateNativeAlert(bad, BY_SYM).ok, false, JSON.stringify(bad));
});

test("crossed: above/below boundaries, non-finite price never fires", () => {
  assert.ok(crossed("above", 3000, 3000));
  assert.ok(!crossed("above", 2999.99, 3000));
  assert.ok(crossed("below", 3000, 3000));
  assert.ok(!crossed("below", null, 3000));
  assert.ok(!crossed("above", NaN, 3000));
});

test("payload: ar/en strings match web-push wording, url passed through", () => {
  const ar = nativeAlertPayload({ dir: "below", target: 5, label: "5 EGP", lang: "ar" }, "Gold", "https://radarprice.org/ar/eg/");
  assert.match(ar.title, /تنبيه سعر: Gold انخفض دون 5 EGP/);
  const en = nativeAlertPayload({ dir: "above", target: 5, label: "", lang: "fr" }, "Gold", "https://radarprice.org/en/us/gold/");
  assert.match(en.title, /Price alert: Gold rose above 5/);
});

test("check: fires once, prunes dead token, caps transient failures", async () => {
  const rows = [
    { id: 1, token: TOKEN, sym: "GOLD", dir: "above", target: 3000, label: "3000", lang: "en", cc: "US" },
    { id: 2, token: "dead".padEnd(40, "y"), sym: "GOLD", dir: "above", target: 3000, label: "", lang: "en", cc: "US" },
    { id: 3, token: TOKEN, sym: "BTC", dir: "below", target: 1, label: "", lang: "en", cc: "US" },
    { id: 4, token: TOKEN, sym: "GOLD", dir: "below", target: 1, label: "", lang: "en", cc: "US" },
  ];
  const fired = [], pruned = [], attempts = new Map([[3, 10]]);
  const stats = await checkNativeAlerts({
    rows, prices: { GOLD: { price: 3100 }, BTC: 0.5 }, attempts,
    send: async (row) => row.id === 2 ? { ok: false, invalidToken: true } : { ok: true },
    markFired: async (id) => fired.push(id),
    pruneToken: async (t) => pruned.push(t),
    pathFor: (lang, cc, sym) => `/${lang}/${String(cc).toLowerCase()}/${sym.toLowerCase()}/`,
    nameFor: (s) => s,
  });
  assert.deepEqual(fired, [1]); // id3 attempt-capped, id4 not crossed
  assert.equal(pruned.length, 1);
  assert.deepEqual(stats, { checked: 2, fired: 1, failed: 0, pruned: 1, skipped: 2, deferred: 0, latched: 0, expired: 0 });
});

test("DDL: cascade from push_tokens, active index, dir/target checks", () => {
  assert.match(NATIVE_ALERTS_DDL, /REFERENCES push_tokens\(token\) ON DELETE CASCADE/);
  assert.match(NATIVE_ALERTS_DDL, /WHERE fired_at IS NULL/);
});

test("wiring pins: routes, table, firing pass and app bell stay connected", () => {
  const read = (rel) => readFileSync(new URL(`../${rel}`, import.meta.url), "utf8");
  const server = read("server.js"), db = read("db.js");
  const live = read("web/src/scripts/live.ts"), push = read("web/src/scripts/push.ts");
  const guards = read("web/scripts/run-postbuild-guards.mjs");
  for (const needle of [
    'app.post("/api/push/native-alerts"', 'app.get("/api/push/native-alerts"',
    'app.delete("/api/push/native-alerts/:id"', "checkNativePriceAlerts()",
    // Phase 5: prefs/quiet/token-kind gates live inside checkNativeAlerts
    't.platform, t.token_kind',
  ]) assert.ok(server.includes(needle), `server.js missing ${needle}`);
  assert.ok(db.includes("CREATE TABLE IF NOT EXISTS native_alerts"), "db.js missing native_alerts DDL");
  assert.ok(live.includes("native-alerts") && live.includes("nativeAlertToken"), "live.ts bell not wired to native alerts");
  assert.ok(push.includes("export async function nativeAlertToken"), "push.ts missing nativeAlertToken");
  assert.ok(guards.includes('"check-visibility-surfaces.mjs"'), "visibility guard not in postbuild runner");
});
