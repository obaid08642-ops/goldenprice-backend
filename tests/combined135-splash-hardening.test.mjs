// 135: app-shell splash hardening — a null 2d context, a poisoned
// devicePixelRatio, a zero-size canvas at import, a missing matchMedia,
// a duplicate chunk evaluation, or an overlay that is never removed must
// not throw in the shell or spin a canvas loop forever. Normal Capacitor
// behaviour (reduced-motion static frame, animated loop, resize refit)
// must pass through unchanged.
let pass = 0, fail = 0;
const is = (name, got, want) => { if (JSON.stringify(got) === JSON.stringify(want)) pass++; else { fail++; console.log(`FAIL ${name}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`); } };
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log(`FAIL ${name}`); } };

let seq = 0;
function makeCtx() {
  const calls = { clearRect: 0, arc: 0 };
  const ctx = new Proxy({ calls }, {
    get(t, p) {
      if (p === "calls") return t.calls;
      if (p === "createRadialGradient") return () => ({ addColorStop() {} });
      if (typeof p === "string" && !(p in t)) return (...a) => { if (p in calls) calls[p]++; };
      return t[p];
    },
    set() { return true; },
  });
  return ctx;
}
function scenario({ capacitor = true, reduced = true, dpr = 2, size = 200, sphereCtx = true, radarCtx = true, matchMedia = true } = {}) {
  const sCtx = makeCtx(), rCtx = makeCtx();
  const mkCanvas = (hasCtx, ctx) => ({
    clientWidth: size, clientHeight: size, width: 300, height: 150, isConnected: true,
    getContext: () => (hasCtx ? ctx : null),
  });
  const sphere = mkCanvas(sphereCtx, sCtx), radar = mkCanvas(radarCtx, rCtx);
  const listeners = {}, removed = [];
  let rafCb = null, rafCount = 0;
  globalThis.window = {
    ...(capacitor ? { Capacitor: {} } : {}),
    devicePixelRatio: dpr,
    addEventListener: (ev, cb) => { (listeners[ev] ||= []).push(cb); },
    removeEventListener: (ev, cb) => { removed.push(ev); listeners[ev] = (listeners[ev] || []).filter((c) => c !== cb); },
    ...(matchMedia ? { matchMedia: () => ({ matches: reduced }) } : {}),
  };
  globalThis.document = { hidden: false, getElementById: (id) => (id === "rp-sphere" ? sphere : id === "rp-radar" ? radar : null) };
  globalThis.requestAnimationFrame = (cb) => { rafCb = cb; rafCount++; return rafCount; };
  return {
    sphere, radar, sCtx, rCtx, listeners, removed,
    get rafCb() { return rafCb; }, get rafCount() { return rafCount; },
    clearRaf() { rafCb = null; },
    resize() { [...(listeners.resize || [])].forEach((cb) => cb()); },
    async load() { await import(`../web/src/scripts/splash.ts?case=${++seq}`); },
  };
}

// normal reduced-motion: one static frame, canvas sized clientWidth*dpr(cap 2)
{
  const s = scenario({ reduced: true, dpr: 3 });
  await s.load();
  is("reduced sphere sized capped dpr", [s.sphere.width, s.sphere.height], [400, 400]);
  ok("reduced drew sphere", s.sCtx.calls.clearRect >= 1 && s.sCtx.calls.arc > 100);
  ok("reduced drew radar", s.rCtx.calls.clearRect >= 1);
  is("reduced no raf loop", s.rafCount, 0);
  // resize refits both canvases and redraws the static frame
  s.sphere.clientWidth = s.sphere.clientHeight = 100;
  s.radar.clientWidth = s.radar.clientHeight = 100;
  const before = s.sCtx.calls.clearRect;
  s.resize();
  is("resize refit", [s.sphere.width, s.radar.width], [200, 200]);
  ok("resize redraws static", s.sCtx.calls.clearRect > before);
}

// null 2d contexts must not throw in the shell
for (const [name, opts] of [["sphere ctx null", { sphereCtx: false }], ["radar ctx null", { radarCtx: false }]]) {
  const s = scenario(opts);
  let threw = false;
  try { await s.load(); } catch { threw = true; }
  ok(`${name} no throw`, !threw);
  is(`${name} no loop`, s.rafCount, 0);
}

// poisoned devicePixelRatio must not produce NaN/Infinity canvas sizes
for (const [name, dpr] of [["NaN", NaN], ["Infinity", Infinity], ["negative", -2], ["zero", 0], ["string", "x"]]) {
  const s = scenario({ dpr });
  await s.load();
  ok(`dpr ${name} finite positive size`, Number.isFinite(s.sphere.width) && s.sphere.width > 0 && s.sphere.width <= 400);
}

// zero-size canvas at import (overlay not laid out yet): keep default
// bitmap instead of collapsing to 0, then refit on resize
{
  const s = scenario({ size: 0 });
  await s.load();
  is("zero-size keeps default bitmap", [s.sphere.width, s.radar.width], [300, 300]);
  s.sphere.clientWidth = s.sphere.clientHeight = 200;
  s.radar.clientWidth = s.radar.clientHeight = 200;
  s.resize();
  is("zero-size refits on resize", [s.sphere.width, s.radar.width], [400, 400]);
}

// missing matchMedia (old webview) must not throw
{
  const s = scenario({ matchMedia: false });
  let threw = false;
  try { await s.load(); } catch { threw = true; }
  ok("no matchMedia no throw", !threw);
  ok("no matchMedia still draws", s.sCtx.calls.clearRect >= 1);
}

// duplicate chunk evaluation: one listener, one loop
{
  const s = scenario({ reduced: false });
  await s.load();
  const listenersAfterFirst = (s.listeners.resize || []).length;
  const rafAfterFirst = s.rafCount;
  await s.load(); // same window/document, fresh module evaluation
  is("duplicate no second listener", (s.listeners.resize || []).length, listenersAfterFirst);
  is("duplicate no second loop", s.rafCount, rafAfterFirst);
}

// animated loop is capped: if the overlay is never removed the loop
// stops instead of burning CPU/battery forever
{
  const s = scenario({ reduced: false });
  await s.load();
  ok("animated loop started", s.rafCount >= 1);
  const t0 = performance.now();
  let cb = s.rafCb;
  for (const dt of [1000, 5000, 11000]) { s.clearRaf(); cb(t0 + dt); cb = s.rafCb; if (!cb) break; }
  const drawsAtCap = s.sCtx.calls.clearRect;
  if (cb) { s.clearRaf(); cb(t0 + 60000); }
  ok("loop stops after cap", s.rafCb === null);
  ok("no draws after cap", s.sCtx.calls.clearRect <= drawsAtCap + 1);
}

// disconnect: resize listener removes itself instead of leaking per page
{
  const s = scenario({ reduced: true });
  await s.load();
  s.sphere.isConnected = false;
  s.resize();
  is("listener removed on disconnect", s.removed, ["resize"]);
  is("no listeners left", (s.listeners.resize || []).length, 0);
}

// no Capacitor (web): exits immediately, no listener, no draw
{
  const s = scenario({ capacitor: false });
  await s.load();
  is("web no listener", (s.listeners.resize || []).length, 0);
  is("web no draw", s.sCtx.calls.clearRect, 0);
  is("web no raf", s.rafCount, 0);
}

console.log(`combined135 splash: ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
