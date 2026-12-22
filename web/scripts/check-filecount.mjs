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

// 136: fail closed with a clean message, never a stack — a dist that is a
// file or an unreadable subtree previously threw uncaught out of readdir.
const fail = (msg) => { console.error(`check-filecount: FAIL — ${msg}`); process.exit(1); };
let distStat; try { distStat = fs.statSync(DIST); } catch { fail(`cannot stat dist at ${DIST}`); }
if (!distStat.isDirectory()) fail(`dist at ${DIST} is not a directory; the gate was not exercised`);

let count = 0;
// Follow symlinked directories: Dirent.isDirectory() is false for a link,
// so a symlinked subtree previously counted as ONE file and a cap breach
// behind it passed. 136: cycle protection is per-ancestor, not global —
// two aliases of one subtree are two deployed paths and must both count
// (the global seen-set counted them once, undercounting a cap breach
// behind aliased links); only a link back to an ancestor is a cycle.
// Iterative stack: deep nesting cannot overflow the call stack.
const stack = [{ dir: DIST, ancestors: new Set() }];
while (stack.length) {
  const { dir, ancestors } = stack.pop();
  let real; try { real = fs.realpathSync(dir); } catch { fail(`cannot resolve ${dir}`); }
  if (ancestors.has(real)) continue;
  const next = new Set(ancestors); next.add(real);
  let entries; try { entries = fs.readdirSync(dir, { withFileTypes: true }); }
  catch { fail(`cannot read directory ${dir}; the count would be incomplete`); }
  for (const e of entries) {
    const p = path.join(dir, e.name);
    let isDir = e.isDirectory();
    if (e.isSymbolicLink()) { try { isDir = fs.statSync(p).isDirectory(); } catch { count++; continue; } }
    if (isDir) stack.push({ dir: p, ancestors: next });
    else count++;
  }
}

if (count === 0) { console.error(`check-filecount: FAIL — dist at ${DIST} is empty; the gate was not exercised`); process.exit(1); }
if (count > CAP) {
  console.error(`check-filecount: FAIL — dist has ${count} files, ${count - CAP} over the ${CAP}-file Cloudflare Pages cap; wrangler would reject this deployment. Free headroom (chunk/merge per-language files, move a tail language to the world set, or raise the plan limit) before merging.`);
  process.exit(1);
}
if (count > WARN) console.warn(`check-filecount: WARNING — dist has ${count} files, only ${CAP - count} under the ${CAP}-file cap; the next page-adding merge may freeze publishing.`);
console.log(`check-filecount: OK — ${count} dist files, ${CAP - count} under the ${CAP}-file cap`);
