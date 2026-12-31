// Regression: AdSlot.astro recursed via <AdSlot>, which is not a binding
// inside its own file — Astro compiles it, then the build throws
// "AdSlot is not defined" at render (2026-12-31 Pages build, first
// route /en/eg/rates/). Recursion must use <Astro.self>. This audit
// covers every .astro file: any Capitalized template tag must be
// imported (Fragment/Astro.self excepted), so no component can ship
// an undefined or self-by-filename reference again.
import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const SRC = new URL("../web/src/", import.meta.url).pathname;
function astroFiles(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? astroFiles(join(dir, e.name))
    : e.name.endsWith(".astro") ? [join(dir, e.name)] : []);
}

test("every Capitalized .astro tag is imported; recursion via Astro.self", () => {
  const files = astroFiles(SRC);
  assert.ok(files.length >= 25, `expected >=25 astro files, got ${files.length}`);
  for (const file of files) {
    const src = readFileSync(file, "utf8");
    const fm = src.startsWith("---") ? src.split("---")[1] : "";
    const imported = new Set();
    for (const m of fm.matchAll(/import\s+([A-Z]\w*)\s+from/g)) imported.add(m[1]);
    for (const m of fm.matchAll(/import\s*\{([^}]+)\}/g))
      for (const part of m[1].split(","))
        imported.add(part.trim().replace(/^type\s+/, "").split(/\s+as\s+/).pop());
    // Template only: drop frontmatter and <script> bodies (TS casts
    // like <HTMLElement> in client scripts are not component tags).
    let body = src.startsWith("---") ? src.split("---").slice(2).join("---") : src;
    body = body.replace(/<script[\s\S]*?<\/script>/g, "");
    for (const m of body.matchAll(/<([A-Z]\w*)[\s/>]/g)) {
      assert.ok(m[1] === "Fragment" || imported.has(m[1]),
        `${file}: <${m[1]}> is not imported (self-reference must use Astro.self)`);
    }
  }
  const adslot = readFileSync(join(SRC, "components/AdSlot.astro"), "utf8");
  assert.match(adslot, /<Astro\.self name="pair2"/);
  assert.match(adslot, /<Astro\.self name="footWide"/);
  assert.doesNotMatch(adslot, /<AdSlot[\s/>]/);
});
