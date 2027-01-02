import type { CapacitorConfig } from "@capacitor/cli";

// Architecture (owner decision, 2026-12-02): the store apps are a native shell
// around the live website — the app must behave exactly like the website for
// every country and every language, always current. A bundled build cannot do
// that: the full site is ~19,947 files / ~1.3 GB against a 200 MB store limit.
// So the shell loads https://radarprice.org (server.url below) and app/www
// holds only the offline fallback page. Native value comes from the plugins
// (push notifications, splash, status bar), not from copied pages.
// App rules that follow from this (implemented in the web layer):
// - No payments or paid subscriptions inside the app: the developers page in
//   the app offers the free API plan and links out to the website for paid
//   plans (store billing rules and fees do not apply to the website checkout).
// - The AdSense loader and the GA4 config call are skipped under Capacitor.
// Push notifications use the Capacitor plugin; the platform keys (FCM/APNs)
// are owner-side credentials added at signing time, never in the repo.
const config: CapacitorConfig = {
  appId: "com.radarprice.app",
  appName: "Radar Price",
  webDir: "www",
  // errorPath is what actually displays app/www/index.html when the live
  // site cannot load; without it the bundled offline page is unreachable
  // and the WebView shows its own network error instead.
  // allowNavigation: both Radar hosts stay inside the shell (country/
  // language pages live on world.radarprice.org); any other host a page
  // links to opens in the system browser instead of trapping the user
  // in a chromeless WebView. Deep links themselves are routed by the
  // Android autoVerify intent filters / iOS associated domains
  // (app/scripts/apply-native-config.mjs) and handled in
  // web/src/scripts/app-shell.ts.
  server: {
    url: "https://radarprice.org",
    cleartext: false,
    errorPath: "index.html",
    allowNavigation: ["radarprice.org", "world.radarprice.org"],
  },
  backgroundColor: "#141d33",
  plugins: {
    SplashScreen: { launchShowDuration: 400, backgroundColor: "#141d33", showSpinner: false },
    StatusBar: { style: "DARK", backgroundColor: "#141d33" },
    PushNotifications: { presentationOptions: ["badge", "sound", "alert"] },
    Keyboard: { resize: "body", resizeOnFullScreen: true },
    // @capgo/capacitor-navigation-bar (Android): launch colour before
    // the WebView paints; app-feel.ts repaints on theme change.
    NavigationBar: { color: "#141d33", dividerColor: "#141d33" },
  },
};

export default config;
