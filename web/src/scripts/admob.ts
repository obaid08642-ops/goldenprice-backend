// AdMob anchored adaptive banner for the Android/iOS store apps (Phase 5A/15).
//
// Fixed place only (owner rule): the banner sits in a reserved strip at
// the bottom of the screen; the web layout reserves exactly its height
// via the --rp-admob-h CSS variable (set from bannerAdSizeChanged), so
// it never overlays content. No interstitial/app-open/rewarded calls
// exist in this file or anywhere in the app — banner only.
//
// Inert unless ALL of: native platform, Android, a real banner unit id
// in admob-config.ts, and UMP consent obtained/not-required. With an
// empty id the SDK is never initialised (older store builds without
// the plugin also no-op: every call is guarded).
//
// registerPlugin("AdMob") instead of importing the plugin, same reason
// as app-shell.ts: the web layer must keep building/publishing without
// the native dependency set; app/package.json carries
// @capacitor-community/admob ^7 for the shell.
import { ADMOB_CONFIG, admobReady, admobUnitFor, consentAllowsAds } from "../lib/admob-config";

type AdMobPlugin = {
  initialize: (opts?: Record<string, unknown>) => Promise<void>;
  requestConsentInfo: () => Promise<{ status?: unknown; isConsentFormAvailable?: unknown }>;
  showConsentForm: () => Promise<{ status?: unknown }>;
  resetConsentInfo: () => Promise<void>;
  showBanner: (opts: Record<string, unknown>) => Promise<void>;
  hideBanner: () => Promise<void>;
  removeBanner: () => Promise<void>;
  addListener: (event: string, cb: (data: never) => void) => unknown;
};

let started = false;
let retries = 0;
const MAX_RETRIES = 3;

function reserve(heightPx: number): void {
  try {
    const h = Number.isFinite(heightPx) && heightPx > 0 ? Math.round(heightPx) : 0;
    document.documentElement.style.setProperty("--rp-admob-h", `${h}px`);
  } catch { /* layout reserve is best-effort */ }
}

export function initAdMob(): void {
  if (started || !admobReady()) return;
  try {
    const cap = (window as unknown as {
      Capacitor?: {
        isNativePlatform?: () => boolean;
        getPlatform?: () => string;
        registerPlugin?: (name: string) => AdMobPlugin;
      };
    }).Capacitor;
    const platform = cap?.getPlatform?.();
    if (!cap?.isNativePlatform?.() || (platform !== "android" && platform !== "ios")) return;
    const unitId = admobUnitFor(platform);
    if (!unitId) return; // this platform's unit id empty = ad-free
    if (typeof cap.registerPlugin !== "function") return;
    const AdMob = cap.registerPlugin("AdMob");
    if (!AdMob || typeof AdMob.initialize !== "function") return;
    started = true;

    // Privacy-options wiring point: footer "Privacy choices" (consent.ts)
    // can call this in-app to reopen the UMP form. Reset + re-request is
    // the plugin's supported path to let the user change their choice.
    (window as unknown as Record<string, unknown>).__rpAdmobPrivacyOptions = async () => {
      try {
        await AdMob.resetConsentInfo();
        const info = await AdMob.requestConsentInfo();
        if (info?.isConsentFormAvailable) await AdMob.showConsentForm();
      } catch { /* never break the page for a consent form */ }
    };

    const show = async (): Promise<void> => {
      await AdMob.showBanner({
        adId: unitId,
        adSize: "ADAPTIVE_BANNER",
        position: "BOTTOM_CENTER",
        margin: 0,
        isTesting: ADMOB_CONFIG.isTesting,
      });
    };

    AdMob.addListener("bannerAdSizeChanged", (size: { height?: unknown } | null) => {
      reserve(typeof size?.height === "number" ? size.height : 0);
    });
    AdMob.addListener("bannerAdFailedToLoad", () => {
      reserve(0);
      // Bounded retry with backoff; a dead network must not spin.
      if (retries < MAX_RETRIES) {
        retries += 1;
        setTimeout(() => { show().catch(() => reserve(0)); }, retries * 30_000);
      }
    });

    (async () => {
      // UMP first: no ad request before consent resolves (EEA/UK/CH).
      let info = await AdMob.requestConsentInfo();
      if (info?.status === "REQUIRED" && info?.isConsentFormAvailable) {
        info = await AdMob.showConsentForm();
      }
      if (!consentAllowsAds(info?.status)) return; // fail closed, no ads
      await AdMob.initialize({ maxAdContentRating: "General" });
      await show();
    })().catch(() => reserve(0));
  } catch { /* ads are optional; never break boot */ }
}
