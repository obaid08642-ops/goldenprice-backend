// Native-feel round 2: loading bar + page transition, edge-swipe back,
// keyboard-aware layout, long-press haptics, orientation/font-scale
// classes, notification-settings deep link. App-only (imported by
// app-shell after native check); every plugin guarded.
import { edgeSwipe, keyboardState, progressStep, longPressDue, orientationClass, notificationSettingsUrl, fontScaleFromRoot } from "../lib/app-feel2-core.js";

export function initAppFeel2(cap: { registerPlugin?: (n: string) => Record<string, ((...a: never[]) => unknown) | undefined>; getPlatform?: () => string }): void {
  const root = document.documentElement;
  const platform = cap.getPlatform?.() || "";
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;

  // Page-enter transition (CSS animation class, removed after).
  if (!reduced) { root.classList.add("rp-page-enter"); setTimeout(() => root.classList.remove("rp-page-enter"), 320); }

  // Top loading bar: starts on in-app navigation, trickles, completes
  // on pageshow of next document (bar element recreated per document).
  let bar = document.getElementById("rp-loadbar");
  if (!bar) { bar = document.createElement("div"); bar.id = "rp-loadbar"; bar.setAttribute("aria-hidden", "true"); document.body.appendChild(bar); }
  let pct = 0, timer: ReturnType<typeof setInterval> | null = null;
  const setBar = (v: number) => { pct = v; if (bar) { bar.style.transform = `scaleX(${v / 100})`; bar.classList.toggle("on", v > 0 && v < 100); } };
  document.addEventListener("click", (e) => {
    const a = (e.target as HTMLElement | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
    if (!a || e.defaultPrevented || e.metaKey || e.ctrlKey) return;
    let dest: URL; try { dest = new URL(a.href, location.href); } catch { return; }
    if (!/^(world\.)?radarprice\.org$/.test(dest.hostname) || (dest.pathname === location.pathname && dest.hash)) return;
    setBar(12);
    if (timer) clearInterval(timer);
    timer = setInterval(() => setBar(progressStep(pct)), 180);
    setTimeout(() => { if (timer) clearInterval(timer); setBar(0); }, 9000);
  }, true);
  window.addEventListener("pageshow", () => setBar(0));

  // Edge-swipe back with live preview translate (RTL-aware).
  let sx = 0, sy = 0, st = 0, tracking = false;
  document.addEventListener("touchstart", (e) => {
    if (e.touches.length !== 1) { tracking = false; return; }
    sx = e.touches[0].clientX; sy = e.touches[0].clientY; st = Date.now(); tracking = true;
  }, { passive: true });
  document.addEventListener("touchmove", (e) => {
    if (!tracking || reduced) return;
    const dx = e.touches[0].clientX - sx, dy = e.touches[0].clientY - sy;
    const rtl = root.dir === "rtl";
    if (edgeSwipe({ startX: sx, dx, dy, width: innerWidth, rtl }) === "preview") {
      document.body.style.transform = `translateX(${Math.max(-90, Math.min(90, dx * 0.35))}px)`;
    }
  }, { passive: true });
  const endSwipe = (e: TouchEvent) => {
    document.body.style.transform = "";
    if (!tracking) return; tracking = false;
    const t = e.changedTouches?.[0]; if (!t) return;
    const dx = t.clientX - sx, dy = t.clientY - sy;
    const velocity = Math.abs(dx) / Math.max(1, Date.now() - st);
    if (edgeSwipe({ startX: sx, dx, dy, width: innerWidth, rtl: root.dir === "rtl", velocity }) === "back" && history.length > 1) history.back();
  };
  document.addEventListener("touchend", endSwipe, { passive: true });
  document.addEventListener("touchcancel", () => { tracking = false; document.body.style.transform = ""; }, { passive: true });

  // Keyboard: visualViewport drives --rp-kb + class (tab bar hides,
  // focused field scrolls into view). Capacitor Keyboard plugin when
  // present: resize body + accessory bar off (native feel).
  try {
    const kb = cap.registerPlugin?.("Keyboard");
    kb?.setResizeMode?.({ mode: "body" } as never);
    kb?.setAccessoryBarVisible?.({ isVisible: false } as never);
    kb?.setScroll?.({ isDisabled: false } as never);
  } catch { /* plugin optional */ }
  const vv = window.visualViewport;
  const onViewport = () => {
    const st2 = keyboardState({ innerHeight, visualHeight: vv?.height ?? innerHeight, offsetTop: vv?.offsetTop ?? 0 });
    root.classList.toggle("rp-kb-open", st2.open);
    root.style.setProperty("--rp-kb", `${st2.height}px`);
    if (st2.open && document.activeElement instanceof HTMLElement) {
      setTimeout(() => document.activeElement?.scrollIntoView({ block: "center", behavior: reduced ? "auto" : "smooth" }), 60);
    }
  };
  vv?.addEventListener("resize", onViewport); vv?.addEventListener("scroll", onViewport);

  // Orientation + system font scale classes/vars.
  const onResize = () => {
    root.dataset.rpOrient = orientationClass(innerWidth, innerHeight);
    const px = parseFloat(getComputedStyle(root).fontSize);
    root.style.setProperty("--rp-font-scale", String(fontScaleFromRoot(px)));
  };
  addEventListener("resize", onResize); addEventListener("orientationchange", () => setTimeout(onResize, 120)); onResize();

  // Long-press: haptic tick + suppress WebView context menu on chrome,
  // keep it on selectable price/content text.
  let downAt = 0, downX = 0, downY = 0, pressTimer: ReturnType<typeof setTimeout> | null = null;
  document.addEventListener("touchstart", (e) => {
    downAt = Date.now(); downX = e.touches[0]?.clientX ?? 0; downY = e.touches[0]?.clientY ?? 0;
    if (pressTimer) clearTimeout(pressTimer);
    pressTimer = setTimeout(() => {
      if (longPressDue({ downAt, now: Date.now(), movedPx: 0 })) {
        try { cap.registerPlugin?.("Haptics")?.impact?.({ style: "LIGHT" } as never); } catch { /* optional */ }
        try { navigator.vibrate?.(10); } catch { /* optional */ }
      }
    }, 500);
  }, { passive: true });
  const cancelPress = () => { if (pressTimer) clearTimeout(pressTimer); };
  document.addEventListener("touchmove", (e) => {
    if (Math.hypot((e.touches[0]?.clientX ?? 0) - downX, (e.touches[0]?.clientY ?? 0) - downY) > 10) cancelPress();
  }, { passive: true });
  document.addEventListener("touchend", cancelPress, { passive: true });
  document.addEventListener("contextmenu", (e) => {
    const t = e.target as HTMLElement | null;
    if (t?.closest?.("a,button,.bnav,.hd,.ft,img")) e.preventDefault();
  });

  // Notification settings deep link (used by notifications UI).
  (window as unknown as { __rpOpenNotificationSettings?: unknown }).__rpOpenNotificationSettings = () => {
    const url = notificationSettingsUrl(platform);
    if (url) window.location.href = url;
    return !!url;
  };
  document.querySelectorAll("[data-rp-notif-settings]").forEach((el) => {
    el.addEventListener("click", () => { (window as unknown as { __rpOpenNotificationSettings?: () => boolean }).__rpOpenNotificationSettings?.(); });
  });
}
