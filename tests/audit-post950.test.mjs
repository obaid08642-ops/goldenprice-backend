// Post-950 deep audit batch (2027-01-02). Remaining defects found by
// inspection, owner-only items excluded (AdSense ids 0/29, device
// proof 0/2, network codes, FCM/APNs owner config):
// 1 Email + Telegram price alerts had NO crossing latch (push/native
//   did): a recross during a mail/bot outage lost the alert forever,
//   and their plain 10-attempt counter killed it for the process
//   lifetime (push/native cap = 24h cooldown via alert-attempts.js).
//   Telegram local alerts shared the permanent cap.
// 2 Native daily digest dedupe was an in-memory Set: duplicate digest
//   after every restart, unbounded growth, failed sends retried every
//   5 min all day with no backoff (web digest uses DB last_digest_date).
// 3 Ops stale-price email stamped its 24h dedupe BEFORE sending, so a
//   failed send suppressed the same incident set for a day.
// 4 ?list= on /api/crypto|metals|energy unbounded (arbitrary-size
//   response) and ?list[]=x crashed .split into a 500; /api/fx
//   from/to same crash class and cross-rate carried no stale flag;
//   single-symbol gold/silver/SLX/metals/oilgas/energy lacked stale.
// 5 /api/change had no rate limit and no period cap (999999999d hit
//   dailyHistory); history/chart/ticks accepted negative days/points/
//   hours (slice(-days) inversion, negative downsample step).
// 7 app-feel re-registered StatusBar twice per theme paint and the
//   app-shell guard was red on main (31/32, full suite 1092/1093):
//   plugin lookups now cached, guard expects each plugin once.
// 6 Admin refresh with an unknown target returned ok:true doing
//   nothing. Gateway per-IP credit refund into a fresh window drove
//   the count negative, granting extra credits.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const server = read("server.js");
const db = read("db.js");
const tg = read("telegram.js");
const gw = read("gateway/src/worker.js");

test("db: crossed_at for alerts+tg_alerts, last_digest_date, mark fns", () => {
  assert.match(db, /ALTER TABLE alerts ADD COLUMN IF NOT EXISTS crossed_at/);
  assert.match(db, /ALTER TABLE tg_alerts ADD COLUMN IF NOT EXISTS crossed_at/);
  assert.match(db, /ALTER TABLE push_tokens ADD COLUMN IF NOT EXISTS last_digest_date DATE/);
  assert.match(db, /export async function markAlertCrossed/);
  assert.match(db, /export async function markTgAlertCrossed/);
  assert.match(db, /token, crossed_at FROM alerts/);
  assert.match(db, /cc, crossed_at FROM tg_alerts/);
});

test("email alerts: latch, retire stale, backoff not permanent cap", () => {
  const fn = server.slice(server.indexOf("async function checkPriceAlerts"), server.indexOf("let alertPassRunning"));
  assert.ok(!fn.includes("if (!RESEND_API_KEY) return;"), "latch stamps even while mail unconfigured");
  assert.match(fn, /markAlertCrossed\(a\.id\)/);
  assert.match(fn, /LATCH_MAX_AGE_MS/);
  assert.match(fn, /attemptDue\(alertAttempts, a\.id, nowMs\)/);
  assert.match(fn, /recordAttemptFailure\(alertAttempts/);
  assert.ok(!fn.includes(">= 10"), "no permanent attempt cap");
});

test("telegram alerts: latch + cooldown attempts (incl. local)", () => {
  const fn = tg.slice(tg.indexOf("async function checkTgAlerts"));
  assert.match(fn, /alertStore\.markCrossed\(a\.id\)/);
  assert.match(fn, /attemptDue\(tgAlertAttempts, a\.id, nowMs\)/);
  assert.match(fn, /recordAttemptFailure\(tgAlertAttempts/);
  assert.ok(!tg.includes(">= 10) continue"), "no permanent cap anywhere in telegram alerts");
  assert.match(tg, /attemptDue\(localAlertAttempts, a\.id\)/);
  assert.match(server, /markCrossed: markTgAlertCrossed/);
});

test("native digest: DB dedupe + backoff, no in-memory sent Set", () => {
  assert.ok(!server.includes("nativeDigestSent"), "unbounded restart-losing Set gone");
  const fn = server.slice(server.indexOf("async function checkNativeDigests"), server.indexOf("mountClients("));
  assert.match(fn, /last_digest_date IS NULL OR last_digest_date </);
  assert.match(fn, /UPDATE push_tokens SET last_digest_date/);
  assert.match(fn, /attemptDue\(nativeDigestAttempts, key\)/);
  assert.match(fn, /recordAttemptFailure\(nativeDigestAttempts/);
  assert.match(fn, /nativeDigestAttempts\.delete\(k\)/, "attempt keys pruned to today");
});

test("ops alert email: dedupe stamped only after successful send", () => {
  const fn = server.slice(server.indexOf("async function checkAlerts()"), server.indexOf('app.post("/api/admin/refresh"'));
  const sendAt = fn.indexOf("await sendMail");
  const stampAt = fn.indexOf("lastAlertKey = key");
  assert.ok(sendAt > 0 && stampAt > sendAt, "stamp after send");
  assert.match(fn, /if \(ok\) \{ lastAlertKey = key;/);
});

test("list/fx inputs bounded + type-safe, stale flags present", () => {
  assert.match(server, /function parseSymbolList\(raw, fallback\)/);
  assert.equal((server.match(/parseSymbolList\(req\.query\.list,/g) || []).length, 3);
  assert.ok(!server.includes("(req.query.list ||"), "no unbounded raw list split");
  assert.match(server, /typeof req\.query\.from === "string"/);
  assert.match(server, /stale: !RATES\.updated \|\| Date\.now\(\) - RATES\.updated > 36/);
  for (const sym of ["GOLD", "SILVER", "SLX", "WTI", "BRENT", "NATGAS"])
    assert.ok(server.includes(`withStale(v, "${sym}")`), `${sym} carries stale`);
  assert.match(server, /withStale\(v, metal\)/);
  assert.match(server, /withStale\(v, n\)/);
});

test("change/history/chart/ticks numeric bounds + rate limit", () => {
  const ch = server.slice(server.indexOf('app.get("/api/change/:symbol"'), server.indexOf("// ---------- existing APIs"));
  assert.match(ch, /limited\(clientIp\(req\), "change", 120/);
  assert.match(ch, /> 3650/);
  assert.match(server, /Math\.max\(1, Number\(req\.query\.days\) \|\| 365\)/);
  assert.match(server, /Math\.max\(1, Number\(req\.query\.points\) \|\| 400\)/);
  assert.match(server, /Math\.max\(1, Number\(req\.query\.hours\) \|\| 24\)/);
});

test("admin refresh unknown target is 400, gateway refund clamps at 0", () => {
  assert.match(server, /unknown refresh target/);
  assert.match(gw, /e\.n = Math\.max\(0, e\.n \+ add\)/);
  assert.match(gw, /if \(add > 0 && e\.n \+ add > cap\) return false;/);
});
