// combined136: check-filecount must count every deployed path, fail
// cleanly (no stack) on a non-directory / unreadable dist, and stop
// symlink cycles without undercounting aliased directories.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "web", "scripts", "check-filecount.mjs");
let pass = 0, fail = 0;
const ok = (name, cond, extra = "") => { if (cond) { pass++; } else { fail++; console.log(`FAIL ${name} ${extra}`); } };
const run = (dist) => spawnSync(process.execPath, [script, dist], { encoding: "utf8", timeout: 30000 });
const mk = () => fs.mkdtempSync(path.join(os.tmpdir(), "fc136-"));

// 1. normal tree
{ const d = mk(); fs.writeFileSync(path.join(d, "a.html"), "x");
  fs.mkdirSync(path.join(d, "sub")); fs.writeFileSync(path.join(d, "sub", "b.html"), "x");
  fs.writeFileSync(path.join(d, "sub", "c.html"), "x");
  const r = run(d); ok("normal", r.status === 0 && /OK — 3 dist files/.test(r.stdout), r.stdout + r.stderr); }

// 2. aliased symlinked dirs: each alias is a deployed path
{ const d = mk(); fs.mkdirSync(path.join(d, "real"));
  fs.writeFileSync(path.join(d, "real", "a.html"), "x");
  fs.symlinkSync(path.join(d, "real"), path.join(d, "link1"));
  fs.symlinkSync(path.join(d, "real"), path.join(d, "link2"));
  const r = run(d); ok("alias-counted-each", r.status === 0 && /OK — 3 dist files/.test(r.stdout), r.stdout + r.stderr); }

// 3. symlink cycle terminates, file counted once
{ const d = mk(); fs.mkdirSync(path.join(d, "sub"));
  fs.writeFileSync(path.join(d, "a.html"), "x");
  fs.symlinkSync(d, path.join(d, "sub", "up"));
  const r = run(d); ok("cycle", r.status === 0 && /OK — 1 dist files/.test(r.stdout), r.stdout + r.stderr); }

// 4. dist is a file: clean FAIL, no stack trace
{ const d = mk(); const f = path.join(d, "file"); fs.writeFileSync(f, "x");
  const r = run(f); ok("not-a-dir", r.status === 1 && /check-filecount: FAIL/.test(r.stderr) && !/\n\s+at /.test(r.stderr), r.stdout + r.stderr); }

// 5. unreadable subdir: clean FAIL, no stack trace
{ const d = mk(); fs.writeFileSync(path.join(d, "a.html"), "x");
  const sub = path.join(d, "locked"); fs.mkdirSync(sub);
  fs.writeFileSync(path.join(sub, "b.html"), "x"); fs.chmodSync(sub, 0o000);
  const r = run(d); fs.chmodSync(sub, 0o755);
  // root ignores mode bits; the clean-FAIL path is proven by not-a-dir.
  if (process.getuid && process.getuid() === 0) ok("unreadable-root-skip", r.status === 0, r.stdout + r.stderr);
  else ok("unreadable", r.status === 1 && /check-filecount: FAIL/.test(r.stderr) && !/\n\s+at /.test(r.stderr), r.stdout + r.stderr); }

// 6. broken symlink still counted (wrangler sees the path)
{ const d = mk(); fs.writeFileSync(path.join(d, "a.html"), "x");
  fs.symlinkSync(path.join(d, "gone"), path.join(d, "broken"));
  const r = run(d); ok("broken-link", r.status === 0 && /OK — 2 dist files/.test(r.stdout), r.stdout + r.stderr); }

// 7. empty dist still fails
{ const d = mk(); const r = run(d);
  ok("empty", r.status === 1 && /empty/.test(r.stderr), r.stdout + r.stderr); }

// 8. deep nesting does not overflow
{ const d = mk(); let p = d;
  for (let i = 0; i < 600; i++) { p = path.join(p, "a"); fs.mkdirSync(p); }
  fs.writeFileSync(path.join(p, "deep.html"), "x");
  const r = run(d); ok("deep", r.status === 0 && /OK — 1 dist files/.test(r.stdout), r.stdout + r.stderr); }

console.log(`combined136-filecount: ${pass}/${pass + fail}`);
process.exit(fail ? 1 : 0);
