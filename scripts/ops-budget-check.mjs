#!/usr/bin/env node
// ops-budget-check.mjs — budget monitor entry point (cron/robot friendly).
// Inputs are explicit numbers (dashboard readings or counters), never
// scraped from production by this script:
//   RENDER_EGRESS_BYTES_MONTH, RENDER_EGRESS_PROJECTED_BYTES,
//   CF_REQUESTS_TODAY  (Workers + Pages Functions combined)
// Alert delivery is env-gated: OPS_ALERT_WEBHOOK_URL receives a POST
// only when set AND an alert fires. Exit 0 ok/unknown, 1 warn, 2 critical.
import { evaluateBudgets } from "../ops-budget.js";

const num = (k) => { const v = Number(process.env[k]); return process.env[k] && Number.isFinite(v) ? v : null; };
const result = evaluateBudgets({
  renderBytesMonth: num("RENDER_EGRESS_BYTES_MONTH"),
  renderProjectedBytes: num("RENDER_EGRESS_PROJECTED_BYTES"),
  cfRequestsToday: num("CF_REQUESTS_TODAY"),
});
console.log(JSON.stringify(result, null, 2));
const worst = result.alerts.some((a) => a.level === "critical") ? 2
  : result.alerts.some((a) => a.level === "warn") ? 1 : 0;
if (worst > 0 && process.env.OPS_ALERT_WEBHOOK_URL) {
  const res = await fetch(process.env.OPS_ALERT_WEBHOOK_URL, { method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ text: result.alerts.map((a) => `[${a.level}] ${a.text}`).join("\n"),
      recommendedPushSec: result.recommendedPushSec }) });
  if (!res.ok) console.error(`alert webhook HTTP ${res.status}`);
}
process.exit(worst);
