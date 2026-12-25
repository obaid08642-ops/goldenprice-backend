// Push registration for the bundled store apps. Inert in a normal browser:
// it activates only inside Capacitor (window.Capacitor present), asks the
// system permission, and posts the device token to the backend so alerts can
// be delivered as notifications once the owner adds the FCM/APNs keys.
//
// The client mirrors the server contract (POST /api/push/register: token
// 20..512 chars, platform ios|android only, lang <=5, cc <=2 upper) BEFORE
// prompting: asking permission on a platform the server always 400s, or
// posting a token it always rejects, burns the user's one system prompt
// and the endpoint's 10/hour rate limit for nothing. Init is idempotent —
// repeated calls share one flow and never stack listeners — and the same
// token payload is posted once, so registration-event repeats cannot
// duplicate POSTs. A denied prompt, a failed register() or a failed POST
// leaves the door open for a later retry instead of wedging the session.
let flow: Promise<void> | null = null; // in-flight or completed init
let listening = false;
let sentKey = ""; // last payload the server accepted (2xx)
let pendingKey = ""; // payload whose POST is currently in flight
let ctx: { url: string; platform: string; lang: string; cc: string } | null = null;

const clean = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

export function initPush(api: string, lang: string, cc: string): Promise<void> {
  if (flow) return flow;
  flow = (async () => {
    try {
      const cap = (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean; getPlatform?: () => string } }).Capacitor;
      if (!cap?.isNativePlatform?.()) { flow = null; return; }
      const platform = cap.getPlatform?.() || "";
      if (platform !== "ios" && platform !== "android") { flow = null; return; }
      let base: URL;
      try { base = new URL(api); } catch { flow = null; return; }
      if (base.protocol !== "https:" && base.protocol !== "http:") { flow = null; return; }
      ctx = {
        url: `${base.href.replace(/\/+$/, "")}/api/push/register`,
        platform,
        lang: clean(lang, 5),
        cc: clean(cc, 2).toUpperCase(),
      };
      const { PushNotifications } = await import("@capacitor/push-notifications");
      const perm = await PushNotifications.requestPermissions();
      if (perm.receive !== "granted") { flow = null; return; } // retry may prompt again
      // Listener BEFORE register(): the registration event can fire while
      // register() is still resolving, and a listener attached afterwards
      // never sees that token — the device silently never registers.
      // Attached once per session; it reads the latest ctx, so a retry
      // after a failed register() never stacks a second listener.
      if (!listening) {
        listening = true;
        PushNotifications.addListener("registration", (t) => {
          const token = typeof t?.value === "string" ? t.value.trim() : "";
          if (!ctx || token.length < 20 || token.length > 512) return; // reject, never post a truncated token
          const body = { token, platform: ctx.platform, lang: ctx.lang, cc: ctx.cc };
          const key = JSON.stringify(body);
          // sentKey alone cannot stop a registration-event repeat that
          // arrives while the first POST is still in flight: it is only
          // set on a 2xx response. pendingKey closes that window, and a
          // failed POST clears flow so a later initPush() retries instead
          // of returning the completed flow for the rest of the session.
          if (key === sentKey || key === pendingKey) return;
          pendingKey = key;
          const ctl = new AbortController(); const tm = setTimeout(() => ctl.abort(), 15000); // 0300: hung register POST never settled
          fetch(ctx.url, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            signal: ctl.signal,
            body: key,
          }).then((r) => {
            if (r.ok) sentKey = key;
            else if (sentKey !== key) flow = null; // later init may retry
          }).catch(() => {
            if (sentKey !== key) flow = null; // later init may retry
          }).finally(() => {
            clearTimeout(tm);
            if (pendingKey === key) pendingKey = "";
          });
        });
        PushNotifications.addListener("registrationError", () => { flow = null; }); // next init may retry
        // Notification tap -> the alert's asset page. Without this listener
        // a tap only foregrounds the shell on whatever page was last open,
        // losing the price the alert was about (the web-push worker already
        // deep-links its clicks; native push must match). The payload URL
        // is never trusted blindly: exact Radar Price hosts over https
        // only, same allow-list as web/public/sw.js notificationclick.
        // Anything else (missing, relative, foreign host, http) is ignored
        // and the app simply stays where it is.
        PushNotifications.addListener("pushNotificationActionPerformed", (action) => {
          const raw = (action as { notification?: { data?: { url?: unknown } } } | null)?.notification?.data?.url;
          if (typeof raw !== "string" || !raw) return;
          let target: URL;
          try { target = new URL(raw); } catch { return; }
          if (target.protocol !== "https:") return;
          if (target.hostname !== "radarprice.org" && target.hostname !== "world.radarprice.org") return;
          if (window.location.href !== target.href) window.location.href = target.href;
        });
      }
      await PushNotifications.register();
    } catch { flow = null; /* push is optional; never break the app for it */ }
  })();
  return flow;
}
