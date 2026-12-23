import fs from "node:fs";
// MANIFEST_PATH override lets the negative run point at the pre-fix file.
const path = process.env.MANIFEST_PATH
  || new URL("../src/pages/manifest.webmanifest.ts", import.meta.url);
const man = fs.readFileSync(path, "utf8");
let fail = 0;
const ok = (c, m) => { if (!c) { console.error("FAIL", m); fail++; } };
ok(man.includes('platform: "play"'), "related Play app declared");
ok(man.includes('id: "com.radarprice.app"'), "Play package id matches _redirects app link");
ok(man.includes("prefer_related_applications: false"), "PWA install prompt not suppressed");
ok(man.includes('src: "/og.png"') && man.includes('sizes: "1200x630"')
  && man.includes('form_factor: "wide"'), "wide install screenshot from existing og card");
ok(man.includes('display_override: ["standalone", "minimal-ui"]'), "display fallback chain");
ok(man.includes('dir: "ltr"'), "explicit text direction");
// Per-host shortcut contract from #762 must survive untouched.
ok(man.includes('CURRENT_HOST === "world" ? "/ka/ge" : "/en/us"'), "per-host shortcuts intact");
if (fail) process.exit(1);
console.log("manifest-pwa OK");
