// Pure decisions for native-feel round 2 (testable, no DOM).
export function edgeSwipe({ startX, dx, dy, width, rtl = false, velocity = 0 } = {}) {
  if (![startX, dx, dy, width].every(Number.isFinite) || width <= 0) return "ignore";
  const edge = rtl ? startX > width - 24 : startX < 24;
  const toward = rtl ? -dx : dx;
  if (!edge || Math.abs(dy) > Math.abs(dx)) return "ignore";
  if (toward > 72 || (toward > 36 && Math.abs(velocity) > 0.45)) return "back";
  return toward > 8 ? "preview" : "ignore";
}
export function keyboardState({ innerHeight, visualHeight, offsetTop = 0 } = {}) {
  if (![innerHeight, visualHeight].every(Number.isFinite)) return { open: false, height: 0 };
  const height = Math.max(0, Math.round(innerHeight - visualHeight - offsetTop));
  return { open: height > 120, height: height > 120 ? height : 0 };
}
export function progressStep(current, done = false) {
  if (done) return 100;
  const c = Number.isFinite(current) ? current : 0;
  return Math.min(92, c + Math.max(2, (92 - c) * 0.18));
}
export function longPressDue({ downAt, now, movedPx = 0 } = {}) {
  return Number.isFinite(downAt) && Number.isFinite(now) && now - downAt >= 480 && movedPx <= 10;
}
export function orientationClass(width, height) {
  if (![width, height].every(Number.isFinite)) return "portrait";
  return width > height && height < 500 ? "landscape-compact" : width > height ? "landscape" : "portrait";
}
export function notificationSettingsUrl(platform) {
  if (platform === "ios") return "app-settings:";
  if (platform === "android") return "intent:#Intent;action=android.settings.APP_NOTIFICATION_SETTINGS;S.android.provider.extra.APP_PACKAGE=com.radarprice.app;end";
  return null;
}
export function fontScaleFromRoot(px) {
  const n = Number(px);
  if (!Number.isFinite(n) || n <= 0) return 1;
  return Math.min(1.3, Math.max(0.85, n / 16));
}
