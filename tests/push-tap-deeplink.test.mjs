// Native push tap deep link: tapping a price-alert notification inside the
// Capacitor shell must open the alert's asset page (data.url), matching the
// web-push worker's notificationclick. Foreign/http/relative/missing URLs
// must never navigate the shell anywhere.
import { register } from "node:module";
register("data:text/javascript," + encodeURIComponent(`
export async function resolve(spec, ctx, next) {
  if (spec === "@capacitor/push-notifications")
    return { url: "data:text/javascript,export const PushNotifications = globalThis.__pushStub", shortCircuit: true };
  return next(spec, ctx);
}`));

let pass = 0, fail = 0;
const is = (name, got, want) => { if (JSON.stringify(got) === JSON.stringify(want)) pass++; else { fail++; console.log(`FAIL ${name}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`); } };

const calls = { listeners: {} };
globalThis.__pushStub = {
  requestPermissions: async () => ({ receive: "granted" }),
  checkPermissions: async () => ({ receive: "granted" }),
  addListener: (ev, cb) => { (calls.listeners[ev] ||= []).push(cb); },
  register: async () => {},
};
globalThis.window = {
  Capacitor: { isNativePlatform: () => true, getPlatform: () => "android" },
  location: { href: "https://radarprice.org/ar/eg/" },
};
globalThis.fetch = async () => ({ ok: true });
// No stored settings choice: init must stay silent (no prompt/register)
// yet still attach the tap listener this test exercises.
globalThis.localStorage = { getItem: () => null, setItem: () => {} };

const { initPush } = await import("../web/src/scripts/push.ts");
await initPush("https://api.radarprice.org", "ar", "EG");

is("tap listener registered once", (calls.listeners.pushNotificationActionPerformed || []).length, 1);
const tap = (url) => (calls.listeners.pushNotificationActionPerformed || []).forEach((cb) =>
  cb(url === undefined ? {} : { actionId: "tap", notification: { data: { url } } }));

tap("https://radarprice.org/ar/eg/gold/");
is("apex asset page opens", window.location.href, "https://radarprice.org/ar/eg/gold/");

tap("https://world.radarprice.org/ka/ge/gold/");
is("world asset page opens", window.location.href, "https://world.radarprice.org/ka/ge/gold/");

for (const bad of [
  "https://evil.example/ar/eg/gold/",
  "https://radarprice.org.evil.example/",
  "http://radarprice.org/ar/eg/gold/",
  "/ar/eg/gold/",
  "javascript:alert(1)",
  "",
  42,
  null,
  undefined,
]) {
  tap(bad);
  is(`ignored ${String(bad)}`, window.location.href, "https://world.radarprice.org/ka/ge/gold/");
}

// Malformed action shapes never throw.
for (const shape of [null, undefined, {}, { notification: null }, { notification: { data: null } }]) {
  (calls.listeners.pushNotificationActionPerformed || []).forEach((cb) => cb(shape));
}
is("malformed shapes ignored", window.location.href, "https://world.radarprice.org/ka/ge/gold/");

console.log(`${pass}/${pass + fail}`);
process.exit(fail ? 1 : 0);
