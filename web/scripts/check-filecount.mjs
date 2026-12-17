// Dist file-count guard (2026-12-10). Cloudflare Pages rejects a deployment
// whose asset output exceeds 20,000 files (Free plan) — at wrangler's asset
// validation, AFTER the whole build chain has run (and after IndexNow has
// already pinged the undeployable sitemap). The apex build sat at exactly
// 20,000 files, so four new costs pages silently froze apex publishing.
// This gate counts dist files inside the chain, prints the headroom on
// every build, warns as the cap approaches, and fails with the exact
// count before IndexNow runs. Usage (from web/): node scripts/check-filecount.mjs [distDir]
import fs from "node:fs";
import path from "node:path";

const DIST = process.argv[2] || "dist";
const CAP = 20000; // Cloudflare Pages Free-plan asset file limit
const WARN = 19500;

if (!fs.existsSync(DIST)) { console.log(`check-filecount: no dist at ${DIST} — build first`); process.exit(1); }

let count = 0;
const seenDirs = new Set();
const walk = (dir) => {
  // Follow symlinked directories: Dirent.isDirectory() is false for a link,
  // so a symlinked subtree previously counted as ONE file and a cap breach
  // behind it passed. Realpath set keeps link cycles from recursing forever.
  let real; try { real = fs.realpathSync(dir); } catch { return; }
  if (seenDirs.has(real)) return;
  seenDirs.add(real);
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    let isDir = e.isDirectory();
    if (e.isSymbolicLink()) { try { isDir = fs.statSync(p).isDirectory(); } catch { count++; continue; } }
    if (isDir) walk(p);
    else count++;
  }
};
walk(DIST);

if (count === 0) { console.error(`check-filecount: FAIL — dist at ${DIST} is empty; the gate was not exercised`); process.exit(1); }
if (count > CAP) {
  console.error(`check-filecount: FAIL — dist has ${count} files, ${count - CAP} over the ${CAP}-file Cloudflare Pages cap; wrangler would reject this deployment. Free headroom (chunk/merge per-language files, move a tail language to the world set, or raise the plan limit) before merging.`);
  process.exit(1);
}
if (count > WARN) console.warn(`check-filecount: WARNING — dist has ${count} files, only ${CAP - count} under the ${CAP}-file cap; the next page-adding merge may freeze publishing.`);
console.log(`check-filecount: OK — ${count} dist files, ${CAP - count} under the ${CAP}-file cap`);
