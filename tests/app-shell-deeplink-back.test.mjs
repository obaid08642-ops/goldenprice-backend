// App-shell behaviour: Android back button walks history before
// exiting, App Links / Universal Links (warm appUrlOpen and cold
// getLaunchUrl) open the linked Radar Price page inside the shell,
// and foreign/http/relative URLs never navigate anywhere.
let pass = 0, fail = 0;
const is = (name, got, want) => { if (JSON.stringify(got) === JSON.stringify(want)) pass++; else { fail++; console.log(`FAIL ${name}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`); } };

const calls = { listeners: {}, backs: 0, exits: 0, registered: [] };
let launchUrl = "https://radarprice.org/ar/eg/gold/";
const appStub = {
  addListener: (ev, cb) => { (calls.listeners[ev] ||= []).push(cb); },
  exitApp: () => { calls.exits++; },
  getLaunchUrl: async () => ({ url: launchUrl }),
};
globalThis.window = {
  Capacitor: {
    isNativePlatform: () => true,
    registerPlugin: (name) => { calls.registered.push(name); return appStub; },
  },
  location: { href: "https://radarprice.org/" },
  history: { back: () => { calls.backs++; } },
};

// Document stub for the app-feel layer: gesture lock + navigation skeleton.
const docListeners = {};
const skel = { hidden: true };
globalThis.document = {
  addEventListener: (ev, cb) => { (docListeners[ev] ||= []).push(cb); },
  getElementById: (id) => (id === "rp-skel-nav" ? skel : null),
};
window.location.pathname = "/ar/eg/gold/";

const { initAppShell, radarTarget } = await import("../web/src/scripts/app-shell.ts");
initAppShell();
initAppShell(); // idempotent: second call must not stack listeners
await new Promise((r) => setTimeout(r, 0)); // let getLaunchUrl resolve

is("each plugin requested once (App + app-feel bars)", calls.registered, ["App", "StatusBar", "NavigationBar"]);
is("backButton listener once", (calls.listeners.backButton || []).length, 1);
is("appUrlOpen listener once", (calls.listeners.appUrlOpen || []).length, 1);
is("cold launch deep link opens asset page", window.location.href, "https://radarprice.org/ar/eg/gold/");

const fire = (ev, data) => (calls.listeners[ev] || []).forEach((cb) => cb(data));

fire("appUrlOpen", { url: "https://world.radarprice.org/ka/ge/gold/" });
is("warm deep link opens world page", window.location.href, "https://world.radarprice.org/ka/ge/gold/");

for (const bad of [
  "https://evil.example/ar/eg/gold/",
  "https://radarprice.org.evil.example/",
  "https://sub.radarprice.org/ar/eg/gold/",
  "http://radarprice.org/ar/eg/gold/",
  "/ar/eg/gold/",
  "javascript:alert(1)",
  "",
  42,
  null,
  undefined,
]) {
  fire("appUrlOpen", { url: bad });
  is(`ignored ${String(bad)}`, window.location.href, "https://world.radarprice.org/ka/ge/gold/");
}
for (const shape of [null, undefined, {}, { url: null }]) fire("appUrlOpen", shape);
is("malformed appUrlOpen ignored", window.location.href, "https://world.radarprice.org/ka/ge/gold/");

fire("backButton", { canGoBack: true });
is("back with history goes back", [calls.backs, calls.exits], [1, 0]);
fire("backButton", { canGoBack: false });
is("back at root asks confirm first (double-press exit)", [calls.backs, calls.exits], [1, 0]);
fire("backButton", { canGoBack: false });
is("second root back exits", [calls.backs, calls.exits], [1, 1]);
fire("backButton", null);
is("malformed backButton never throws", calls.exits >= 1, true);

is("radarTarget apex", radarTarget("https://radarprice.org/en/us/bitcoin/"), "https://radarprice.org/en/us/bitcoin/");
is("radarTarget foreign", radarTarget("https://example.com/"), null);
is("radarTarget non-string", radarTarget(7), null);

// Zoom unlocked (Phase 3 accessibility): no gesture-event swallow.
for (const ev of ["gesturestart", "gesturechange", "gestureend"]) {
  is(`${ev} not listened to`, (docListeners[ev] || []).length, 0);
}
// Pull-to-refresh listeners registered in app context.
for (const ev of ["touchstart", "touchmove", "touchend"]) {
  is(`${ev} listener once`, (docListeners[ev] || []).length, 1);
}

// Navigation skeleton: internal link tap shows it, hash jump does not.
const click = (href) => (docListeners.click || []).forEach((cb) => cb({
  target: { closest: () => ({ href, target: "", hasAttribute: () => false }) },
}));
click("https://radarprice.org/ar/eg/silver/");
is("skeleton shows on internal navigation", skel.hidden, false);
skel.hidden = true;
click("https://radarprice.org/ar/eg/gold/#chart");
is("skeleton hidden on hash jump", skel.hidden, true);
click("https://evil.example/");
is("skeleton hidden on foreign link", skel.hidden, true);

console.log(`app-shell-deeplink-back ${pass}/${pass + fail}`);
process.exit(fail ? 1 : 0);
