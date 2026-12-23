import fs from "node:fs";
// RESIZE_PATH override lets the negative run point at the pre-fix file.
//
// 2026-12-23: dist/logo.png shipped 1024x1024 / 83,162 B live on both
// hosts while its only consumer is the Organization JSON-LD logo slot
// (header renders /logo.svg at 30px). The build-time resize pass must
// shrink it to <=512px in place (+0 dist files), fail loud on a
// missing/unreadable/non-png logo, and verify the tmp output before it
// replaces the original — same contract as the icons3d resize.
const path = process.env.RESIZE_PATH
  || new URL("./resize-icons3d.mjs", import.meta.url);
const src = fs.readFileSync(path, "utf8");
let fail = 0;
const ok = (c, m) => { if (!c) { console.error("FAIL", m); fail++; } };

ok(src.includes('path.resolve(process.cwd(), "dist/logo.png")'),
  "resize pass targets dist/logo.png");
const size = /const LOGO_SIZE = (\d+)/.exec(src);
ok(!!size && Number(size[1]) <= 512 && Number(size[1]) >= 112,
  "logo capped at <=512px (above search-engine logo minimums)");
ok(src.includes('logoMeta.format !== "png"'),
  "logo content must really be png");
ok(src.includes("fail(`cannot read ${DIST_LOGO}`)"),
  "missing logo.png fails the build, never ships silently");
ok(src.includes("await rename(logoTmp, DIST_LOGO)"),
  "verified tmp replaces logo.png under the same filename (+0 dist files)");
ok(src.includes("await rm(logoTmp, { force: true })"),
  "failed logo resize leaves no .tmp behind in dist");
// Contracts that must survive: icons still resize to 128px webp and a
// bad icon still fails the build.
ok(src.includes("const SIZE = 128"), "icons3d 128px cap intact");
ok(src.includes('meta.format !== "webp"'), "icons3d webp content check intact");
if (fail) process.exit(1);
console.log("logo-resize OK");
