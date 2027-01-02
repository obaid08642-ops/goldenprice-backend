// observability.js — Phase 6 slice B: structured logging, error-tracking
// hooks, uptime/freshness evaluation, conversion + ad-attribution registry.
// Everything external is env-gated and fail-silent: observability must
// never break the product, and secrets/PII must never reach a log line.

const SECRET_KEY = /(secret|token|password|passwd|api[_-]?key|authorization|cookie|dsn|webhook|email|endpoint|subscription)/i;

export function redact(value, depth = 0) {
  if (depth > 4) return "[depth]";
  if (value == null || typeof value === "number" || typeof value === "boolean") return value;
  if (typeof value === "string") return value.length > 500 ? value.slice(0, 500) + "…" : value;
  if (Array.isArray(value)) return value.slice(0, 20).map((v) => redact(v, depth + 1));
  if (typeof value === "object") {
    const out = {};
    for (const [k, v] of Object.entries(value).slice(0, 40)) {
      out[k] = SECRET_KEY.test(k) ? "[redacted]" : redact(v, depth + 1);
    }
    return out;
  }
  return String(value);
}

export function logLine(level, event, fields = {}, now = Date.now()) {
  return JSON.stringify({ ts: new Date(now).toISOString(), level, event, ...redact(fields) });
}

export function createLogger({ sink = console, structured = process.env.LOG_FORMAT === "json" } = {}) {
  const emit = (level) => (event, fields) => {
    try {
      const line = structured ? logLine(level, event, fields) : `[${level}] ${event}${fields ? " " + JSON.stringify(redact(fields)) : ""}`;
      (sink[level] || sink.log).call(sink, line);
    } catch { /* logging never throws */ }
  };
  return { info: emit("info"), warn: emit("warn"), error: emit("error") };
}

// Error tracking: generic webhook (Sentry-compatible relays, Slack, own
// collector). Env-gated: no ERROR_WEBHOOK_URL = no network, ever.
export function errorTrackerConfig(env = process.env) {
  const url = env.ERROR_WEBHOOK_URL || "";
  let valid = false;
  try { valid = new URL(url).protocol === "https:"; } catch { valid = false; }
  return { enabled: valid, url: valid ? url : "", sampleRate: Math.min(1, Math.max(0, Number(env.ERROR_SAMPLE_RATE ?? 1) || 0)) };
}

export function createErrorTracker({ env = process.env, fetchImpl = globalThis.fetch, random = Math.random } = {}) {
  const cfg = errorTrackerConfig(env);
  let sent = 0, dropped = 0, failed = 0;
  async function capture(err, context = {}) {
    if (!cfg.enabled) { dropped++; return { sent: false, reason: "disabled" }; }
    if (random() > cfg.sampleRate) { dropped++; return { sent: false, reason: "sampled" }; }
    try {
      const r = await fetchImpl(cfg.url, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ts: new Date().toISOString(), service: "radarprice-backend",
          error: { name: err?.name || "Error", message: String(err?.message || err).slice(0, 500),
                   stack: String(err?.stack || "").split("\n").slice(0, 8).join("\n") },
          context: redact(context) }),
        signal: AbortSignal.timeout(5000),
      });
      try { r.body?.cancel?.()?.catch?.(() => {}); } catch { /* dispose */ }
      if (r.ok) { sent++; return { sent: true }; }
      failed++; return { sent: false, reason: `http-${r.status}` };
    } catch { failed++; return { sent: false, reason: "network" }; }
  }
  return { capture, config: { enabled: cfg.enabled, sampleRate: cfg.sampleRate }, stats: () => ({ sent, dropped, failed }) };
}

// Uptime/freshness evaluation (pure; used by scripts/uptime-check.mjs and
// testable offline). Weekend/delayed honesty: stale majors degrade, a
// dead health endpoint or ancient cache is down.
export function evaluateHealth({ health, status, now = Date.now(), maxCacheAgeMs = 30 * 60e3 } = {}) {
  const problems = [];
  if (!health || health.ok !== true) problems.push("health endpoint not ok");
  if (health?.data?.degraded) problems.push("BTC/ETH majors stale (degraded)");
  if (status && typeof status.cacheAgeMs === "number" && status.cacheAgeMs > maxCacheAgeMs)
    problems.push(`price cache age ${Math.round(status.cacheAgeMs / 60000)}m exceeds ${Math.round(maxCacheAgeMs / 60000)}m`);
  if (status && status.dbEnabled === false) problems.push("database disabled");
  const down = problems.some((p) => p.startsWith("health") || p.startsWith("price cache"));
  return { state: down ? "down" : problems.length ? "degraded" : "ok", problems, at: new Date(now).toISOString() };
}

// Alert dispatch with per-key cooldown (webhook env-gated, reuse
// OPS_ALERT_WEBHOOK_URL from Phase 4 budget monitors).
export function createAlerter({ env = process.env, fetchImpl = globalThis.fetch, cooldownMs = 6 * 3600e3, now = Date.now } = {}) {
  const url = env.OPS_ALERT_WEBHOOK_URL || "";
  let valid = false; try { valid = new URL(url).protocol === "https:"; } catch { valid = false; }
  const last = new Map();
  async function alert(key, text) {
    if (!valid) return { sent: false, reason: "disabled" };
    if (last.has(key) && now() - last.get(key) < cooldownMs) return { sent: false, reason: "cooldown" };
    try {
      const r = await fetchImpl(url, { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ts: new Date(now()).toISOString(), key, text: String(text).slice(0, 1000) }),
        signal: AbortSignal.timeout(5000) });
      try { r.body?.cancel?.()?.catch?.(() => {}); } catch { /* dispose */ }
      if (r.ok) {
        last.set(key, now());
        // Bounded: keys are internal today, but an unbounded cooldown
        // map is a leak waiting for a caller-controlled key.
        while (last.size > 1000) last.delete(last.keys().next().value);
        return { sent: true };
      }
      return { sent: false, reason: `http-${r.status}` };
    } catch { return { sent: false, reason: "network" }; }
  }
  return { alert, enabled: valid };
}

// Conversion events: the canonical names GA4 + server logs share. Params
// carry product dimensions only (plan, method, asset) — never email,
// price targets or key material (enforced by redact + allowlist below).
export const CONVERSION_EVENTS = Object.freeze({
  key_signup: ["plan", "method"],
  purchase: ["plan", "provider", "value", "currency"],
  alert_create: ["method", "asset"],
});
export function conversionParams(event, params = {}) {
  const allowed = CONVERSION_EVENTS[event];
  if (!allowed) return null;
  const out = {};
  for (const k of allowed) if (params[k] != null && ["string", "number"].includes(typeof params[k])) out[k] = params[k];
  return out;
}

// Ad-revenue attribution: client telemetry (rp_ad_*) carries slot/network/
// page dimensions; revenue itself comes from network dashboards and is
// joined on (date, network, slot) — this aggregator shapes the client
// side so the join is possible. It never invents revenue figures.
export function aggregateAdTelemetry(records = []) {
  const by = new Map();
  for (const r of records) {
    if (!r || typeof r !== "object") continue;
    const key = `${r.net || "?"}|${r.slot || "?"}|${r.page || "?"}`;
    const row = by.get(key) || { network: r.net || "?", slot: r.slot || "?", page: r.page || "?",
      assigned: 0, filled: 0, viewable: 0, collapse: 0 };
    // Allowlist, not row[ev] != null: ev="network" turned the label into
    // NaN and "__proto__"/"constructor" resolved through the prototype.
    if (["assigned", "filled", "viewable", "collapse"].includes(r.ev)) row[r.ev]++;
    by.set(key, row);
  }
  return [...by.values()].map((r) => ({ ...r,
    fillRate: r.assigned ? +(r.filled / r.assigned).toFixed(3) : null,
    viewRate: r.filled ? +(r.viewable / r.filled).toFixed(3) : null }));
}
