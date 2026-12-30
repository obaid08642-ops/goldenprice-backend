// ops-budget.js — Phase 4 free-tier budget math + alert evaluation (pure).
// Governing caps (audit 10, verified 2026-12-31): Render free egress
// 5 GB/month (suspension past it without a card), Cloudflare Workers +
// Pages Functions 100k requests/day account-wide. Owner rules: alert at
// 70% of Render egress; operate Cloudflare inside an 80k/day budget
// (20k reserve). Snapshot push cadence measured 2026-12-31: one bundled
// payload for ALL assets, 17,228 B gzip live.
export const RENDER_EGRESS_CAP_BYTES = 5e9;
export const RENDER_ALERT_RATIO = 0.7;
export const CF_DAILY_CAP = 100_000;
export const CF_OPERATING_BUDGET = 80_000;
export const CF_CRITICAL = 95_000;
export const SNAPSHOT_GZIP_BYTES = 17_228;
export const SAFE_SIDE_RATIO = 0.02; // owner: keep 1-2% untouched reserve

/** Monthly egress of pushing one bundled snapshot every `intervalSec`. */
export function snapshotPushMonthlyBytes(intervalSec, bytes = SNAPSHOT_GZIP_BYTES, days = 30) {
  if (!(intervalSec > 0) || !(bytes > 0)) return Infinity;
  return bytes * ((days * 24 * 3600) / intervalSec);
}

/** Fastest cadence (from candidates) whose push + other egress fits the
 *  cap minus the safe-side reserve. Returns null if even the slowest
 *  candidate breaks the budget (caller must shed other egress). */
export function choosePushInterval({ otherMonthlyBytes = 0.85e9, bytes = SNAPSHOT_GZIP_BYTES,
  candidates = [10, 15, 20, 30, 45, 60, 90, 120] } = {}) {
  const usable = RENDER_EGRESS_CAP_BYTES * (1 - SAFE_SIDE_RATIO) - otherMonthlyBytes;
  for (const sec of candidates) {
    if (snapshotPushMonthlyBytes(sec, bytes) <= usable) return sec;
  }
  return null;
}

/** Adaptive backoff: 15s normal; projected pace past 70% of cap -> 30s;
 *  past 90% -> 60s. Never faster than the budget-chosen interval. */
export function adaptiveInterval({ projectedMonthlyBytes = 0, baseSec = 15 } = {}) {
  const ratio = projectedMonthlyBytes / RENDER_EGRESS_CAP_BYTES;
  if (ratio > 0.9) return Math.max(baseSec, 60);
  if (ratio > RENDER_ALERT_RATIO) return Math.max(baseSec, 30);
  return baseSec;
}

/** Evaluate both budgets. Inputs are owner/monitor supplied numbers
 *  (dashboard readings or counters); missing input = unknown, never ok. */
export function evaluateBudgets({ renderBytesMonth = null, renderProjectedBytes = null,
  cfRequestsToday = null } = {}) {
  const alerts = [];
  const renderRatio = renderBytesMonth == null ? null : renderBytesMonth / RENDER_EGRESS_CAP_BYTES;
  const projectedRatio = renderProjectedBytes == null ? null
    : renderProjectedBytes / RENDER_EGRESS_CAP_BYTES;
  if (renderRatio == null && projectedRatio == null) {
    alerts.push({ level: "unknown", code: "render-egress-unknown",
      text: "Render egress unknown: read the dashboard value; do not assume headroom." });
  } else if (Math.max(renderRatio ?? 0, projectedRatio ?? 0) >= 0.9) {
    alerts.push({ level: "critical", code: "render-egress-90",
      text: "Render egress at/above 90% of the 5GB free cap (actual or projected): back push to 60s, shed tail egress now." });
  } else if (Math.max(renderRatio ?? 0, projectedRatio ?? 0) >= RENDER_ALERT_RATIO) {
    alerts.push({ level: "warn", code: "render-egress-70",
      text: "Render egress at/above 70% of the 5GB free cap (actual or projected): back push to 30s and inspect tail egress." });
  }
  if (cfRequestsToday == null) {
    alerts.push({ level: "unknown", code: "cf-requests-unknown",
      text: "Cloudflare requests today unknown: read Workers+Functions analytics; budget is 80k/day of the 100k cap." });
  } else if (cfRequestsToday >= CF_CRITICAL) {
    alerts.push({ level: "critical", code: "cf-requests-95k",
      text: "Cloudflare at/above 95k requests today: error 1027 imminent until 00:00 UTC; shed Functions, check key-burning." });
  } else if (cfRequestsToday >= CF_OPERATING_BUDGET) {
    alerts.push({ level: "warn", code: "cf-requests-80k",
      text: "Cloudflare at/above the 80k/day operating budget: reserve is being spent; find the consumer before the 100k cap." });
  }
  return {
    ok: alerts.every((a) => a.level === "unknown") && alerts.length === 0,
    alerts,
    render: { bytesMonth: renderBytesMonth, projectedBytes: renderProjectedBytes,
      ratio: renderRatio, projectedRatio, capBytes: RENDER_EGRESS_CAP_BYTES,
      alertAtBytes: RENDER_EGRESS_CAP_BYTES * RENDER_ALERT_RATIO },
    cloudflare: { requestsToday: cfRequestsToday, operatingBudget: CF_OPERATING_BUDGET, cap: CF_DAILY_CAP },
    recommendedPushSec: adaptiveInterval({ projectedMonthlyBytes: renderProjectedBytes ?? renderBytesMonth ?? 0 }),
  };
}

/** Subscriber capacity inside the 80k operating budget for a polling
 *  pattern (one bundled request serves all assets; asset count does not
 *  multiply requests). */
export function subscriberCapacity(requestsPerDayEach, budget = CF_OPERATING_BUDGET) {
  if (!(requestsPerDayEach > 0)) return 0;
  return Math.floor(budget / requestsPerDayEach);
}
