// Push registration for the bundled store apps + the notification
// settings contract. Inert in a normal browser: it activates only inside
// Capacitor (window.Capacitor present).
//
// NO AUTO SPAM (2026-12-25): initPush never asks the system permission
// and never registers a token on its own. The old flow prompted on page
// load and registered every device, so admin broadcasts could reach
// people who never chose notifications. Now the permission prompt only
// happens from enablePush(), called by the settings screen after the
// user turns notifications on; initPush only re-registers (silently,
// permission already granted) when the stored choice is enabled, and
// always attaches the tap listener so a notification tap still opens
// the alert's asset page. The stored choice (localStorage
// rp_notif_prefs) rides in the register payload, so the server can
// honor master/type/quiet-hours choices for every send.
//
// The client mirrors the server contract (POST /api/push/register: token
// 20..512 chars, platform ios|android only, lang <=5, cc <=2 upper)
// BEFORE prompting: asking permission on a platform the server always
// 400s burns the user's one system prompt. Init is idempotent —
// repeated calls share one flow and never stack listeners — and the
// same token payload is posted once, so registration-event repeats
// cannot duplicate POSTs. A denied prompt, a failed register() or a
// failed POST leaves the door open for a later retry.
export type NotifPrefs = {
  enabled: boolean;
  types: { alerts: boolean; daily: boolean; news: boolean };
  quiet: { enabled: boolean; start: string; end: string };
  tzOffsetMinutes: number;
  favorites: string[];
};

import { pushRoute } from "../lib/app-feel-core.js";
export const PREFS_KEY = "rp_notif_prefs";

export function readNotifPrefs(): NotifPrefs | null {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return null;
    const p = JSON.parse(raw);
    if (!p || typeof p !== "object" || typeof p.enabled !== "boolean") return null;
    // Normalize, never trust the stored shape: a partial/legacy/corrupt
    // value (enabled only, types/quiet missing or mistyped) used to be
    // cast as-is and crashed the settings render on prefs.types.alerts,
    // taking the whole notifications screen down. Mirror the server
    // contract defaults (notification-prefs.js) field by field.
    const types = p.types && typeof p.types === "object" ? p.types : {};
    const quiet = p.quiet && typeof p.quiet === "object" ? p.quiet : {};
    const hhmm = (v: unknown, fb: string) => (typeof v === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(v) ? v : fb);
    const tz = Number(p.tzOffsetMinutes);
    return {
      enabled: p.enabled,
      types: { alerts: types.alerts === true, daily: types.daily === true, news: types.news === true },
      quiet: { enabled: quiet.enabled === true, start: hhmm(quiet.start, "22:00"), end: hhmm(quiet.end, "07:00") },
      tzOffsetMinutes: Number.isFinite(tz) ? Math.max(-720, Math.min(840, Math.round(tz))) : -new Date().getTimezoneOffset(),
      favorites: Array.isArray(p.favorites) ? p.favorites.filter((x: unknown) => typeof x === "string").slice(0, 20) : [],
    };
  } catch { return null; }
}

export function saveNotifPrefs(prefs: NotifPrefs): void {
  try { localStorage.setItem(PREFS_KEY, JSON.stringify(prefs)); } catch { /* private mode */ }
}

let flow: Promise<void> | null = null; // in-flight or completed init
let listening = false;
let sentKey = ""; // last payload the server accepted (2xx)
let pendingKey = ""; // payload whose POST is currently in flight
let ctx: { url: string; platform: string; lang: string; cc: string; prefs: NotifPrefs | null } | null = null;
let lastToken: { token: string; platform: string; tokenKind: string; previousToken?: string } | null = null; // last registration token this session (native alerts post it directly)

const clean = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

type CapWindow = { Capacitor?: { isNativePlatform?: () => boolean; getPlatform?: () => string } };

function nativePlatform(): string {
  try {
    const cap = (window as unknown as CapWindow).Capacitor;
    if (!cap?.isNativePlatform?.()) return "";
    const platform = cap.getPlatform?.() || "";
    return platform === "ios" || platform === "android" ? platform : "";
  } catch { return ""; }
}

// Android notification channel (Phase 5 root fix): the server sends
// channel_id "price_alerts", but Android 8+ silently DROPS notifications
// naming a channel the app never created — and nothing created it.
// Create it before register() (idempotent; user channel settings win on
// re-create) and mirror it as the FCM default channel in the manifest
// (apply-native-config.mjs) for killed-app delivery before JS runs.
export const PRICE_ALERTS_CHANNEL = {
  id: "price_alerts",
  name: "Price alerts",
  description: "Price alerts and daily price updates",
  importance: 5, // IMPORTANCE_HIGH: heads-up + sound for price alerts
  visibility: 1, // VISIBILITY_PUBLIC
  vibration: true,
  lights: true,
  lightColor: "#c9a227",
};

async function ensureChannel(PushNotifications: any): Promise<void> {
  if (ctx?.platform !== "android") return;
  try {
    if (typeof PushNotifications.createChannel === "function") {
      await PushNotifications.createChannel(PRICE_ALERTS_CHANNEL);
    }
  } catch { /* channel is best-effort here; manifest default still applies */ }
}

// Badge/delivered cleanup: opening the app (or tapping a notification)
// clears delivered notifications so the launcher badge cannot stick at
// a stale count. Guarded — older shells may lack the method.
async function clearDelivered(PushNotifications: any): Promise<void> {
  try {
    if (typeof PushNotifications.removeAllDeliveredNotifications === "function") {
      await PushNotifications.removeAllDeliveredNotifications();
    }
  } catch { /* badge cleanup must never break boot */ }
}

// Token kind the server stores: both paths yield FCM tokens now
// (Android Capacitor, iOS Firebase Messaging; raw APNs never registers).
export function tokenKind(_platform: string): string {
  return "fcm";
}

function setCtx(api: string, lang: string, cc: string, prefs: NotifPrefs | null): boolean {
  const platform = nativePlatform();
  if (!platform) return false;
  let base: URL;
  try { base = new URL(api); } catch { return false; }
  if (base.protocol !== "https:") return false;
  ctx = {
    url: `${base.href.replace(/\/+$/, "")}/api/push/register`,
    platform,
    lang: clean(lang, 5),
    cc: clean(cc, 2).toUpperCase(),
    prefs,
  };
  return true;
}

async function attachListeners(PushNotifications: any): Promise<void> {
  // Listener BEFORE register(): the registration event can fire while
  // register() is still resolving, and a listener attached afterwards
  // never sees that token. Attached once per session; it reads the
  // latest ctx, so retries never stack a second listener.
  await ensureChannel(PushNotifications);
  if (!listening) {
    listening = true;
    void clearDelivered(PushNotifications); // app opened: badge resets
    PushNotifications.addListener("registration", (t: any) => {
      const token = typeof t?.value === "string" ? t.value.trim() : "";
      if (!ctx || token.length < 20 || token.length > 512) return; // reject, never post a truncated token
      // Token rotation: FCM rotates device tokens; alerts are bound
      // server-side to the previous token, so report it and let the
      // server migrate alerts/prefs instead of orphaning them.
      let previousToken = "";
      try { previousToken = localStorage.getItem("rp_push_token") || ""; } catch {}
      const rotated = previousToken && previousToken !== token ? previousToken : "";
      lastToken = { token, platform: ctx.platform, tokenKind: "fcm", ...(rotated ? { previousToken: rotated } : {}) }; // both paths now yield FCM tokens (see loadPlugin)
      const body = { token, platform: ctx.platform, tokenKind: "fcm", lang: ctx.lang, cc: ctx.cc, prefs: ctx.prefs, ...(rotated ? { previousToken: rotated } : {}) };
      const key = JSON.stringify(body);
      // sentKey alone cannot stop a registration-event repeat that
      // arrives while the first POST is still in flight: it is only
      // set on a 2xx response. pendingKey closes that window, and a
      // failed POST clears flow so a later initPush() retries instead
      // of returning the completed flow for the rest of the session.
      try { const prev = JSON.parse(localStorage.getItem("rp_push_reg") || "null");
        if (prev && prev.key === key && Date.now() - prev.ts < 86400000) { sentKey = key; try { localStorage.setItem("rp_push_token", token); } catch {} return; } } catch {}
      if (key === sentKey || key === pendingKey) return;
      pendingKey = key;
      const ctl = new AbortController(); const tm = setTimeout(() => ctl.abort(), 15000); // 0300: hung register POST never settled
      fetch(ctx.url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: ctl.signal,
        body: key,
      }).then((r) => {
        if (r.ok) { sentKey = key; try { localStorage.setItem("rp_push_reg", JSON.stringify({ key, ts: Date.now() })); localStorage.setItem("rp_push_token", token); } catch {} }
        else if (sentKey !== key) flow = null; // later init may retry
      }).catch(() => {
        if (sentKey !== key) flow = null; // later init may retry
      }).finally(() => {
        clearTimeout(tm);
        if (pendingKey === key) pendingKey = "";
      });
    });
    PushNotifications.addListener("registrationError", () => { flow = null; }); // next init may retry
    try { PushNotifications.addListener("pushNotificationReceived", (n: any) => {
      const title = n?.title || n?.notification?.title || "Radar Price";
      const body = n?.body || n?.notification?.body || "";
      const el = document.createElement("div"); el.setAttribute("role","status");
      el.style.cssText = "position:fixed;inset-inline:12px;top:calc(8px + env(safe-area-inset-top));z-index:2200;background:#141d33;color:#fff;border-radius:12px;padding:12px 14px;font-size:14px;box-shadow:0 8px 24px rgb(0 0 0/.35)";
      el.textContent = body ? `${title} — ${body}` : title;
      document.body.appendChild(el); setTimeout(() => el.remove(), 6000);
    }); } catch {}
    // Notification tap -> the alert's asset page. Without this listener
    // a tap only foregrounds the shell on whatever page was last open,
    // losing the price the alert was about (the web-push worker already
    // deep-links its clicks; native push must match). The payload URL
    // is never trusted blindly: exact Radar Price hosts over https
    // only, same allow-list as web/public/sw.js notificationclick.
    PushNotifications.addListener("pushNotificationActionPerformed", (action: any) => {
      // All payload types route: explicit url, else type/sym/lang/cc
      // construct the page (alert/daily/news). Foreign URLs rejected.
      const data = (action as { notification?: { data?: Record<string, unknown> } } | null)?.notification?.data;
      const lang = typeof document !== "undefined" ? document.documentElement?.lang || "en" : "en";
      const cc = typeof window !== "undefined" ? window.location?.pathname?.split("/")[2] || "us" : "us";
      const target = pushRoute(data, lang, /^[a-z]{2}$/.test(cc) ? cc : "us");
      if (!target) return;
      void clearDelivered(PushNotifications);
      if (typeof navigator !== "undefined" && navigator.onLine === false) {
        try { localStorage.setItem("rp_pending_deeplink", target); } catch { /* ignore */ }
        return;
      }
      if (window.location.href !== target) window.location.href = target;
    });
  }
}

// iOS token path (Phase 5 fix): @capacitor/push-notifications returns
// the RAW APNs device token on iOS, which FCM HTTP v1 cannot deliver
// to — the old design stored it and every iOS send failed. On iOS we
// therefore register through the Firebase Messaging plugin bundled in
// the native shell (@capacitor-firebase/messaging, app/package.json),
// whose getToken() returns a real FCM registration token (Firebase
// exchanges it with APNs using the owner's APNs key uploaded to the
// Firebase project). The plugin is reached through the Capacitor
// bridge (window.Capacitor.Plugins) so the live web bundle needs no
// extra dependency and an older shell without the plugin simply has
// no push (fail closed) instead of registering an undeliverable token.
// Android keeps @capacitor/push-notifications: its token already is
// an FCM token via google-services.json.
let fmAdapter: any | null = null; // singleton: re-loading must not stack Firebase listeners
function firebaseMessagingAdapter(): any | null {
  if (fmAdapter) return fmAdapter;
  try {
    const fm = (window as any).Capacitor?.Plugins?.FirebaseMessaging;
    if (!fm || typeof fm.getToken !== "function") return null;
    const listeners: Record<string, ((e: any) => void)[]> = {};
    const emit = (name: string, e: any) => { for (const cb of listeners[name] || []) { try { cb(e); } catch { /* listener */ } } };
    if (typeof fm.addListener === "function") {
      fm.addListener("notificationActionPerformed", (e: any) =>
        emit("pushNotificationActionPerformed", { notification: { data: e?.notification?.data || {} } }));
      fm.addListener("tokenReceived", (e: any) => { if (e?.token) emit("registration", { value: e.token }); });
      fm.addListener("notificationReceived", (e: any) => emit("pushNotificationReceived", e?.notification || e));
    }
    fmAdapter = {
      addListener: (name: string, cb: (e: any) => void) => { (listeners[name] ||= []).push(cb); },
      checkPermissions: async () => fm.checkPermissions ? fm.checkPermissions() : { receive: "prompt" },
      requestPermissions: async () => fm.requestPermissions(),
      register: async () => {
        const r = await fm.getToken();
        if (r?.token) emit("registration", { value: r.token });
        else emit("registrationError", {});
      },
      unregister: async () => { if (typeof fm.deleteToken === "function") await fm.deleteToken(); },
      removeAllDeliveredNotifications: async () => { if (typeof fm.removeAllDeliveredNotifications === "function") await fm.removeAllDeliveredNotifications(); },
    };
    return fmAdapter;
  } catch { return null; }
}

async function loadPlugin(): Promise<any | null> {
  if (nativePlatform() === "ios") return firebaseMessagingAdapter(); // null = shell lacks Firebase: no raw-APNs fallback
  try {
    const { PushNotifications } = await import("@capacitor/push-notifications");
    return PushNotifications;
  } catch { return null; }
}

// Silent boot path: no prompt, no registration unless the user already
// enabled notifications in settings and the system permission stands.
export function initPush(api: string, lang: string, cc: string): Promise<void> {
  if (flow) return flow;
  flow = (async () => {
    try {
      const prefs = readNotifPrefs();
      if (!setCtx(api, lang, cc, prefs)) { flow = null; return; }
      const PushNotifications = await loadPlugin();
      if (!PushNotifications) { flow = null; return; }
      await attachListeners(PushNotifications);
      if (!prefs?.enabled) return; // never chose / turned off: stay silent
      const perm = typeof PushNotifications.checkPermissions === "function"
        ? await PushNotifications.checkPermissions()
        : { receive: "prompt" };
      if (perm.receive !== "granted") return; // settings screen re-asks explicitly
      await PushNotifications.register();
    } catch { flow = null; /* push is optional; never break the app for it */ }
  })();
  return flow;
}

// System permission as the settings screen shows it. Native: the plugin
// state (granted/denied/prompt). Web: Notification.permission. Anything
// else: "unsupported".
export async function pushPermissionState(): Promise<string> {
  if (nativePlatform()) {
    const PushNotifications = await loadPlugin();
    if (PushNotifications && typeof PushNotifications.checkPermissions === "function") {
      try { return (await PushNotifications.checkPermissions()).receive || "prompt"; } catch { return "prompt"; }
    }
    return "prompt";
  }
  try {
    if ("Notification" in window) return Notification.permission === "default" ? "prompt" : Notification.permission;
  } catch { /* fall through */ }
  return "unsupported";
}

// Explicit opt-in from the settings screen: this is the ONLY place the
// system prompt is requested. Returns the resulting permission state.
export async function enablePush(api: string, lang: string, cc: string, prefs: NotifPrefs): Promise<string> {
  saveNotifPrefs(prefs);
  if (!nativePlatform()) return pushPermissionState(); // web flow lives in notifications.ts
  if (!setCtx(api, lang, cc, prefs)) return "unsupported";
  const PushNotifications = await loadPlugin();
  if (!PushNotifications) return "unsupported";
  await attachListeners(PushNotifications);
  const perm = await PushNotifications.requestPermissions();
  if (perm.receive !== "granted") { flow = null; return perm.receive || "denied"; }
  flow = Promise.resolve();
  await PushNotifications.register();
  return "granted";
}

// Push a settings change (types/quiet/favorites/master off) to the
// server through a silent re-register carrying the new prefs. Turning
// the master off also unregisters the device after the disabled choice
// is posted, so nothing can arrive even if a sender misbehaves.
export async function syncPushPrefs(api: string, lang: string, cc: string, prefs: NotifPrefs): Promise<boolean> {
  saveNotifPrefs(prefs);
  if (!nativePlatform() || !setCtx(api, lang, cc, prefs)) return false;
  const PushNotifications = await loadPlugin();
  if (!PushNotifications) return false;
  await attachListeners(PushNotifications);
  const perm = typeof PushNotifications.checkPermissions === "function"
    ? await PushNotifications.checkPermissions()
    : { receive: "prompt" };
  if (perm.receive !== "granted") return false; // nothing registered to update
  sentKey = ""; // prefs changed: the payload differs, force the POST
  await PushNotifications.register();
  // Give the registration POST a bounded window to land before
  // unregistering on master-off; the server-side disabled prefs are
  // the real gate, unregister is belt and braces.
  for (let i = 0; i < 50 && pendingKey; i++) await new Promise((r) => setTimeout(r, 100));
  if (!prefs.enabled && typeof PushNotifications.unregister === "function") {
    try { await PushNotifications.unregister(); } catch { /* server prefs already off */ }
    lastToken = null; sentKey = ""; try { localStorage.removeItem("rp_push_reg"); } catch {}
  }
  return !pendingKey && sentKey !== "";
}

// Last native token registered this session, or null. The price-alert
// bell reads it to address /api/push/native-alerts without re-prompting.
export function lastNativeToken(): { token: string; platform: string; tokenKind: string; previousToken?: string } | null {
  return lastToken;
}

// Explicit opt-in from the price-alert bell inside the app: creating an
// alert is the user's choice, so this enables the alerts type (merging
// over any stored settings choice — daily/news/quiet/favorites are
// preserved, never reset), asks the system permission via enablePush,
// and waits a bounded window for the registration token. Returns null
// outside the app or when permission is denied, so the bell can show
// its blocked message instead of saving an alert that cannot arrive.
export async function nativeAlertToken(api: string, lang: string, cc: string): Promise<{ token: string; platform: string; tokenKind: string; previousToken?: string } | null> {
  if (!nativePlatform()) return null;
  const existing = readNotifPrefs();
  const prefs: NotifPrefs = {
    enabled: true,
    types: { alerts: true, daily: existing?.types?.daily === true, news: existing?.types?.news === true },
    quiet: existing?.quiet ?? { enabled: false, start: "22:00", end: "07:00" },
    tzOffsetMinutes: existing?.tzOffsetMinutes ?? -new Date().getTimezoneOffset(),
    favorites: existing?.favorites ?? [],
  };
  const state = await enablePush(api, lang, cc, prefs);
  if (state !== "granted") return null;
  for (let i = 0; i < 100 && !lastToken; i++) await new Promise((r) => setTimeout(r, 100));
  return lastToken;
}
