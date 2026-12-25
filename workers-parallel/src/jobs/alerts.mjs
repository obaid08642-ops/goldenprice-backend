// Parallel slice 5: personal price alerts bound to app push tokens.
// OFF by default (ALERTS_PARALLEL_ENABLED!="1" => no-op, zero network).
// Respects #869 prefs exactly: explicit opt-in only, per-type toggles,
// favorites, quiet hours (defer, never drop). Tokens are hashed at rest;
// raw tokens never logged or returned. FCM send is injectable; the real
// sender needs owner FCM_SERVICE_ACCOUNT_JSON (name only here).
import { SYMBOLS } from "../catalog-symbols.js";
export async function hashToken(token) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(String(token)));
  return [...new Uint8Array(d)].map(b => b.toString(16).padStart(2, "0")).join("");
}
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
export function normalizePrefs(p = {}) {
  const q = p.quiet && typeof p.quiet === "object" ? p.quiet : {};
  const start = HHMM.test(q.start || "") ? q.start : "22:00";
  const end = HHMM.test(q.end || "") ? q.end : "07:00";
  return {
    enabled: p.enabled === true,
    types: { alerts: p.types?.alerts === true, daily: p.types?.daily === true, news: p.types?.news === true },
    favorites: [...new Set((Array.isArray(p.favorites) ? p.favorites : []).map(s => String(s).toUpperCase()).filter(s => SYMBOLS.has(s)))],
    quiet: { enabled: q.enabled === true && start !== end, start, end },
    tzOffsetMinutes: Number.isFinite(p.tzOffsetMinutes) ? Math.max(-720, Math.min(840, p.tzOffsetMinutes)) : 180,
  };
}
const mins = t => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
export function inQuiet(prefs, hhmm) {
  if (!prefs.quiet.enabled || !HHMM.test(hhmm || "")) return false;
  const n = mins(hhmm), s = mins(prefs.quiet.start), e = mins(prefs.quiet.end);
  return s < e ? n >= s && n < e : n >= s || n < e;
}
// alert: {symbol, direction:"above"|"below", threshold}; price: number
export function evaluateAlert(alert, price) {
  const sym = String(alert?.symbol || "").toUpperCase();
  if (!SYMBOLS.has(sym) || !Number.isFinite(price) || !Number.isFinite(alert?.threshold)) return null;
  const hit = alert.direction === "above" ? price >= alert.threshold
    : alert.direction === "below" ? price <= alert.threshold : false;
  return hit ? { symbol: sym, direction: alert.direction, threshold: alert.threshold, price } : null;
}
export function fcmPayload({ token, hit, lang = "ar" }) {
  const title = lang === "ar" ? `تنبيه سعر ${hit.symbol}` : `${hit.symbol} price alert`;
  const body = `${hit.symbol} ${hit.price} (${hit.direction} ${hit.threshold})`;
  return { message: { token, notification: { title, body },
    data: { symbol: hit.symbol, url: `https://radarprice.org/${lang}/` },
    android: { priority: "high", notification: { channel_id: "price_alerts" } },
    apns: { headers: { "apns-priority": "10" }, payload: { aps: { sound: "default" } } } } };
}
export async function dispatchAlerts(env = {}, deps = {}) {
  if (env.ALERTS_PARALLEL_ENABLED !== "1") return { status: "off", sent: 0 };
  const prefs = normalizePrefs(deps.prefs);
  if (!prefs.enabled || !prefs.types.alerts) return { status: "opted-out", sent: 0 };
  if (inQuiet(prefs, deps.hhmm)) return { status: "quiet-deferred", sent: 0 };
  const seen = deps.seen || new Set();
  let sent = 0, deduped = 0;
  for (const sub of deps.subscriptions || []) {
    if (!sub?.token) continue;
    for (const alert of sub.alerts || []) {
      const sym = String(alert.symbol || "").toUpperCase();
      // favorites order digest only; they never block price alerts (origin contract)
      const hit = evaluateAlert(alert, deps.prices?.[sym]);
      if (!hit) continue;
      const key = `${await hashToken(sub.token)}:${sym}:${hit.direction}:${hit.threshold}:${deps.day || ""}`;
      if (seen.has(key)) { deduped++; continue; }
      seen.add(key);
      if (deps.send) await deps.send(fcmPayload({ token: sub.token, hit, lang: sub.lang }));
      sent++;
    }
  }
  return { status: "done", sent, deduped };
}
