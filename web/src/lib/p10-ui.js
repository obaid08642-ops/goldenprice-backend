// Phase 10 UI/app pure helpers (shared web + app shell, unit-tested).
// No network, no storage access here: callers own side effects.

export const SHARE_NETWORKS = ["x", "whatsapp", "telegram", "facebook"];

/** Explicit share intents for 4 networks. Only https Radar Price URLs. */
export function shareIntents(url, title) {
  let u;
  try { u = new URL(String(url || "")); } catch { return []; }
  if (u.protocol !== "https:") return [];
  const text = String(title || "").slice(0, 240);
  const e = encodeURIComponent;
  return [
    { id: "x", label: "X", href: `https://twitter.com/intent/tweet?text=${e(text)}&url=${e(u.href)}` },
    { id: "whatsapp", label: "WhatsApp", href: `https://wa.me/?text=${e(`${text} ${u.href}`.trim())}` },
    { id: "telegram", label: "Telegram", href: `https://t.me/share/url?url=${e(u.href)}&text=${e(text)}` },
    { id: "facebook", label: "Facebook", href: `https://www.facebook.com/sharer/sharer.php?u=${e(u.href)}` },
  ];
}

/**
 * Chart text alternative: a factual summary a screen reader (or a
 * no-canvas visitor) can use instead of the visual chart. Points are
 * {t, v} or plain numbers; invalid points are dropped, never invented.
 */
export function chartTextSummary(points, fmt = (n) => String(n)) {
  const vals = (Array.isArray(points) ? points : [])
    .map((p) => (p && typeof p === "object" ? Number(p.v ?? p.close ?? p.price) : Number(p)))
    .filter((v) => Number.isFinite(v) && v > 0);
  if (!vals.length) return null;
  const first = vals[0], last = vals[vals.length - 1];
  const high = Math.max(...vals), low = Math.min(...vals);
  const changePct = first ? ((last - first) / first) * 100 : 0;
  return {
    count: vals.length, first, last, high, low, changePct,
    direction: changePct > 0.005 ? "up" : changePct < -0.005 ? "down" : "flat",
    text: `${fmt(first)} → ${fmt(last)} (${changePct >= 0 ? "+" : ""}${changePct.toFixed(2)}%), high ${fmt(high)}, low ${fmt(low)}, ${vals.length} points`,
  };
}

/** Usage dashboard view-model from GET /v1/usage (credits, not requests). */
export function usageSummary(u) {
  if (!u || typeof u !== "object") return null;
  const pct = (used, limit) => (Number.isFinite(used) && Number.isFinite(limit) && limit > 0
    ? Math.min(100, Math.round((used / limit) * 1000) / 10) : null);
  return {
    plan: String(u.plan || "free"),
    scopes: Array.isArray(u.scopes) ? u.scopes.map(String) : [],
    usedToday: u.usedToday ?? null, dailyLimit: u.dailyBurstLimit ?? null,
    dayPct: pct(u.usedToday, u.dailyBurstLimit),
    usedMonth: u.usedThisMonth ?? null, monthlyLimit: u.monthlyLimit ?? null,
    monthPct: pct(u.usedThisMonth, u.monthlyLimit),
    perMinute: u.perMinute ?? null,
    bandwidthMB: Number.isFinite(u.bandwidthUsedBytesThisMonth)
      ? Math.round((u.bandwidthUsedBytesThisMonth / 1048576) * 100) / 100 : null,
    bandwidthLimitMB: u.bandwidthLimitMB ?? null,
    expiresAt: u.expiresAt ?? null,
    nearLimit: [pct(u.usedToday, u.dailyBurstLimit), pct(u.usedThisMonth, u.monthlyLimit)]
      .some((p) => p != null && p >= 80),
  };
}

/**
 * Review prompt decision: ask rarely and only after real use.
 * state {visits, firstSeen, lastPrompt}; prompt at >=5 visits,
 * >=3 days old, at most once per 90 days. Never on first run.
 */
export function reviewPromptDecision(state, now = Date.now()) {
  const s = state && typeof state === "object" ? state : {};
  const visits = Number(s.visits) || 0;
  const first = Number(s.firstSeen) || 0;
  const last = Number(s.lastPrompt) || 0;
  if (visits < 5) return { prompt: false, reason: "visits" };
  if (!first || now - first < 3 * 864e5) return { prompt: false, reason: "age" };
  if (last && now - last < 90 * 864e5) return { prompt: false, reason: "cooldown" };
  return { prompt: true, reason: "eligible" };
}

/** Native home-screen widget config (Android AppWidget / iOS WidgetKit). */
export const WIDGET_CONFIG = Object.freeze({
  version: 1,
  refreshMinutes: 30,
  staleAfterMinutes: 90,
  sizes: ["small", "medium"],
  defaultSymbols: ["GOLD", "SILVER", "BTC"],
  maxSymbols: 4,
  source: "https://api.radarprice.org/api/overview",
  deepLink: "https://radarprice.org/{lang}/{cc}/{slug}/",
  showAge: true, // stale prices must say so on the widget too
});

/** Offline deep-link preservation: only allow-listed https targets. */
export function pendingDeepLink(raw) {
  if (typeof raw !== "string" || !raw) return null;
  let u;
  try { u = new URL(raw); } catch { return null; }
  if (u.protocol !== "https:") return null;
  if (u.hostname !== "radarprice.org" && u.hostname !== "world.radarprice.org") return null;
  return u.href;
}
