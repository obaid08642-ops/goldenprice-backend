// 0166: app prep script must not wipe the bundled offline fallback.
// Architecture (capacitor.config.ts): native shell loads the live site,
// app/www holds ONLY the offline fallback page. The old prep script ran
// `rm -rf ../app/www && cp -r dist ../app/www`, destroying the fallback
// and copying the full ~1.3GB dist into the app bundle.
import assert from "node:assert";
import { readFileSync, existsSync } from "node:fs";

const pkg = JSON.parse(readFileSync(new URL("../app/package.json", import.meta.url), "utf8"));
const scripts = Object.entries(pkg.scripts ?? {});
let n = 0;
for (const [name, cmd] of scripts) {
  assert.ok(!/rm\s+-rf[^\n]*www/.test(cmd), `${name} must not delete www: ${cmd}`); n++;
  assert.ok(!/cp\s+-r[^\n]*dist/.test(cmd), `${name} must not copy dist into the app: ${cmd}`); n++;
}
assert.ok(pkg.scripts.prep.includes("www/index.html"), "prep verifies the fallback exists"); n++;
assert.ok(pkg.scripts.prep.includes("cap sync"), "prep still syncs Capacitor"); n++;
assert.ok(existsSync(new URL("../app/www/index.html", import.meta.url)), "offline fallback present"); n++;
console.log(`combined166 app-prep: ${n}/${n} OK`);
