// Combined 150: gen-icons.mjs structural hardening. The generator writes
// sprite SVGs + icon-map.ts from catalog.js and icons3d artwork; a malformed
// catalog, traversal kind, fake artwork (directory/symlink/foreign file),
// stale sprite or symlinked output must FAIL cleanly with nothing written
// outside its two output locations; the normal output is unchanged.
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const script = process.env.GENICONS_SCRIPT ||
  fileURLToPath(new URL("../web/scripts/gen-icons.mjs", import.meta.url));
const src = fs.readFileSync(script, "utf8");
const SPEC_SLUGS = [...src.matchAll(/^ {2}"([a-z0-9-]+)": \[/gm)].map((m) => m[1]);
let pass = 0, fail = 0;
const ok = (name, cond, extra = "") => { if (cond) { pass++; } else { fail++; console.log("FAIL", name, extra); } };

const catalog = (entries) =>
  `export const CATALOG = ${JSON.stringify(entries)};\n`;
const fullCatalog = (over = {}) => SPEC_SLUGS.map((slug) => ({
  slug, kind: over.kindOf?.[slug] ?? "crypto",
})).concat(over.extra ?? []).filter((a) => a.slug !== over.drop);

function run({ cat = catalog(fullCatalog()), mutate, icons3d = {}, vec = {}, mapSymlink = false, missingIcons3d = false, missingVec = false } = {}) {
  return new Promise((resolve) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "genicons150-"));
    const web = path.join(dir, "web");
    fs.mkdirSync(path.join(web, "scripts"), { recursive: true });
    fs.mkdirSync(path.join(web, "src/lib"), { recursive: true });
    if (!missingVec) fs.mkdirSync(path.join(web, "public/icons-vec"), { recursive: true });
    else fs.mkdirSync(path.join(web, "public"), { recursive: true });
    if (!missingIcons3d) {
      fs.mkdirSync(path.join(web, "public/icons3d"), { recursive: true });
      for (const [name, kind] of Object.entries(icons3d)) {
        const p = path.join(web, "public/icons3d", name);
        if (kind === "dir") fs.mkdirSync(p);
        else if (kind === "symlink") fs.symlinkSync(path.join(dir, "outside.webp"), p);
        else fs.writeFileSync(p, "x");
      }
    }
    for (const name of Object.keys(vec)) fs.writeFileSync(path.join(web, "public/icons-vec", name), "stale");
    const outside = path.join(dir, "outside-target.ts");
    fs.writeFileSync(outside, "untouched");
    if (mapSymlink) fs.symlinkSync(outside, path.join(web, "src/lib/icon-map.ts"));
    fs.writeFileSync(path.join(dir, "catalog.js"), cat);
    fs.writeFileSync(path.join(web, "scripts/gen-icons.mjs"), mutate ? mutate(src) : src);
    const child = spawn("node", ["web/scripts/gen-icons.mjs"], { cwd: dir });
    let out = "";
    child.stdout.on("data", (x) => { out += x; });
    child.stderr.on("data", (x) => { out += x; });
    child.on("close", (code) => {
      const vecDir = path.join(web, "public/icons-vec");
      resolve({
        code, out, dir,
        vecFiles: fs.existsSync(vecDir) ? fs.readdirSync(vecDir).sort() : [],
        sprite: fs.existsSync(path.join(vecDir, "sprite-crypto.svg"))
          ? fs.readFileSync(path.join(vecDir, "sprite-crypto.svg"), "utf8") : null,
        map: fs.existsSync(path.join(web, "src/lib/icon-map.ts")) && !mapSymlink
          ? fs.readFileSync(path.join(web, "src/lib/icon-map.ts"), "utf8") : null,
        outside: fs.readFileSync(outside, "utf8"),
        evil: fs.existsSync(path.join(web, "public/evil.svg")) || fs.existsSync(path.join(dir, "evil.svg")),
      });
    });
  });
}
const cleanFail = (r) => r.code !== 0 && /gen-icons: FAIL/.test(r.out) && !/^\s+at /m.test(r.out);

let r = await run();
ok("normal run ok", r.code === 0 && r.sprite && r.map, r.out);
ok("map covers every SPEC slug", r.map && SPEC_SLUGS.every((s) => r.map.includes(`"${s}"`)));
ok("no tmp left", !r.vecFiles.some((f) => f.includes(".tmp")));

r = await run({ cat: catalog(fullCatalog({ drop: "bnb" })) });
ok("SPEC slug missing from catalog fails clean, nothing written",
  cleanFail(r) && r.vecFiles.length === 0 && !r.map, r.out);

r = await run({ cat: catalog(fullCatalog({ extra: [{ slug: "bnb", kind: "crypto" }] })) });
ok("duplicate catalog slug fails clean", cleanFail(r) && r.vecFiles.length === 0, r.out);

r = await run({ cat: catalog(fullCatalog({ kindOf: { bnb: "../evil" } })) });
ok("traversal kind fails clean, no file outside icons-vec", cleanFail(r) && !r.evil, r.out);

r = await run({ cat: catalog(fullCatalog({ kindOf: { bnb: "Crypto" } })) });
ok("uppercase kind (case-collision sprite) fails clean", cleanFail(r), r.out);

r = await run({ cat: "export const CATALOG = { nope: true };\n" });
ok("non-array CATALOG fails clean", cleanFail(r) && r.vecFiles.length === 0, r.out);

r = await run({ missingIcons3d: true });
ok("missing icons3d fails clean, no stack", cleanFail(r), r.out);

r = await run({
  cat: catalog(fullCatalog({ extra: [{ slug: "gold", kind: "precious" }] })),
  icons3d: { "gold.webp": "dir" },
});
ok("directory named gold.webp is not artwork", cleanFail(r) && r.vecFiles.length === 0, r.out);

r = await run({
  cat: catalog(fullCatalog({ extra: [{ slug: "gold", kind: "precious" }] })),
  icons3d: { "gold.webp": "symlink" },
});
ok("symlink gold.webp is not artwork", cleanFail(r) && r.vecFiles.length === 0, r.out);

r = await run({ icons3d: { "readme.txt": "file" } });
ok("foreign file in icons3d fails clean", cleanFail(r) && r.vecFiles.length === 0, r.out);

r = await run({
  cat: catalog(fullCatalog({ extra: [{ slug: "gold", kind: "precious" }] })),
  icons3d: { "gold.webp": "file", "gold.png": "file" },
});
ok("duplicate artwork slug across extensions fails clean", cleanFail(r), r.out);

r = await run({ vec: { "sprite-oldkind.svg": 1, "agri.svg": 1 } });
ok("stale sprite removed, non-sprite kept",
  r.code === 0 && !r.vecFiles.includes("sprite-oldkind.svg") && r.vecFiles.includes("agri.svg"), r.out);

r = await run({ missingVec: true });
ok("missing icons-vec is created", r.code === 0 && !!r.sprite, r.out);

r = await run({ mapSymlink: true });
ok("symlinked icon-map.ts refused, target untouched",
  cleanFail(r) && r.outside === "untouched" && r.vecFiles.length === 0, r.out);

r = await run({ mutate: (s) => s.replace('"#f8d365"', '"red\\"/><script>alert(1)</script>"') });
ok("injected SPEC colour fails clean, nothing written",
  cleanFail(r) && r.vecFiles.length === 0, r.out);

r = await run({ mutate: (s) => s.replace('bars("S&P 500")', 'bars("A>B & \\"C\\"")') });
ok("text is fully XML-escaped", r.code === 0 && r.sprite?.includes("A&gt;B &amp; &quot;C&quot;"), r.out);

console.log(`combined150 gen-icons-hardening: ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
