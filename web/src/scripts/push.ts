// Push registration for the bundled store apps. Inert in a normal browser:
// it activates only inside Capacitor (window.Capacitor present), asks the
// system permission, and posts the device token to the backend so alerts can
// be delivered as notifications once the owner adds the FCM/APNs keys.
export async function initPush(api: string, lang: string, cc: string): Promise<void> {
  try {
    const cap = (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean; getPlatform?: () => string } }).Capacitor;
    if (!cap?.isNativePlatform?.()) return;
    const { PushNotifications } = await import("@capacitor/push-notifications");
    const perm = await PushNotifications.requestPermissions();
    if (perm.receive !== "granted") return;
    // Listener BEFORE register(): the registration event can fire while
    // register() is still resolving, and a listener attached afterwards
    // never sees that token — the device silently never registers.
    PushNotifications.addListener("registration", (t) => {
      const ctl = new AbortController(); const tm = setTimeout(() => ctl.abort(), 15000); // 0300: hung register POST never settled
      fetch(`${api}/api/push/register`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: ctl.signal,
        body: JSON.stringify({ token: t.value, platform: cap.getPlatform?.() || "", lang, cc }),
      }).catch(() => {}).finally(() => clearTimeout(tm));
    });
    await PushNotifications.register();
  } catch { /* push is optional; never break the app for it */ }
}
