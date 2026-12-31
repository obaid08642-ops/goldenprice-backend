// Apex file-cap fix pins (2027-01-01): 20,053 > 20,000. Freed 103 files
// with zero page/SEO change: icons3d 56 files -> 1 sprite (55) and boot
// 49 files -> 1 all.json sliced by an edge function (48). See
// docs/ops/filecount-study-2027-01-01.md for the options study.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const here = path.dirname(fileURLToPath(import.meta.url));
const web = path.join(here, "..");
let fails = 0;
const check = (name, ok) => { console.log(`${ok ? "OK  " : "FAIL"} ${name}`); if (!ok) fails++; };
const icons = fs.readdirSync(path.join(web, "public/icons3d")).filter((f) => f.endsWith(".webp"));
check("55 icons3d sources", icons.length === 55);
const resize = fs.readFileSync(path.join(web, "scripts/resize-icons3d.mjs"), "utf8");
check("resize composites sprite and deletes individuals", resize.includes("sprite.webp") && resize.includes("composite") && resize.includes("await rm(path.join(DIST_ICONS, f))"));
const iconsTs = fs.readFileSync(path.join(web, "src/lib/icons.ts"), "utf8");
check("icons.ts renders sprite spans in sorted order", iconsTs.includes("ICON3D_ORDER") && iconsTs.includes('class="ic3d"'));
const css = fs.readFileSync(path.join(web, "src/styles/global.css"), "utf8");
check("css sprite size matches 55 cells", css.includes("background-size:100% 5500%") && css.includes("/icons3d/sprite.webp"));
const boot = fs.readFileSync(path.join(web, "src/pages/boot/[lang].json.ts"), "utf8");
check("boot emits only all.json", boot.includes('params: { lang: "all" }') && !boot.includes("LANG_CODES.map((lang) => ({ params"));
check("edge boot slicer exists", fs.existsSync(path.join(web, "functions/boot/[lang].json.js")));
const slicer = fs.readFileSync(path.join(web, "functions/boot/[lang].json.js"), "utf8");
check("slicer reads all.json and 404s unknown", slicer.includes("/boot/all.json") && slicer.includes("404"));
if (fails) process.exit(1);
console.log("filecount-edge: OK (103 files freed: 55 icons + 48 boot)");
