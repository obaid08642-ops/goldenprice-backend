// Visibility-surfaces guard (2026-12-26): runs the pure checks in
// visibility-surfaces.mjs against the built dist of either host —
// llms.txt (no staged-noindex ka country links, no foreign hosts),
// robots.txt (sitemap on its own host), manifest.webmanifest
// (same-host shortcuts, real Play package). Any problem fails the
// publish build via run-postbuild-guards.
// Usage (from web/): node scripts/check-visibility-surfaces.mjs [distDir]
// Host resolution mirrors astro.config.mjs: BUILD_SET decides, then an
// explicit production SITE, then the robots sitemap host. A
// non-production build (CI page-budget SITE=https://example.com) has no
// production surfaces to check and is skipped loudly, never silently.
import fs from "node:fs";
import path from "node:path";
import { checkLlms, checkRobots, checkManifest } from "./visibility-surfaces.mjs";

const DIST = process.argv[2] || "dist";
if (!fs.existsSync(DIST)) { console.log(`check-visibility-surfaces: no dist at ${DIST} — build first`); process.exit(1); }

const read = (name) => {
  const p = path.join(DIST, name);
  return fs.existsSync(p) ? fs.readFileSync(p, "utf8") : null;
};
const llms = read("llms.txt"), robots = read("robots.txt"), manifestRaw = read("manifest.webmanifest");

let host = process.env.BUILD_SET === "world" ? "world" : process.env.BUILD_SET === "main" ? "main" : "";
if (!host && process.env.SITE) {
  try {
    const h = new URL(process.env.SITE).hostname;
    if (h === "world.radarprice.org") host = "world";
    else if (h === "radarprice.org") host = "main";
  } catch { /* malformed SITE fails in astro.config before this runs */ }
}
if (!host && robots) {
  const m = robots.match(/^Sitemap:\s*https:\/\/(world\.)?radarprice\.org\//im);
  if (m) host = m[1] ? "world" : "main";
}
if (!host) {
  console.log("check-visibility-surfaces: non-production build (no BUILD_SET/production SITE/robots host) — skipped");
  process.exit(0);
}

const problems = [];
if (llms == null) problems.push("llms.txt missing from dist");
else problems.push(...checkLlms(llms, host).map((p) => `llms.txt: ${p}`));
if (robots == null) problems.push("robots.txt missing from dist");
else problems.push(...checkRobots(robots, host).map((p) => `robots.txt: ${p}`));
if (manifestRaw == null) problems.push("manifest.webmanifest missing from dist");
else {
  try { problems.push(...checkManifest(JSON.parse(manifestRaw)).map((p) => `manifest.webmanifest: ${p}`)); }
  catch (e) { problems.push(`manifest.webmanifest: invalid JSON (${e.message})`); }
}

if (problems.length) {
  console.error(`check-visibility-surfaces FAILED (${host} dist):`);
  for (const p of problems.slice(0, 40)) console.error(`  - ${p}`);
  process.exit(1);
}
console.log(`check-visibility-surfaces OK (${host} dist: llms.txt, robots.txt, manifest.webmanifest)`);
