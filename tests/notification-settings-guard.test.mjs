// Wiring guard: the settings screen, the sending gates and the app-feel
// layer must stay connected. A screen that saves prefs nobody honors —
// or a sender that ignores them — is the exact failure this prevents.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => readFileSync(join(root, p), "utf8");
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log(`FAIL ${name}`); } };

const page = read("web/src/pages/[lang]/my-gold.astro");
for (const id of ["notifications", "nt-master", "nt-alerts", "nt-daily", "nt-news", "nt-quiet-on", "nt-quiet-start", "nt-quiet-end", "nt-favs", "nt-status"])
  ok(`settings screen has #${id}`, page.includes(`id="${id}"`));
for (const key of ["alerts_title", "push_btn", "push_digest", "nw_title", "wl_title", "push_denied"])
  ok(`settings label uses dictionary ${key}`, page.includes(`t(lang, "${key}")`));
ok("settings script imported", page.includes('import "../../scripts/notifications.ts"'));

const push = read("web/src/scripts/push.ts");
const initBody = push.slice(push.indexOf("export function initPush"), push.indexOf("export async function enablePush"));
ok("init never prompts (only enablePush requests)", !initBody.includes("requestPermissions") && push.slice(push.indexOf("export async function enablePush")).includes("requestPermissions"));
ok("register payload carries prefs", push.includes("prefs: ctx.prefs"));
ok("master off unregisters", push.includes("PushNotifications.unregister"));

const server = read("server.js");
ok("preferences endpoint exists", server.includes('app.post("/api/push/preferences"'));
ok("admin broadcast gated by prefs", server.includes("canSend(r.prefs, type)"));
ok("price alerts gated by prefs", server.includes('canSend(a.prefs, "alerts"'));
ok("digest gated by prefs", server.includes('canSend(s.prefs, "daily")'));
ok("digest favorites first", server.includes("prefsOf(s.prefs, true).favorites"));

const base = read("web/src/layouts/Base.astro");
ok("web viewport stays accessible", base.includes('content="width=device-width,initial-scale=1,viewport-fit=cover"'));
ok("zoom unlocked everywhere (Phase 3 a11y)", !base.includes("user-scalable=no") && !base.includes("maximum-scale"));
ok("boot skeleton markup", base.includes('id="rp-skel-boot"'));
ok("navigation skeleton markup", base.includes('id="rp-skel-nav"'));

const shell = read("web/src/scripts/app-shell.ts");
ok("gesture zoom not swallowed in app", !shell.includes("gesturestart"));
ok("navigation skeleton shown on tap", shell.includes('getElementById("rp-skel-nav")'));

const css = read("web/src/styles/global.css");
ok("app-feel CSS is rp-app only", css.includes("html.rp-app{-webkit-text-size-adjust:100%"));
ok("skeleton shimmer defined", css.includes("@keyframes rp-shimmer"));

console.log(`notification-settings-guard ${pass}/${pass + fail}`);
process.exit(fail ? 1 : 0);
