// App offline fallback wiring guard (audit 2026-12-24).
// The Capacitor shell loads the live site via server.url and bundles
// app/www/index.html as its offline page, but Capacitor only displays a
// local page on load errors when server.errorPath names it. Without
// errorPath the bundled page was unreachable and an offline launch
// showed the WebView's own network error.
// Run: node tests/app-offline-errorpath.test.mjs [repo-root]
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = process.argv[2] || join(here, "..");
const read = (p) => readFileSync(join(root, p), "utf8");

let fails = 0;
const check = (name, ok) => {
  console.log(`${ok ? "OK  " : "FAIL"} ${name}`);
  if (!ok) fails++;
};

const config = existsSync(join(root, "app/capacitor.config.ts"))
  ? read("app/capacitor.config.ts") : "";
check("shell still loads the live site", config.includes('url: "https://radarprice.org"'));
check("webDir remains the bundled www folder", config.includes('webDir: "www"'));
check("server.errorPath names the bundled offline page",
  /errorPath:\s*"index\.html"/.test(config));
check("bundled offline page exists at the errorPath target",
  existsSync(join(root, "app/www/index.html")));
const offline = existsSync(join(root, "app/www/index.html")) ? read("app/www/index.html") : "";
// 2026-12-26: the page gained an auto-reconnect script (online event +
// bounded poll) on top of the no-JS retry anchor. The pins below keep
// all three properties: anchor works without JS, JS brings the user
// back when the network returns, and no stale price is ever bundled.
// The zoom-unlocked viewport is pinned too (Phase 3 accessibility):
// pinch zoom must work on the offline page as everywhere else.
check("offline page retries the live site without script",
  offline.includes('href="https://radarprice.org/"'));
check("offline page auto-reconnects when the network returns",
  offline.includes('addEventListener("online", go)') && offline.includes("navigator.onLine"));
check("offline page bundles no stale prices",
  !/\d+\s*(USD|EGP|SAR|\$)/.test(offline));
check("offline page viewport allows zoom",
  !offline.includes("maximum-scale") && !offline.includes("user-scalable"));

if (fails) {
  console.error(`app-offline-errorpath: ${fails} FAIL`);
  process.exit(1);
}
console.log("app-offline-errorpath OK");
