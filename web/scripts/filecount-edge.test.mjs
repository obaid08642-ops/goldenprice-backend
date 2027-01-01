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
check("no source icon uses the reserved sprite output name", !icons.includes("sprite.webp"));
const resize = fs.readFileSync(path.join(web, "scripts/resize-icons3d.mjs"), "utf8");
check("resize composites sprite and deletes individuals", resize.includes("sprite.webp") && resize.includes("composite") && resize.includes("await rm(path.join(DIST_ICONS, f))"));
const iconsTs = fs.readFileSync(path.join(web, "src/lib/icons.ts"), "utf8");
check("icons.ts renders sprite spans in sorted order", iconsTs.includes("ICON3D_ORDER = [...have.keys()].sort()") && iconsTs.includes('class="ic3d"'));
check("resize composites in the same sorted order", resize.includes("files.sort()"));
check("own sprite cell outranks kind 3d (124-asset shadowing regression)",
  iconsTs.indexOf("ownOf(ICON_SPRITE") > -1 &&
  iconsTs.indexOf("ownOf(ICON_SPRITE") < iconsTs.indexOf("have.get(kindOf(a))) return icon3dSpan"));
const css = fs.readFileSync(path.join(web, "src/styles/global.css"), "utf8");
check(`css sprite size matches ${icons.length} cells`,
  css.includes(`background-size:100% ${icons.length * 100}%`) && css.includes("/icons3d/sprite.webp"));
const boot = fs.readFileSync(path.join(web, "src/pages/boot/[lang].json.ts"), "utf8");
check("boot emits only all.json", boot.includes('params: { lang: "all" }') && !boot.includes("LANG_CODES.map((lang) => ({ params"));
check("edge boot slicer exists", fs.existsSync(path.join(web, "functions/boot/[lang].json.js")));
const slicer = fs.readFileSync(path.join(web, "functions/boot/[lang].json.js"), "utf8");
check("slicer reads all.json and 404s unknown", slicer.includes("/boot/all.json") && slicer.includes("404"));

// Behavioural slicer checks (string pins cannot catch a prototype-key
// 200 or a broken payload slice): mock the ASSETS binding.
{
  const { onRequest } = await import(path.join(web, "functions/boot/[lang].json.js"));
  const all = { en: { dict: { ui: { a: 1 } } }, ar: { dict: { ui: {} } } };
  const env = { ASSETS: { fetch: async () => new Response(JSON.stringify(all), { status: 200 }) } };
  const call = (lang, method = "GET", e = env) =>
    onRequest({ request: new Request(`https://radarprice.org/boot/${lang}.json`, { method }), env: e, params: { lang } });
  const en = await call("en");
  check("slicer serves en payload", en.status === 200 && (await en.json())?.dict?.ui?.a === 1);
  check("slicer 404s unknown lang", (await call("xx")).status === 404);
  check("slicer 404s prototype lang constructor", (await call("constructor")).status === 404);
  check("slicer 404s all (the map itself is not a lang payload)", (await call("all")).status === 404);
  check("slicer 405s POST", (await call("en", "POST")).status === 405);
  const head = await call("en", "HEAD");
  check("slicer HEAD is empty 200", head.status === 200 && (await head.text()) === "");
  const down = { ASSETS: { fetch: async () => new Response("no", { status: 500 }) } };
  check("slicer 502s when all.json asset fails", (await call("en", "GET", down)).status === 502);
}
if (fails) process.exit(1);
console.log("filecount-edge: OK (103 files freed: 55 icons + 48 boot)");
