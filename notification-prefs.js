// Notification preferences: the single contract shared by the settings
// screen (web/src/scripts/notifications.ts), the native token register
// endpoint, the web-push subscription store and every sending path.
//
// Shape (stored as JSONB on push_tokens / push_subscriptions):
//   { enabled, types: { alerts, daily, news },
//     quiet: { enabled, start: "HH:MM", end: "HH:MM" },
//     tzOffsetMinutes, favorites: ["GOLD", ...] }
//
// Defaults are deliberately OFF for a device that never chose: a legacy
// native token registered by the old auto-prompt flow must not receive
// news/daily broadcasts it never asked for (no auto spam). Web-push
// subscriptions are different — they only exist because the visitor
// explicitly created a price alert or turned the digest on — so the
// caller passes { legacyWebSubscription: true } for those rows and
// alerts default on while news stays off until chosen in settings.

export const NOTIF_TYPES = ["alerts", "daily", "news"];

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
const SYM = /^[A-Z0-9][A-Z0-9._-]{0,19}$/;

export function normalizePrefs(raw, { legacyWebSubscription = false, validSyms = null } = {}) {
  const p = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
  const types = p.types && typeof p.types === "object" ? p.types : {};
  const quiet = p.quiet && typeof p.quiet === "object" ? p.quiet : {};
  const hasChoice = typeof p.enabled === "boolean";
  const start = HHMM.test(quiet.start || "") ? quiet.start : "22:00";
  const end = HHMM.test(quiet.end || "") ? quiet.end : "07:00";
  let tz = Number(p.tzOffsetMinutes);
  if (!Number.isFinite(tz)) tz = 0;
  tz = Math.max(-720, Math.min(840, Math.round(tz)));
  const favorites = [];
  if (Array.isArray(p.favorites)) {
    for (const f of p.favorites) {
      const sym = typeof f === "string" ? f.trim().toUpperCase() : "";
      if (!SYM.test(sym) || favorites.includes(sym)) continue;
      if (validSyms && !validSyms.has(sym)) continue;
      favorites.push(sym);
      if (favorites.length >= 20) break;
    }
  }
  return {
    // No stored choice: native = off (never asked), legacy web = on for
    // the alert the visitor explicitly created. An explicit stored
    // choice always wins, including enabled:false.
    enabled: hasChoice ? p.enabled : legacyWebSubscription,
    types: {
      alerts: typeof types.alerts === "boolean" ? types.alerts : legacyWebSubscription,
      daily: types.daily === true,
      news: types.news === true,
    },
    quiet: { enabled: quiet.enabled === true && start !== end, start, end },
    tzOffsetMinutes: tz,
    favorites,
  };
}

const minutesOf = (hhmm) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));

// Quiet hours are in the device's local time. tzOffsetMinutes is minutes
// EAST of UTC (Riyadh = +180), captured by the settings screen from
// -new Date().getTimezoneOffset(). A window may wrap midnight
// (22:00 -> 07:00). Start is inclusive, end exclusive.
export function inQuietHours(prefs, date = new Date()) {
  const p = normalizePrefs(prefs, { legacyWebSubscription: true });
  if (!p.quiet.enabled) return false;
  const local = new Date(date.getTime() + p.tzOffsetMinutes * 60000);
  const now = local.getUTCHours() * 60 + local.getUTCMinutes();
  const start = minutesOf(p.quiet.start);
  const end = minutesOf(p.quiet.end);
  return start < end ? now >= start && now < end : now >= start || now < end;
}

// The one gate every sender must pass. Unknown types never send.
export function canSend(rawPrefs, type, { legacyWebSubscription = false, date = new Date() } = {}) {
  if (!NOTIF_TYPES.includes(type)) return false;
  const p = normalizePrefs(rawPrefs, { legacyWebSubscription });
  if (!p.enabled || !p.types[type]) return false;
  return !inQuietHours(p, date);
}
