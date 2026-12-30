#!/usr/bin/env node
// Uptime/freshness probe for an external robot/cron (the same 5-minute
// pinger that keeps Render awake can run this). Env: UPTIME_BASE_URL
// (default https://api.radarprice.org), OPS_ALERT_WEBHOOK_URL optional.
// Exit 0 ok, 1 degraded, 2 down — cron can alert on non-zero.
import { evaluateHealth, createAlerter } from "../observability.js";

const base = (process.env.UPTIME_BASE_URL || "https://api.radarprice.org").replace(/\/$/, "");
async function get(p) {
  try { const r = await fetch(base + p, { signal: AbortSignal.timeout(15000) }); return r.ok ? await r.json() : null; }
  catch { return null; }
}
const [health, status] = await Promise.all([get("/api/health"), get("/api/status")]);
const verdict = evaluateHealth({ health, status });
console.log(JSON.stringify({ base, ...verdict }));
if (verdict.state !== "ok") {
  await createAlerter({}).alert(`uptime:${verdict.state}`, `Radar Price ${verdict.state}: ${verdict.problems.join("; ")}`);
}
process.exit(verdict.state === "ok" ? 0 : verdict.state === "degraded" ? 1 : 2);
