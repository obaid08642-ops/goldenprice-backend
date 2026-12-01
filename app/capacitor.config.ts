import type { CapacitorConfig } from "@capacitor/cli";

// Store apps are BUNDLED, not a remote WebView: the production web build is
// copied into app/www (see the "app:prep" script in web/package.json) and the
// app serves it locally, so it starts instantly, works offline as a shell and
// passes store review as a real app. Prices stay live because the web layer
// fetches them from the API at runtime (PUBLIC_API_URL), exactly like the site.
// Push notifications use the Capacitor plugin; the platform keys (FCM/APNs)
// are owner-side credentials added at signing time, never in the repo.
const config: CapacitorConfig = {
  appId: "com.radarprice.app",
  appName: "Radar Price",
  webDir: "www",
  backgroundColor: "#12131c",
  plugins: {
    SplashScreen: { launchShowDuration: 400, backgroundColor: "#12131c", showSpinner: false },
    StatusBar: { style: "DARK", backgroundColor: "#12131c" },
    PushNotifications: { presentationOptions: ["badge", "sound", "alert"] },
  },
};

export default config;
