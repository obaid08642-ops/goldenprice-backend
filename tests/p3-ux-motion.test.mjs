// Phase 3 slice C — UX motion: spring physics converges, sheet
// dismiss decisions, haptics guard, optimistic rollback, skeletons,
// zoom unlocked, 48px touch floor pins.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => readFileSync(join(root, p), "utf8");
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log(`FAIL ${name}`); } };

// DOM-free import: ux-motion guards every browser access.
globalThis.window = {};
const vib = [];
Object.defineProperty(globalThis, "navigator", { value: { vibrate: (p) => { vib.push(p); return true; } }, configurable: true });
const ux = await import("../web/src/scripts/ux-motion.ts");

// Spring converges to target and settles.
let s = { x: 320, v: 0 };
for (let i = 0; i < 600 && !ux.springSettled(s, 0); i++) s = ux.springStep(s, 0, 1 / 60);
ok("spring settles at target", ux.springSettled(s, 0) && Math.abs(s.x) < 1);
// dt clamp: a huge frame gap cannot explode the integrator.
const big = ux.springStep({ x: 100, v: 0 }, 0, 10);
ok("spring dt clamped", Number.isFinite(big.x) && Math.abs(big.x) < 200);
// Overshoot exists (spring, not a plain ease) with default tuning.
let o = { x: 100, v: 0 }, min = 100;
for (let i = 0; i < 240; i++) { o = ux.springStep(o, 0, 1 / 60); min = Math.min(min, o.x); }
ok("spring overshoots slightly", min < 0 && min > -30);

// Sheet dismiss: far drag or fast flick dismisses, small drag snaps back.
ok("sheet far drag dismisses", ux.shouldDismissSheet(160, 0, 400));
ok("sheet flick dismisses", ux.shouldDismissSheet(40, 0.9, 400));
ok("sheet small drag snaps back", !ux.shouldDismissSheet(30, 0.1, 400));
ok("sheet upward never dismisses", !ux.shouldDismissSheet(-80, -1, 400));

// Haptics: vibrate fallback fires, never throws without support.
ux.haptic("success");
ok("haptic vibrate fallback", vib.length === 1);
Object.defineProperty(globalThis, "navigator", { value: {}, configurable: true });
let threw = false;
try { ux.haptic("error"); } catch { threw = true; }
ok("haptic no-support is silent", !threw);

// Optimistic: applies instantly, rolls back on failure.
const seq = [];
await ux.optimistic(() => seq.push("apply"), async () => { seq.push("work"); }, () => seq.push("rollback"));
ok("optimistic success path", seq.join() === "apply,work");
seq.length = 0;
await ux.optimistic(() => seq.push("apply"), async () => { throw new Error("no"); }, () => seq.push("rollback")).catch(() => {});
ok("optimistic rollback path", seq.join() === "apply,rollback");

// Skeletons are dimension-matched and capped.
ok("skeleton rows", (ux.skeletonRows(3).match(/rp-skel-row/g) || []).length === 3);
ok("skeleton rows capped", (ux.skeletonRows(99).match(/rp-skel-row/g) || []).length === 12);
ok("skeleton tiles", (ux.skeletonTiles(4).match(/rp-sk-tile/g) || []).length === 4);

// Wiring pins.
const base = read("web/src/layouts/Base.astro");
ok("ux-motion css imported", base.includes('import "../styles/ux-motion.css"'));
ok("sheets initialised", base.includes("initSheets()"));
ok("zoom unlocked in Base", !base.includes("user-scalable=no") && !base.includes("maximum-scale"));
const offline = read("app/www/index.html");
ok("zoom unlocked offline page", !offline.includes("user-scalable") && !offline.includes("maximum-scale"));
const shell = read("web/src/scripts/app-shell.ts");
ok("gesture zoom not swallowed", !shell.includes("gesturestart"));
ok("pull-to-refresh wired", shell.includes("rp:pull-refresh") && shell.includes("touchstart"));
const live = read("web/src/scripts/live.ts");
ok("watchlist optimistic rollback", live.includes("watchlist write failed") && live.includes("optimistic("));
ok("alert optimistic row + rollback", live.includes("rp-pending") && live.includes('querySelector("#push-list .rp-pending")?.remove()'));
ok("alert delete optimistic rollback", live.includes("row.hidden = false"));
const notif = read("web/src/scripts/notifications.ts");
ok("prefs optimistic rollback", notif.includes("confirmedPrefs") && notif.includes("prefs = before"));
const css = read("web/src/styles/ux-motion.css");
ok("sheet only narrow screens", css.includes("@media(max-width:900px)") && css.includes(".rp-sheet"));
ok("sheet safe-area padding", css.includes("env(safe-area-inset-bottom)"));
ok("48px header dropdown fix", css.includes(".hd .dd-b{height:48px"));
ok("48px corner card fix", css.includes(".pwa .pw-x{width:48px"));
ok("reduced motion collapses springs", css.includes("prefers-reduced-motion:reduce") && css.includes("transition:none"));
const motion = read("web/src/scripts/ux-motion.ts");
ok("native haptics via registerPlugin", motion.includes('registerPlugin("Haptics")'));
ok("sheet drag pointer capture", motion.includes("setPointerCapture"));
const appPkg = JSON.parse(read("app/package.json"));
ok("shell ships haptics plugin", !!appPkg.dependencies["@capacitor/haptics"]);

console.log(`p3-ux-motion ${pass}/${pass + fail}`);
process.exit(fail ? 1 : 0);
