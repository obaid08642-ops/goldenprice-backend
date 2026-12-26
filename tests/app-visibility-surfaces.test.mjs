import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { checkLlms, checkRobots, checkManifest } from "../web/scripts/visibility-surfaces.mjs";

test("llms: canonical cross-host + ka/ge + api/mcp pass; staged ka + foreign fail", () => {
  // Cross-host deep links are deliberate (canonical host per language,
  // llms.txt.ts 0655) and ka/ge is indexable — both linked live today.
  assert.deepEqual(checkLlms("- Gold: https://radarprice.org/en/us/gold/\n- GE: https://world.radarprice.org/ka/ge/gold/\n- MCP: https://api.radarprice.org/mcp", "main"), []);
  assert.deepEqual(checkLlms("- https://world.radarprice.org/ka/p/gold/\n- https://world.radarprice.org/ka/eg/cities/", "world"), []);
  assert.equal(checkLlms("- https://world.radarprice.org/ka/eg/gold/", "world").length, 1);
  assert.equal(checkLlms("- https://api.radarprice.org/other", "main").length, 1);
  assert.equal(checkLlms("- https://example.com/en/us/gold/", "main").length, 1);
});

test("robots: own-host https sitemap required", () => {
  assert.deepEqual(checkRobots("User-agent: *\nSitemap: https://radarprice.org/sitemap.xml", "main"), []);
  assert.equal(checkRobots("User-agent: *", "main").length, 1);
  assert.equal(checkRobots("Sitemap: https://world.radarprice.org/sitemap.xml", "main").length, 1);
});

test("manifest: same-host shortcuts + real Play package", () => {
  const ok = { scope: "/", start_url: "/", shortcuts: [{ url: "/en/us/gold/" }],
    related_applications: [{ platform: "play", id: "com.radarprice.app" }] };
  assert.deepEqual(checkManifest(ok), []);
  assert.equal(checkManifest({ ...ok, shortcuts: [{ url: "https://world.radarprice.org/ka/ge/" }] }).length, 1);
  assert.equal(checkManifest({ ...ok, related_applications: [{ platform: "play", id: "com.other.app" }] }).length, 1);
});

test("offline page: no-JS retry anchor kept, auto-reconnect wired, no stale prices", () => {
  const html = readFileSync(new URL("../app/www/index.html", import.meta.url), "utf8");
  assert.match(html, /<a class="retry" href="https:\/\/radarprice\.org\/">/);
  assert.match(html, /addEventListener\("online", go\)/);
  assert.match(html, /navigator\.onLine/);
  assert.doesNotMatch(html, /\d+\s*(USD|EGP|SAR|\$)/); // never a bundled price
});
