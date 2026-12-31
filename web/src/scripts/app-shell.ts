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

import { backAction, routeDeepLink } from "../lib/app-feel-core.js";

type AppPlugin = {
  addListener: (event: string, cb: (data: never) => void) => unknown;
  exitApp?: () => unknown;
  getLaunchUrl?: () => Promise<{ url?: unknown } | null>;
};

let started = false;

export function radarTarget(raw: unknown): string | null {
  // https App/Universal Links + radarprice:// shortcuts/quick actions.
  const lang = typeof document !== "undefined" ? document.documentElement?.lang || "en" : "en";
  const cc = typeof window !== "undefined" ? window.location?.pathname?.split("/")[2] || "us" : "us";
  return routeDeepLink(raw, lang, /^[a-z]{2}$/.test(cc) ? cc : "us");
}

const PENDING_KEY = "rp-pending-deeplink";
function openTarget(raw: unknown): void {
  const target = radarTarget(raw);
  if (!target || window.location.href === target) return;
  // Offline deep-link preservation: navigating while offline lands on
  // the bundled offline page and loses the asset the link pointed at.
  // Park the target and replay it when connectivity returns.
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    try { localStorage.setItem(PENDING_KEY, target); localStorage.setItem("rp_pending_deeplink", target); } catch { /* private mode */ }
    return;
  }
  window.location.href = target;
}
function replayPending(): void {
  let pending: string | null = null;
  try { pending = localStorage.getItem(PENDING_KEY); if (pending) localStorage.removeItem(PENDING_KEY); } catch { return; }
  const target = radarTarget(pending);
  if (target && window.location.href !== target) window.location.href = target;
}
// Review prompt: rare, only after real use (>=5 visits, >=3 days,
// once/90d). Native plugin is optional/guarded — older store builds
// without it simply never prompt. Decision logic mirrors p10-ui.js.
function maybeReviewPrompt(cap: { registerPlugin?: (n: string) => unknown }): void {
  try {
    const KEY = "rp-review-state";
    const now = Date.now();
    const st = JSON.parse(localStorage.getItem(KEY) || "{}");
    st.visits = (Number(st.visits) || 0) + 1;
    if (!st.firstSeen) st.firstSeen = now;
    const eligible = st.visits >= 5 && now - st.firstSeen >= 3 * 864e5 &&
      (!st.lastPrompt || now - st.lastPrompt >= 90 * 864e5);
    if (eligible && typeof cap.registerPlugin === "function") {
      const Review = cap.registerPlugin("InAppReview") as { requestReview?: () => unknown } | null;
      if (Review && typeof Review.requestReview === "function") {
        st.lastPrompt = now;
        try { Review.requestReview(); } catch { /* prompt is optional */ }
      }
    }
    localStorage.setItem(KEY, JSON.stringify(st));
  } catch { /* storage unavailable: never prompt, never break boot */ }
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
    let lastRootBackAt = 0;
    App.addListener("backButton", (data: { canGoBack?: unknown } | null) => {
      const overlay = document.querySelector?.<HTMLElement>(
        ".rp-sheet-open, dialog[open], #mnav-panel:not([hidden]), .dd-open");
      const action = backAction({
        overlayOpen: !!overlay, canGoBack: !!data?.canGoBack,
        lastRootBackAt, now: Date.now(),
      });
      if (action === "close-overlay") {
        overlay?.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
        if (overlay?.id === "mnav-panel") document.getElementById("mnav-btn")?.click();
      } else if (action === "history") window.history.back();
      else if (action === "exit") App.exitApp?.();
      else { // confirm-exit: native double-press convention + toast
        lastRootBackAt = Date.now();
        let toast = document.getElementById?.("rp-exit-toast");
        if (!toast && document.createElement) {
          toast = document.createElement("div");
          toast.id = "rp-exit-toast"; toast.setAttribute("role", "status");
          toast.textContent = document.documentElement?.lang === "ar"
            ? "اضغط رجوع مرة أخرى للخروج" : "Press back again to exit";
          document.body.appendChild(toast);
        }
        toast?.classList.add("on");
        setTimeout(() => toast?.classList.remove("on"), 2000);
      }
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

    // AdMob anchored banner (Android, fixed reserved strip only).
    // Dynamic import: inert with empty unit id / older store builds.
    import("./admob.ts").then((m) => m.initAdMob()).catch(() => {});
    if (typeof window.addEventListener === "function") window.addEventListener("online", replayPending);
    replayPending();
    maybeReviewPrompt(cap);
    import("./app-feel.ts").then((m) => m.initAppFeel(cap as never)).catch(() => {});
    import("./app-feel2.ts").then((m) => m.initAppFeel2(cap as never)).catch(() => {});

    // Zoom unlocked (Phase 3 slice C accessibility): the 2026-12-25
    // gesture-event swallow is removed — pinch zoom must work in the
    // app exactly as on the web.

    // Pull-to-refresh (app context): drag down from the very top past
    // the threshold, release to reload fresh prices. Indicator is a
    // fixed dot (ux-motion.css); a rp:pull-refresh event fires first
    // so a future live.ts hook can soft-refresh instead of reloading.
    // Guarded throughout: no touch, no document.body, reduced motion
    // (indicator still shows, just no spin via CSS) all degrade safe.
    try {
      let ptrY: number | null = null, ptrDy = 0, ptrEl: HTMLElement | null = null;
      const ptrShow = (dy: number, spin = false) => {
        if (!ptrEl) {
          ptrEl = document.createElement("div");
          ptrEl.id = "rp-ptr";
          ptrEl.setAttribute("aria-hidden", "true");
          ptrEl.innerHTML = '<span class="rp-ptr-dot">\u21bb</span>';
          document.body.appendChild(ptrEl);
        }
        ptrEl.classList.toggle("rp-ptr-on", dy > 8 || spin);
        ptrEl.classList.toggle("rp-ptr-spin", spin);
        const dot = ptrEl.firstElementChild as HTMLElement | null;
        if (dot && !spin) dot.style.transform = `translateY(${Math.min(dy, 72)}px) rotate(${Math.min(dy * 3, 270)}deg)`;
        if (dot && spin) dot.style.transform = "";
      };
      document.addEventListener("touchstart", (e: TouchEvent) => {
        ptrY = window.scrollY <= 0 && e.touches.length === 1 ? e.touches[0].clientY : null;
        ptrDy = 0;
      }, { passive: true });
      document.addEventListener("touchmove", (e: TouchEvent) => {
        if (ptrY == null || window.scrollY > 0) { ptrY = null; return; }
        ptrDy = e.touches[0].clientY - ptrY;
        if (ptrDy > 8) ptrShow(ptrDy / 2);
      }, { passive: true });
      document.addEventListener("touchend", () => {
        if (ptrY != null && ptrDy > 96) {
          ptrShow(72, true);
          const ev = new CustomEvent("rp:pull-refresh", { cancelable: true });
          if (document.dispatchEvent(ev)) setTimeout(() => window.location.reload(), 350);
          else setTimeout(() => ptrShow(0), 600);
        } else ptrShow(0);
        ptrY = null; ptrDy = 0;
      }, { passive: true });
    } catch { /* pull-to-refresh is optional */ }

    // Navigation skeleton: cover the WebView white flash the moment an
    // in-app link is tapped. Same-host page links only — hash jumps,
    // downloads, new-tab and modified clicks keep native behaviour.
    // The next document replaces this overlay with its own splash; a
    // safety timer hides it if navigation never happens (e.g. the tap
    // was cancelled by another handler).
    document.addEventListener("click", (e) => {
      const a = (e.target as HTMLElement | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!a || e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      if (a.target && a.target !== "_self") return;
      if (a.hasAttribute("download")) return;
      let dest: URL;
      try { dest = new URL(a.href, window.location.href); } catch { return; }
      if (dest.hostname !== "radarprice.org" && dest.hostname !== "world.radarprice.org") return;
      if (dest.pathname === window.location?.pathname && dest.hash) return; // in-page jump
      const skel = document.getElementById("rp-skel-nav");
      if (!skel) return;
      skel.hidden = false;
      setTimeout(() => { skel.hidden = true; }, 8000);
    }, true);
  } catch { /* app-shell extras are optional; never break the page */ }
}
