import test from "node:test"; import assert from "node:assert/strict";
import { briefWindow, buildDailyText, scheduledTelegram } from "../src/jobs/telegram.mjs";
import { isBillingPath, billingRefusal, simulateWebhook } from "../src/jobs/payments.mjs";
import { episodeManifest, scheduledVideo, videoConfigStatus } from "../src/jobs/video.mjs";
import { normalizePrefs, inQuiet, evaluateAlert, dispatchAlerts, hashToken } from "../src/jobs/alerts.mjs";
const ov = { assets: [{ symbol: "GOLD", price: 4300, changePct: 1.2 }, { symbol: "SILVER", price: 60 }] };
test("telegram window Riyadh + dedupe + off default", async () => {
  assert.equal((await scheduledTelegram({})).status, "off");
  const w = briefWindow(new Date("2026-12-25T06:00:00Z")); // 09:00 Riyadh Fri
  assert.equal(w.inWindow, true); assert.ok(w.weeklyKey);
  assert.match(buildDailyText({ overview: ov, date: w.date }), /GOLD: 4300/);
  let calls = 0; const seen = new Set();
  const env = { TELEGRAM_PARALLEL_ENABLED: "1", TELEGRAM_BOT_TOKEN: "t", TELEGRAM_CHANNEL_ID: "@x" };
  const fetch = async () => { calls++; return { ok: true, json: async () => ({ ok: true }) }; };
  const r1 = await scheduledTelegram(env, { now: "2026-12-25T06:00:00Z", overview: ov, fetch, seen });
  assert.equal(r1.status, "sent"); assert.equal(calls, 2);
  const r2 = await scheduledTelegram(env, { now: "2026-12-25T06:00:00Z", overview: ov, fetch, seen });
  assert.equal(r2.status, "deduped"); assert.equal(calls, 2);
});
test("payments refused + webhook simulation grants nothing", async () => {
  assert.ok(isBillingPath("/api/billing/checkout")); assert.ok(!isBillingPath("/api/overview"));
  assert.equal(billingRefusal().status, 501);
  const body = JSON.stringify({ id: "p1", amount: 10 });
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode("s"), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = [...new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(body)))].map(b => b.toString(16).padStart(2, "0")).join("");
  const seen = new Set();
  const r = await simulateWebhook({ provider: "paypal", body, signature: sig, secret: "s", seen });
  assert.equal(r.ok, true); assert.equal(r.wouldGrant, false);
  assert.equal((await simulateWebhook({ provider: "paypal", body, signature: sig, secret: "s", seen })).duplicate, true);
  assert.equal((await simulateWebhook({ provider: "paypal", body, signature: "00", secret: "s" })).reason, "bad-signature");
});
test("video manifest + blocked publish without KV/R2", async () => {
  assert.equal((await scheduledVideo({})).status, "off");
  const m = episodeManifest({ overview: ov, date: "2026-12-26" });
  assert.equal(m.scenes.length, 2); assert.equal(m.aiLabel, "platform-toggle-only");
  const r = await scheduledVideo({ VIDEO_PARALLEL_ENABLED: "1" }, { overview: ov, now: "2026-12-25T21:00:00Z" });
  assert.equal(r.status, "manifest-ready-publish-blocked");
  assert.equal(videoConfigStatus({ VIDEO_PARALLEL_ENABLED: "1", VIDEO_KV: {}, VIDEO_R2: {} }).ready, true);
});
test("alerts prefs/quiet/evaluate/dispatch dedupe", async () => {
  const prefs = normalizePrefs({ enabled: true, types: { alerts: true }, favorites: ["gold", "NOPE"], quiet: { enabled: true, start: "22:00", end: "07:00" } });
  assert.deepEqual(prefs.favorites, ["GOLD"]); assert.ok(inQuiet(prefs, "23:30")); assert.ok(!inQuiet(prefs, "12:00"));
  assert.ok(evaluateAlert({ symbol: "GOLD", direction: "above", threshold: 4000 }, 4300));
  assert.equal(evaluateAlert({ symbol: "NOPE", direction: "above", threshold: 1 }, 2), null);
  assert.equal((await dispatchAlerts({}, {})).status, "off");
  const sent = []; const seen = new Set();
  const deps = { prefs, hhmm: "12:00", day: "2026-12-26", prices: { GOLD: 4300 }, seen,
    subscriptions: [{ token: "tok123", lang: "ar", alerts: [{ symbol: "GOLD", direction: "above", threshold: 4000 }] }],
    send: async p => sent.push(p) };
  const r = await dispatchAlerts({ ALERTS_PARALLEL_ENABLED: "1" }, deps);
  assert.equal(r.sent, 1); assert.equal(sent[0].message.token, "tok123");
  assert.equal((await dispatchAlerts({ ALERTS_PARALLEL_ENABLED: "1" }, deps)).deduped, 1);
  assert.ok(!(await hashToken("tok123")).includes("tok123"));
  assert.equal((await dispatchAlerts({ ALERTS_PARALLEL_ENABLED: "1" }, { ...deps, hhmm: "23:00" })).status, "quiet-deferred");
});
