// Phase 3 slice C — UX motion system: spring physics, haptics, bottom
// sheets (drag/swipe), web skeletons, optimistic helpers.
//
// Design-shape boundary: layout/tokens belong to the design slice and
// the approved v3 shape. This module only adds motion + interaction
// behaviour to surfaces that already exist (country/language dropdown
// panels, the push-alert panel) and never restyles page layout.
//
// Every entry point is guarded: no Capacitor, no vibrate, reduced
// motion, or a missing element all degrade to the pre-existing
// behaviour instead of breaking the page.

export const reducedMotion = (): boolean => {
  try { return typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches; }
  catch { return false; }
};

// ---- spring physics -------------------------------------------------
// Critically-damped-ish spring integrated per frame. Pure step function
// exported for tests: given state + target + dt it returns next state.
export type SpringState = { x: number; v: number };
export type SpringOpts = { stiffness?: number; damping?: number; mass?: number };
export function springStep(s: SpringState, target: number, dt: number, o: SpringOpts = {}): SpringState {
  const k = o.stiffness ?? 320, c = o.damping ?? 30, m = o.mass ?? 1;
  const step = Math.min(Math.max(dt, 0), 0.05); // clamp tab-switch gaps
  const f = -k * (s.x - target) - c * s.v;
  const v = s.v + (f / m) * step;
  return { x: s.x + v * step, v };
}
export const springSettled = (s: SpringState, target: number): boolean =>
  Math.abs(s.x - target) < 0.5 && Math.abs(s.v) < 12;

// Animate a numeric value with the spring; returns a cancel function.
// Reduced motion (or no rAF) jumps straight to the target.
export function springTo(from: number, to: number, apply: (x: number) => void, o: SpringOpts & { velocity?: number; onDone?: () => void } = {}): () => void {
  if (reducedMotion() || typeof requestAnimationFrame !== "function") { apply(to); o.onDone?.(); return () => {}; }
  let s: SpringState = { x: from, v: o.velocity ?? 0 };
  let raf = 0, last = performance.now(), dead = false;
  const frame = (now: number) => {
    if (dead) return;
    s = springStep(s, to, (now - last) / 1000, o);
    last = now;
    if (springSettled(s, to)) { apply(to); o.onDone?.(); return; }
    apply(s.x);
    raf = requestAnimationFrame(frame);
  };
  raf = requestAnimationFrame(frame);
  return () => { dead = true; cancelAnimationFrame(raf); };
}

// CSS-side spring easing tokens live in ux-motion.css (--rp-spring-*);
// this mirrors the same curves for WAAPI users.
export const SPRING_EASING = "cubic-bezier(.22,1.36,.36,1)";
export const SPRING_EASING_SOFT = "cubic-bezier(.25,1.12,.4,1)";

// ---- haptics ---------------------------------------------------------
// Native: Capacitor Haptics plugin via registerPlugin (same pattern as
// app-shell's App plugin — web layer never imports @capacitor/haptics,
// the shell adds it to app/package.json; older store builds without it
// fall through to vibrate). Web: navigator.vibrate, guarded. iOS Safari
// has neither — silently no-op. Never throws, never blocks.
export type HapticKind = "tap" | "select" | "success" | "warning" | "error";
const VIBRATE: Record<HapticKind, number | number[]> = {
  tap: 8, select: 12, success: [12, 40, 18], warning: [24, 40, 24], error: [40, 50, 40],
};
type HapticsPlugin = {
  impact?: (o: { style: string }) => Promise<unknown>;
  notification?: (o: { type: string }) => Promise<unknown>;
  selectionStart?: () => Promise<unknown>;
};
let hapticsPlugin: HapticsPlugin | null | undefined;
function nativeHaptics(): HapticsPlugin | null {
  if (hapticsPlugin !== undefined) return hapticsPlugin;
  try {
    const cap = (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean; registerPlugin?: (n: string) => HapticsPlugin } }).Capacitor;
    hapticsPlugin = cap?.isNativePlatform?.() && typeof cap.registerPlugin === "function" ? cap.registerPlugin("Haptics") : null;
  } catch { hapticsPlugin = null; }
  return hapticsPlugin;
}
export function haptic(kind: HapticKind = "tap"): void {
  try {
    const p = typeof window !== "undefined" ? nativeHaptics() : null;
    if (p) {
      const call = kind === "success" || kind === "warning" || kind === "error"
        ? p.notification?.({ type: kind.toUpperCase() })
        : kind === "select" ? p.selectionStart?.() : p.impact?.({ style: "LIGHT" });
      if (call) { void Promise.resolve(call).catch(() => {}); return; }
    }
    if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") navigator.vibrate(VIBRATE[kind]);
  } catch { /* haptics are garnish */ }
}

// ---- optimistic helper ----------------------------------------------
// Apply instantly, run the real work, roll back on failure. Used by
// watchlist/alerts/favourites so the UI never waits on the network
// but also never lies when the write fails.
export async function optimistic<T>(apply: () => void, work: () => Promise<T>, rollback: () => void): Promise<T> {
  apply();
  try { return await work(); }
  catch (e) { rollback(); throw e; }
}

// ---- web skeleton ----------------------------------------------------
// Dimension-matched placeholder rows (same box the real rows occupy,
// so swap-in causes no layout shift). aria-hidden; caller owns the
// aria-busy state on the container.
export function skeletonRows(count: number, rowHeight = 48): string {
  const n = Math.max(0, Math.min(count, 12));
  return Array.from({ length: n }, () =>
    `<li class="rp-skel-row" aria-hidden="true" style="min-height:${rowHeight}px"><span class="rp-sk rp-sk-line"></span></li>`).join("");
}
export function skeletonTiles(count: number): string {
  const n = Math.max(0, Math.min(count, 12));
  return Array.from({ length: n }, () => `<div class="rp-sk rp-sk-tile" aria-hidden="true"></div>`).join("");
}

// ---- bottom sheets ---------------------------------------------------
// On narrow screens the country/language dropdown panels and the
// push-alert panel become bottom sheets: backdrop, drag handle,
// pointer drag with velocity-aware swipe-to-dismiss, spring snap-back,
// Escape/backdrop close, focus returns to the opener. Desktop keeps
// the existing dropdown/card behaviour untouched (media-gated in CSS;
// the drag wiring itself only engages while the sheet class applies).
const SHEET_MQ = "(max-width:900px)";
export const sheetMode = (): boolean => {
  try { return typeof matchMedia === "function" && matchMedia(SHEET_MQ).matches; } catch { return false; }
};
// Pure decision for tests: dismiss when dragged far or flicked fast.
export const shouldDismissSheet = (dy: number, velocityY: number, height: number): boolean =>
  dy > Math.max(72, height * 0.28) || (dy > 24 && velocityY > 0.55);

let backdrop: HTMLElement | null = null;
let backdropTap: (() => void) | null = null;
function ensureBackdrop(): HTMLElement {
  if (!backdrop) {
    backdrop = document.createElement("div");
    backdrop.className = "rp-sheet-backdrop";
    backdrop.hidden = true;
    // One shared backdrop, but its tap must close the sheet that is
    // OPEN now — previously each makeSheet overwrote onclick, so the
    // last-registered panel (language/alert) owned every backdrop tap:
    // tapping outside the country sheet toggled the language sheet
    // instead and the open sheet stayed up (top controls looked dead).
    backdrop.onclick = () => backdropTap?.();
    document.body.appendChild(backdrop);
  }
  return backdrop;
}

export function makeSheet(panel: HTMLElement, close: () => void): void {
  if (panel.dataset.rpSheet) return;
  panel.dataset.rpSheet = "1";
  panel.classList.add("rp-sheet");
  const handle = document.createElement("div");
  handle.className = "rp-sheet-handle";
  handle.setAttribute("aria-hidden", "true");
  panel.prepend(handle);

  let startY = 0, dy = 0, lastY = 0, lastT = 0, vel = 0, dragging = false, cancel: (() => void) | null = null;
  const setY = (y: number) => { panel.style.transform = y ? `translateY(${y}px)` : ""; };
  const snapBack = () => { cancel?.(); cancel = springTo(dy, 0, (x) => { dy = x; setY(x); }, { velocity: vel * 1000 }); };

  handle.addEventListener("pointerdown", (e) => {
    if (!sheetMode()) return;
    dragging = true; startY = lastY = e.clientY; lastT = performance.now(); vel = 0;
    cancel?.();
    handle.setPointerCapture?.(e.pointerId);
    panel.classList.add("rp-sheet-dragging");
  });
  handle.addEventListener("pointermove", (e) => {
    if (!dragging) return;
    const now = performance.now();
    if (now > lastT) vel = (e.clientY - lastY) / (now - lastT); // px/ms
    lastY = e.clientY; lastT = now;
    dy = Math.max(0, e.clientY - startY);
    setY(dy);
  });
  const release = () => {
    if (!dragging) return;
    dragging = false;
    panel.classList.remove("rp-sheet-dragging");
    if (shouldDismissSheet(dy, vel, panel.offsetHeight || 320)) {
      haptic("tap");
      const h = panel.offsetHeight || 320;
      cancel = springTo(dy, h, (x) => { dy = x; setY(x); }, {
        velocity: Math.max(vel * 1000, 240),
        onDone: () => { dy = 0; setY(0); close(); },
      });
    } else snapBack();
  };
  handle.addEventListener("pointerup", release);
  handle.addEventListener("pointercancel", release);

  // Backdrop + open animation track the panel's hidden state, whoever
  // toggles it (Base.astro dropdown code, live.ts bell).
  const sync = () => {
    const open = !panel.hidden && sheetMode();
    const bd = ensureBackdrop();
    if (open) backdropTap = () => { haptic("tap"); close(); };
    bd.hidden = !open;
    document.body.classList.toggle("rp-sheet-open", open);
    if (open && !reducedMotion()) {
      const h = panel.offsetHeight || 320;
      dy = h; setY(h);
      cancel?.();
      cancel = springTo(h, 0, (x) => { dy = x; setY(x); }, { stiffness: 300, damping: 32 });
    } else if (!open) { dy = 0; setY(0); }
  };
  new MutationObserver(sync).observe(panel, { attributes: true, attributeFilter: ["hidden"] });
}

// Wire the known sheet surfaces. Dropdown close = click the toggle
// button again (Base.astro owns open state); alert close = bell click.
export function initSheets(): void {
  try {
    for (const panel of document.querySelectorAll<HTMLElement>(".dd-p")) {
      const btn = panel.closest(".dd")?.querySelector<HTMLElement>(".dd-b");
      makeSheet(panel, () => { if (!panel.hidden) btn?.click(); btn?.focus(); });
    }
    const alert = document.getElementById("push-alert");
    const bell = document.getElementById("push-bell");
    if (alert && bell) makeSheet(alert, () => { if (!alert.hidden) bell.click(); bell.focus(); });
    // Selection haptic on switcher rows + watchlist star + bell.
    document.addEventListener("click", (e) => {
      const t = e.target as HTMLElement | null;
      if (t?.closest?.(".dd-i")) haptic("select");
    }, true);
  } catch { /* sheets are progressive enhancement */ }
}
