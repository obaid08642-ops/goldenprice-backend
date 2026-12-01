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
    await PushNotifications.register();
    PushNotifications.addListener("registration", (t) => {
      fetch(`${api}/api/push/register`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: t.value, platform: cap.getPlatform?.() || "", lang, cc }),
      }).catch(() => {});
    });
  } catch { /* push is optional; never break the app for it */ }
}
