// Combined 148: resize-icons3d.mjs structural hardening. Poisoned dist
// shapes must FAIL cleanly (never a silent pass, never an uncaught stack,
// never a leftover .tmp in dist); the normal icon set resizes unchanged.
// sharp is stubbed: fixtures are JSON markers the stub reads as metadata.
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const script = process.env.RESIZE_SCRIPT ||
  fileURLToPath(new URL("../web/scripts/resize-icons3d.mjs", import.meta.url));
let pass = 0, fail = 0;
const ok = (name, cond, extra = "") => { if (cond) { pass++; } else { fail++; console.log("FAIL", name, extra); } };

const STUB = `
import fs from "node:fs";
import path from "node:path";
export default function sharp(src) {
  let data = null;
  // sharp({ create }) is the sprite canvas; a string is a fixture file.
  if (src && typeof src === "object") data = { format: "webp", width: src.create.width, height: src.create.height, pages: 1, canvas: true };
  else try { data = JSON.parse(fs.readFileSync(src, "utf8")); } catch {}
  const api = {
    async metadata() {
      if (!data || typeof data !== "object") throw new Error("Input file contains unsupported image format");
      return data;
    },
    resize(w, h, opts) { api._w = w; api._h = h; api._fit = opts?.fit; return api; },
    composite(list) { api._composite = list.map((c) => path.basename(c.input)); return api; },
    webp() { api._fmt = "webp"; return api; },
    png() { api._fmt = "png"; return api; },
    async toFile(tmp) {
      if (!data) throw new Error("Input file contains unsupported image format");
      if (data.failWrite) { fs.writeFileSync(tmp, "partial"); throw new Error("write failed"); }
      const out = data.badOutput
        ? { format: "webp", width: 512, height: 512, pages: 1 }
        : { format: api._fmt || data.format,
            // contain pads to the exact cell; inside keeps aspect.
            width: api._fit === "contain" ? api._w : Math.min(api._w || data.width, data.width),
            height: api._fit === "contain" ? api._h : Math.min(api._h || data.height, data.height),
            pages: 1, ...(api._composite ? { composite: api._composite } : {}) };
      fs.writeFileSync(tmp, JSON.stringify(out));
    },
  };
  return api;
}
`;

const marker = (over = {}) => JSON.stringify({ format: "webp", width: 1024, height: 1024, pages: 1, ...over });

function run(setup) {
  return new Promise((resolve) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "resize148-"));
    fs.copyFileSync(script, path.join(dir, "script.mjs"));
    const nm = path.join(dir, "node_modules/sharp");
    fs.mkdirSync(nm, { recursive: true });
    fs.writeFileSync(path.join(nm, "package.json"), JSON.stringify({ name: "sharp", type: "module", main: "index.mjs", exports: "./index.mjs" }));
    fs.writeFileSync(path.join(nm, "index.mjs"), STUB);
    const icons = path.join(dir, "dist/icons3d");
    const logo = path.join(dir, "dist/logo.png");
    const ctx = { dir, icons, logo };
    if (setup !== "missing-dir") {
      fs.mkdirSync(icons, { recursive: true });
      // Script also resizes dist/logo.png (1024 -> 512) fail-loud.
      fs.writeFileSync(logo, marker({ format: "png" }));
      if (typeof setup === "function") setup(ctx);
      else fs.writeFileSync(path.join(icons, "gold.webp"), marker());
    }
    const child = spawn("node", ["script.mjs"], { cwd: dir });
    let out = "";
    child.stdout.on("data", (x) => { out += x; });
    child.stderr.on("data", (x) => { out += x; });
    child.on("close", (status) => {
      const listing = fs.existsSync(icons) ? fs.readdirSync(icons).sort() : [];
      const read = (f) => { try { return fs.readFileSync(path.join(icons, f), "utf8"); } catch { return null; } };
      const result = { status, out, listing, read, isLink: (f) => { try { return fs.lstatSync(path.join(icons, f)).isSymbolicLink(); } catch { return false; } } };
      // Snapshot contents before cleanup for assertions.
      result.contents = Object.fromEntries(listing.map((f) => [f, read(f)]));
      try { result.logo = fs.readFileSync(logo, "utf8"); } catch { result.logo = null; }
      result.links = Object.fromEntries(listing.map((f) => [f, result.isLink(f)]));
      fs.rmSync(dir, { recursive: true, force: true });
      resolve(result);
    });
  });
}
const cleanFail = async (name, setup) => {
  const r = await run(setup);
  ok(name, r.status === 1 && /resize-icons3d/.test(r.out) && !/\n\s+at\s/.test(r.out) &&
    !r.listing.some((f) => f.includes(".tmp")),
    `status=${r.status} listing=${r.listing} out=${r.out.slice(0, 240)}`);
  return r;
};

{ const r = await run();
  const m = JSON.parse(r.contents["sprite.webp"] || "{}");
  ok("normal 1024 icon -> 1 sprite cell, individual deleted, no tmp",
    r.status === 0 && m.width === 128 && m.height === 128 && JSON.stringify(r.listing) === '["sprite.webp"]', r.out);
  const lg = JSON.parse(r.logo || "{}");
  ok("normal 1024 logo resized to 512 png", r.status === 0 && lg.format === "png" && lg.width === 512, r.out); }
{ const r = await run(({ icons }) => {
    fs.writeFileSync(path.join(icons, "silver.webp"), marker());
    fs.writeFileSync(path.join(icons, "gold.webp"), marker());
  });
  const m = JSON.parse(r.contents["sprite.webp"] || "{}");
  ok("sprite cells in sorted-slug order (icons.ts ICON3D_ORDER)",
    r.status === 0 && m.height === 256 && JSON.stringify(m.composite) === '["gold.webp","silver.webp"]' &&
    JSON.stringify(r.listing) === '["sprite.webp"]', r.out); }
{ const r = await run(({ icons }) => fs.writeFileSync(path.join(icons, "gold.webp"), marker({ width: 64, height: 64 })));
  const m = JSON.parse(r.contents["sprite.webp"] || "{}");
  ok("small icon padded to exact sprite cell", r.status === 0 && m.width === 128 && m.height === 128, r.out); }
{ const r = await run(({ icons }) => fs.writeFileSync(path.join(icons, "gold.webp"), marker({ width: 1024, height: 512 })));
  const m = JSON.parse(r.contents["sprite.webp"] || "{}");
  ok("non-square icon padded to exact sprite cell", r.status === 0 && m.width === 128 && m.height === 128, r.out); }
{ const r = await run(({ icons }) => {
    fs.writeFileSync(path.join(icons, "gold.webp"), marker());
    fs.writeFileSync(path.join(icons, ".gitkeep"), "");
  });
  ok(".gitkeep from public/ tolerated and removed",
    r.status === 0 && JSON.stringify(r.listing) === '["sprite.webp"]', r.out); }
await cleanFail("reserved sprite.webp source rejected (would delete its own output)", ({ icons }) => {
  fs.writeFileSync(path.join(icons, "gold.webp"), marker());
  fs.writeFileSync(path.join(icons, "sprite.webp"), marker());
});
await cleanFail("missing dist dir fails cleanly", "missing-dir");
await cleanFail("empty dist dir fails cleanly", () => {});
await cleanFail("symlink icon rejected", ({ dir, icons }) => {
  const outside = path.join(dir, "outside.webp");
  fs.writeFileSync(outside, marker());
  fs.symlinkSync(outside, path.join(icons, "gold.webp"));
});
await cleanFail("subdirectory named .webp rejected", ({ icons }) => fs.mkdirSync(path.join(icons, "gold.webp")));
await cleanFail("png content named .webp rejected", ({ icons }) =>
  fs.writeFileSync(path.join(icons, "gold.webp"), marker({ format: "png" })));
await cleanFail("animated webp rejected, not flattened", ({ icons }) =>
  fs.writeFileSync(path.join(icons, "gold.webp"), marker({ pages: 3 })));
await cleanFail("huge dimensions rejected before decode", ({ icons }) =>
  fs.writeFileSync(path.join(icons, "gold.webp"), marker({ width: 20000, height: 20000 })));
await cleanFail("oversize file rejected before decode", ({ icons }) =>
  fs.writeFileSync(path.join(icons, "gold.webp"), marker({ pad: "x".repeat(3 * 1024 * 1024) })));
await cleanFail("case-duplicate icons rejected", ({ icons }) => {
  fs.writeFileSync(path.join(icons, "gold.webp"), marker());
  fs.writeFileSync(path.join(icons, "Gold.webp"), marker());
});
await cleanFail("stray non-icon file in dist rejected", ({ icons }) => {
  fs.writeFileSync(path.join(icons, "gold.webp"), marker());
  fs.writeFileSync(path.join(icons, "notes.txt"), "stray");
});
await cleanFail("corrupt icon fails cleanly, no tmp", ({ icons }) =>
  fs.writeFileSync(path.join(icons, "gold.webp"), "not an image"));
await cleanFail("write failure cleans tmp", ({ icons }) =>
  fs.writeFileSync(path.join(icons, "gold.webp"), marker({ failWrite: true })));
{ const r = await cleanFail("bad resize output rejected, original intact", ({ icons }) =>
    fs.writeFileSync(path.join(icons, "gold.webp"), marker({ badOutput: true })));
  ok("original intact after bad output", (r.contents["gold.webp"] || "").includes("badOutput"), r.out); }
await cleanFail("missing logo.png fails cleanly", ({ logo, icons }) => {
  fs.writeFileSync(path.join(icons, "gold.webp"), marker());
  fs.rmSync(logo);
});
await cleanFail("zero dimensions fail cleanly", ({ icons }) =>
  fs.writeFileSync(path.join(icons, "gold.webp"), marker({ width: 0, height: 0 })));

console.log(`combined148 resize-icons hardening: ${pass}/${pass + fail}`);
process.exit(fail ? 1 : 0);
