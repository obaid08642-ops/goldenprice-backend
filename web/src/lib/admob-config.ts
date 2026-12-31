// AdMob in-app ads config (Phase 5 slice A — Android).
//
// Owner rule, hard: in-app ads are FIXED places only — an anchored
// adaptive banner in a reserved strip at the bottom, never covering
// content. No interstitial, no app-open, no rewarded, no pop formats,
// ever. Web ad networks stay gated off inside the shell (policy risk);
// AdMob is the only in-app network.
//
// Empty id = no ads: the SDK is not even initialised, no consent form
// is requested, and the reserved strip collapses to 0px. The owner
// creates the AdMob app + banner unit in the AdMob console and pastes
// the ids here (docs/ADMOB-ANDROID-OWNER.md). The native APPLICATION_ID
// additionally lives in app/admob.config.json (AndroidManifest
// meta-data, applied by app/scripts/apply-native-config.mjs) — both
// must be set before any ad can serve.
export const ADMOB_CONFIG = {
  // ca-app-pub-XXXXXXXXXXXXXXXX/NNNNNNNNNN banner unit (Android).
  androidBannerUnitId: "",
  // Phase 15: iOS banner unit (separate AdMob iOS app/unit). Empty =
  // iOS app ships ad-free; the iOS app id itself goes via the
  // ADMOB_IOS_APP_ID env in app/scripts/apply-native-config.mjs.
  iosBannerUnitId: "",
  // Reserved, NOT rendered: @capacitor-community/admob has no native
  // advanced format, and native ad views cannot flow inside the remote
  // WebView layout (audit 03 §6). A native unit needs a dedicated
  // native surface or the WebView API for Ads route — owner decision,
  // later slice. Kept here so the id has a home when that lands.
  androidNativeUnitId: "",
  // Dev builds only: serve Google test ads. Never true in production.
  isTesting: false,
} as const;

export function admobUnitFor(platform: string | null | undefined,
  cfg: { androidBannerUnitId: string; iosBannerUnitId?: string } = ADMOB_CONFIG): string {
  const id = platform === "ios" ? (cfg.iosBannerUnitId ?? "")
    : platform === "android" ? cfg.androidBannerUnitId : "";
  return /^ca-app-pub-\d{16}\/\d+$/.test(id.trim()) ? id.trim() : "";
}
export function admobReady(cfg: { androidBannerUnitId: string; iosBannerUnitId?: string } = ADMOB_CONFIG): boolean {
  return !!admobUnitFor("android", cfg) || !!admobUnitFor("ios", cfg);
}

// UMP consent gate: ads may request only when consent is obtained or
// not required (outside EEA/UK/CH). REQUIRED/UNKNOWN/anything else
// fails closed — no ad request.
export function consentAllowsAds(status: unknown): boolean {
  return status === "OBTAINED" || status === "NOT_REQUIRED";
}
