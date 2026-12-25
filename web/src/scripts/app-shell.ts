// Native app-shell behaviour for the Capacitor store apps: Android
// hardware back button + App Links / Universal Links opening inside the
// shell. Inert in a normal browser — Base.astro dynamic-imports this
// chunk only when window.Capacitor exists, and initAppShell re-checks
// isNativePlatform before touching any plugin.
//
// Why registerPlugin("App") instead of importing @capacitor/app here:
// the web layer pins @capacitor/* ^6 while the native shell (app/)
// pins ^7, and the live site must keep building/publishing without the
// native dependency set. The native side registers the App plugin
// because app/package.json depends on @capacitor/app ^7; the bridge
// exposes it to this page as registerPlugin("App"). If an older store
// build without the plugin loads the live site, every call below is
// guarded and the page behaves exactly as before this chunk existed.
//
// Deep-link URLs are never trusted blindly: exact Radar Price hosts
// over https only, the same allow-list as the push-tap handler in
// push.ts and the web-push worker's notificationclick. Anything else
// (missing, relative, foreign host, http, lookalike subdomain) is
// ignored and the app simply stays where it is.

type AppPlugin = {
  addListener: (event: string, cb: (data: never) => void) => unknown;
  exitApp?: () => unknown;
  getLaunchUrl?: () => Promise<{ url?: unknown } | null>;
};

let started = false;

export function radarTarget(raw: unknown): string | null {
  if (typeof raw !== "string" || !raw) return null;
  let target: URL;
  try { target = new URL(raw); } catch { return null; }
  if (target.protocol !== "https:") return null;
  if (target.hostname !== "radarprice.org" && target.hostname !== "world.radarprice.org") return null;
  return target.href;
}

function openTarget(raw: unknown): void {
  const target = radarTarget(raw);
  if (target && window.location.href !== target) window.location.href = target;
}

export function initAppShell(): void {
  if (started) return;
  try {
    const cap = (window as unknown as {
      Capacitor?: {
        isNativePlatform?: () => boolean;
        registerPlugin?: (name: string) => AppPlugin;
      };
    }).Capacitor;
    if (!cap?.isNativePlatform?.() || typeof cap.registerPlugin !== "function") return;
    const App = cap.registerPlugin("App");
    if (!App || typeof App.addListener !== "function") return;
    started = true;

    // Android hardware back button: without a listener Capacitor's
    // default exits the app from any page, so one back press on a deep
    // asset page threw the user out instead of returning to the page
    // they came from. Walk WebView history while there is history;
    // exit only at the root of the stack (canGoBack === false).
    App.addListener("backButton", (data: { canGoBack?: unknown } | null) => {
      if (data?.canGoBack) window.history.back();
      else App.exitApp?.();
    });

    // App Link (Android) / Universal Link (iOS) tapped while the app
    // is already running: AndroidManifest autoVerify intent filters +
    // iOS associated domains route the URL here instead of the browser.
    App.addListener("appUrlOpen", (data: { url?: unknown } | null) => {
      openTarget(data?.url);
    });

    // Cold start from a deep link: the launch URL is not replayed as
    // appUrlOpen, so read it once. The shell's server.url is the apex
    // home; without this a cold deep-link launch landed on home and
    // lost the asset page the link pointed at.
    App.getLaunchUrl?.()
      .then((launch) => openTarget(launch?.url))
      .catch(() => { /* launch URL is best-effort; never break boot */ });
  } catch { /* app-shell extras are optional; never break the page */ }
}
