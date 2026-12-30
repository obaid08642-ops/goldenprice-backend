// 134: store-app push registration hardening — the client must mirror the
// server contract (token 20..512, platform ios|android, lang <=5, cc <=2
// upper) instead of prompting for permission and posting payloads the
// server always 400s, and repeated init/registration events must not
// stack listeners or duplicate POSTs against the 10/hour rate limit.
// 2026-12-25 settings contract: initPush must NEVER prompt or register
// on its own (no auto spam); it silently re-registers only when the
// stored settings choice is enabled and permission already stands.
// The prompt belongs to enablePush() from the settings screen.
import { register } from "node:module";
register("data:text/javascript," + encodeURIComponent(`
export async function resolve(spec, ctx, next) {
  if (spec === "@capacitor/push-notifications")
    return { url: "data:text/javascript,export const PushNotifications = globalThis.__pushStub", shortCircuit: true };
  return next(spec, ctx);
}`));

let pass = 0, fail = 0;
const is = (name, got, want) => { if (JSON.stringify(got) === JSON.stringify(want)) pass++; else { fail++; console.log(`FAIL ${name}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`); } };
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log(`FAIL ${name}`); } };

const TOKEN = "t".repeat(64);
let seq = 0;
// Fresh module per scenario (module-level dedupe state), shared stub object.
const PREFS = { enabled: true, types: { alerts: true, daily: false, news: false }, quiet: { enabled: false, start: "22:00", end: "07:00" }, tzOffsetMinutes: 180, favorites: ["GOLD"] };
async function scenario({ platform = "ios", native = true, perm = "granted", registerThrows = false, fetchImpl, prefs = PREFS, fmToken = TOKEN } = {}) {
  const calls = { perm: 0, register: 0, listeners: {}, fetches: [] };
  globalThis.__pushStub = globalThis.__pushStub || {};
  Object.assign(globalThis.__pushStub, {
    requestPermissions: async () => { calls.perm++; return { receive: perm }; },
    checkPermissions: async () => ({ receive: perm }),
    addListener: (ev, cb) => { (calls.listeners[ev] ||= []).push(cb); },
    register: async () => { calls.register++; if (registerThrows) throw new Error("nope"); },
  });
  // Phase 5: iOS registers through the Firebase Messaging plugin in the
  // shell (FCM token), not @capacitor/push-notifications (raw APNs).
  const firebaseMessaging = {
    requestPermissions: async () => { calls.perm++; return { receive: perm }; },
    checkPermissions: async () => ({ receive: perm }),
    addListener: (ev, cb) => { (calls.listeners[ev] ||= []).push(cb); },
    getToken: async () => { calls.register++; if (registerThrows) throw new Error("nope"); return { token: fmToken }; },
    deleteToken: async () => {},
  };
  globalThis.window = { Capacitor: { isNativePlatform: () => native, getPlatform: () => platform, Plugins: { FirebaseMessaging: firebaseMessaging } } };
  const store = new Map(prefs ? [["rp_notif_prefs", JSON.stringify(prefs)]] : []);
  globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
  globalThis.fetch = fetchImpl || (async (url, opts) => { calls.fetches.push([url, JSON.parse(opts.body)]); return { ok: true }; });
  const { initPush, enablePush } = await import(`../web/src/scripts/push.ts?case=${++seq}`);
  const fire = (ev, arg) => {
    (calls.listeners[ev] || []).forEach((cb) => cb(arg));
    // iOS registration events arrive via Firebase tokenReceived
    if (ev === "registration") (calls.listeners.tokenReceived || []).forEach((cb) => cb({ token: arg?.value }));
  };
  const settle = () => new Promise((r) => setTimeout(r, 10));
  return { calls, initPush, enablePush, fire, settle };
}

// enabled choice + granted permission: silent register, NO prompt,
// listener, one POST carrying the prefs, exact body
{
  const s = await scenario();
  await s.initPush("https://api.radarprice.org", "ar", "eg");
  is("init never prompts", s.calls.perm, 0);
  is("register once", s.calls.register, 1);
  ok("listener before register", (s.calls.listeners.tokenReceived || []).length === 1);
  s.fire("registration", { value: TOKEN });
  await s.settle();
  is("one POST exact", s.calls.fetches, [["https://api.radarprice.org/api/push/register", { token: TOKEN, platform: "ios", tokenKind: "fcm", lang: "ar", cc: "EG", prefs: PREFS }]]);
  // same token event again: no duplicate POST
  s.fire("registration", { value: TOKEN });
  await s.settle();
  is("same token deduped", s.calls.fetches.length, 1);
  // rotated token: posted
  s.fire("registration", { value: "u".repeat(64) });
  await s.settle();
  is("rotated token posted", s.calls.fetches.length, 2);
  // repeated init after success: no second prompt/listener/register
  await s.initPush("https://api.radarprice.org", "ar", "eg");
  is("re-init no prompt", s.calls.perm, 0);
  is("re-init no listener stack", (s.calls.listeners.tokenReceived || []).length, 1);
  is("re-init no register", s.calls.register, 1);
}

// concurrent init calls share one flow
{
  const s = await scenario({ platform: "android" });
  await Promise.all([s.initPush("https://api.radarprice.org/", "en", "US"), s.initPush("https://api.radarprice.org/", "en", "US")]);
  is("concurrent no prompt", s.calls.perm, 0);
  is("concurrent listener once", (s.calls.listeners.registration || []).length, 1);
  s.fire("registration", { value: TOKEN });
  await s.settle();
  is("trailing slash normalized", s.calls.fetches[0][0], "https://api.radarprice.org/api/push/register");
}

// platform the server always rejects: never prompt at all
for (const platform of ["web", "", "electron", null, 42]) {
  const s = await scenario({ platform });
  await s.initPush("https://api.radarprice.org", "ar", "EG");
  is(`platform ${String(platform)} no prompt`, s.calls.perm, 0);
  is(`platform ${String(platform)} no register`, s.calls.register, 0);
}

// invalid api base: never prompt, never fetch garbage
for (const api of ["", "not a url", "javascript:alert(1)", "//evil.example", null, undefined, 42]) {
  const s = await scenario();
  await s.initPush(api, "ar", "EG");
  is(`api ${String(api)} no prompt`, s.calls.perm, 0);
}

// invalid tokens never posted (server: 20..512 chars)
{
  const s = await scenario({ fmToken: "" });
  await s.initPush("https://api.radarprice.org", "ar", "EG");
  for (const bad of ["", "short", "x".repeat(513), null, undefined, 42, {}, "   "]) s.fire("registration", { value: bad });
  s.fire("registration", null);
  s.fire("registration", undefined);
  await s.settle();
  is("invalid tokens not posted", s.calls.fetches.length, 0);
  s.fire("registration", { value: "y".repeat(20) });
  await s.settle();
  is("20-char token posted", s.calls.fetches.length, 1);
}

// lang/cc mirrored to server caps, non-strings become empty
{
  const s = await scenario();
  await s.initPush("https://api.radarprice.org", "zh-tw-extra", "egy");
  s.fire("registration", { value: TOKEN });
  await s.settle();
  is("lang capped 5", s.calls.fetches[0][1].lang, "zh-tw");
  is("cc capped 2 upper", s.calls.fetches[0][1].cc, "EG");
  const s2 = await scenario();
  await s2.initPush("https://api.radarprice.org", null, {});
  s2.fire("registration", { value: TOKEN });
  await s2.settle();
  is("non-string lang/cc empty", [s2.calls.fetches[0][1].lang, s2.calls.fetches[0][1].cc], ["", ""]);
}

// permission denied: init stays silent (no prompt, no register) but the
// tap listener is attached; only enablePush() may prompt, from settings
{
  const s = await scenario({ perm: "denied" });
  await s.initPush("https://api.radarprice.org", "ar", "EG");
  is("denied no register", s.calls.register, 0);
  is("denied init no prompt", s.calls.perm, 0);
  is("denied tap listener attached", (s.calls.listeners.notificationActionPerformed || []).length, 1);
  const state = await s.enablePush("https://api.radarprice.org", "ar", "EG", PREFS);
  is("enablePush prompts once", s.calls.perm, 1);
  is("enablePush denied state", state, "denied");
  is("enablePush denied no register", s.calls.register, 0);
}

// no stored choice / master off: init never prompts or registers
for (const prefs of [null, { ...PREFS, enabled: false }]) {
  const s = await scenario({ prefs });
  await s.initPush("https://api.radarprice.org", "ar", "EG");
  is(`choice ${prefs ? "off" : "absent"} no prompt`, s.calls.perm, 0);
  is(`choice ${prefs ? "off" : "absent"} no register`, s.calls.register, 0);
}

// register() throws: retry possible without stacking listeners
{
  const s = await scenario({ registerThrows: true });
  await s.initPush("https://api.radarprice.org", "ar", "EG");
  await s.initPush("https://api.radarprice.org", "ar", "EG");
  is("register retried", s.calls.register, 2);
  is("listener not stacked on retry", (s.calls.listeners.tokenReceived || []).length, 1);
}

// failed POST does not mark token sent: same event retries, success dedupes
{
  let n = 0;
  const s = await scenario({ fetchImpl: async () => { n++; return { ok: n > 1 }; } });
  await s.initPush("https://api.radarprice.org", "ar", "EG");
  s.fire("registration", { value: TOKEN }); await s.settle();
  s.fire("registration", { value: TOKEN }); await s.settle();
  s.fire("registration", { value: TOKEN }); await s.settle();
  is("retry after failed POST then dedupe", n, 2);
}

// browser (not native): inert
{
  const s = await scenario({ native: false });
  await s.initPush("https://api.radarprice.org", "ar", "EG");
  is("browser inert", [s.calls.perm, s.calls.register], [0, 0]);
}

console.log(`${pass}/${pass + fail}`);
process.exit(fail ? 1 : 0);
