import type { CapacitorConfig } from "@capacitor/cli";

// The app is a thin native shell over the live website: prices must always be
// fresh, so the web app is served from the production origin, not bundled.
// The owner may change appId/name before the first store submission; the
// appId cannot change after publication.
const config: CapacitorConfig = {
  appId: "com.priceradar.app",
  appName: "Price Radar",
  webDir: "www",
  server: {
    url: "https://example.com", // OWNER: replace with the production origin (the SITE value used for the web build)
    cleartext: false,
  },
};

export default config;
