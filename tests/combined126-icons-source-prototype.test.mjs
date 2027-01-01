// combined126 — asset icons + source-db name prototype hardening.
// VEC_BY_SLUG/VEC_BY_KIND/ICON_SPRITE/SOURCE_DB are plain objects, so a
// prototype key ("constructor"/"toString"/"__proto__") read as an
// inherited Object.prototype member: iconFor built a URL out of the
// Object constructor function, iconTag threw TypeError destructuring
// that function as a sprite cell (one bad asset record fails the whole
// static build / page render), and sourceDbName returned a function as
// the displayed source name. px was interpolated raw into width/height
// and inline style (NaN/Infinity/negative, or a string breaking out of
// the attribute), and iconHtml interpolated kind raw into data-k.
// icons.ts uses Astro's import.meta.glob and paths-core imports the
// country table, so the harness stubs those two imports; every other
// byte is the shipped module.
// Run: node tests/combined126-icons-source-prototype.test.mjs
import { readFileSync, writeFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const dir = mkdtempSync(join(tmpdir(), "icons126-"));
const loadIcons = async (name, found) => {
  const src = readFileSync(new URL("../web/src/lib/icons.ts", import.meta.url), "utf8")
    .replace(/^import .*$/m, 'const ICON_SPRITE = { gold: ["precious", 1, 4], silver: ["precious", 0, 4] };')
    .replace(/const found = .*$/m, `const found = ${JSON.stringify(found)};`);
  writeFileSync(join(dir, name), src);
  return import(join(dir, name));
};
const { iconFor, iconTag, iconHtml } = await loadIcons("icons.mts", ["gold.webp"]);

const pathsSrc = readFileSync(new URL("../web/src/lib/paths-core.ts", import.meta.url), "utf8")
  .replace(/^import .*$/gm, "")
  .replace(/^/, 'type Lang = string; type Country = { code: string; lite?: boolean };\nconst langsFor = (c: any) => c.langs ?? [];\n');
writeFileSync(join(dir, "paths-core.mts"), pathsSrc);
const { sourceDbName } = await import(join(dir, "paths-core.mts"));

let pass = 0, fail = 0;
const is = (name, got, want) => {
  if (Object.is(got, want)) pass++;
  else { fail++; console.log(`FAIL ${name}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`); }
};
const safe = (f) => { try { return f(); } catch (e) { return `THROW:${e.constructor.name}`; } };

// normal paths unchanged
is("iconFor 3d own (sprite sheet)", iconFor({ slug: "gold", kind: "precious" }), "/icons3d/sprite.webp");
is("iconFor vec slug", iconFor({ slug: "silver", kind: "precious" }), "/icons-vec/silver.svg");
is("iconFor vec kind", iconFor({ slug: "copper", kind: "industrial" }), "/icons-vec/industrial.svg");
is("iconFor unknown kind fallback", iconFor({ slug: "x", kind: "nope" }), "/icons-vec/industrial.svg");
is("iconTag 3d px", iconTag({ slug: "gold", kind: "precious" }, 22),
  '<span class="ic3d" aria-hidden="true" style="width:22px;height:22px;--bp:0.00%"></span>');
is("iconTag 3d no px (CSS sizes)", iconTag({ slug: "gold", kind: "precious" }),
  '<span class="ic3d" aria-hidden="true" style="--bp:0.00%"></span>');
is("iconTag sprite", iconTag({ slug: "silver", kind: "precious" }),
  '<span class="ics k-precious" aria-hidden="true" style="--bp:0.00%"></span>');
is("iconHtml normal", iconHtml({ slug: "gold", kind: "precious" }).startsWith('<i class="ic3" data-k="precious">'), true);
is("source ar", sourceDbName("ar"), "قاعدة بيانات رادار الأسعار");
is("source AR upper", sourceDbName("AR"), "قاعدة بيانات رادار الأسعار");
is("source unknown lang", sourceDbName("xx"), "Radar Price database");

// prototype keys read as unknown, never inherited members, never throw
for (const k of ["constructor", "toString", "__proto__", "valueOf", "hasOwnProperty"]) {
  is(`iconFor slug ${k}`, safe(() => iconFor({ slug: k, kind: "precious" })), "/icons-vec/precious.svg");
  is(`iconFor kind ${k}`, safe(() => iconFor({ slug: "x", kind: k })), "/icons-vec/industrial.svg");
  is(`iconTag slug ${k}`, safe(() => iconTag({ slug: k, kind: "precious" })),
    '<img src="/icons-vec/precious.svg" alt="" width="42" height="42" loading="lazy" decoding="async">');
  is(`source ${k}`, safe(() => sourceDbName(k)), "Radar Price database");
}

// malformed asset / px / kind never break markup or throw
is("iconFor null asset", safe(() => iconFor(null)), "/icons-vec/industrial.svg");
is("iconTag null asset", safe(() => iconTag(null)),
  '<img src="/icons-vec/industrial.svg" alt="" width="42" height="42" loading="lazy" decoding="async">');
for (const px of [NaN, Infinity, -5, 0, '42" onerror="x', null]) {
  is(`iconTag px ${String(px)}`, safe(() => iconTag({ slug: "gold", kind: "precious" }, px)),
    '<span class="ic3d" aria-hidden="true" style="width:42px;height:42px;--bp:0.00%"></span>');
}
is("iconHtml kind injection", safe(() => iconHtml({ slug: "gold", kind: 'x"><img src=x onerror=y' })).includes("onerror"), false);
is("source non-string", safe(() => sourceDbName(123)), "Radar Price database");
is("source null", safe(() => sourceDbName(null)), "Radar Price database");

// Sprite priority (2027-01-01 regression): with per-kind 3D icons
// present (every kind has one in the real set), an asset's OWN vector
// sprite cell must still win over the generic kind artwork — checking
// kind first shadowed all 124 sprite-cell assets. Sorted order here:
// gold(0) industrial(1) precious(2) -> positions 0/50/100%.
{
  const k = await loadIcons("icons-kind.mts", ["precious.webp", "gold.webp", "industrial.webp"]);
  is("own cell beats kind 3d", k.iconTag({ slug: "silver", kind: "precious" }),
    '<span class="ics k-precious" aria-hidden="true" style="--bp:0.00%"></span>');
  is("own 3d beats own cell", k.iconTag({ slug: "gold", kind: "precious" }),
    '<span class="ic3d" aria-hidden="true" style="--bp:0.00%"></span>');
  is("kind 3d span when no own icon/cell", k.iconTag({ slug: "copper", kind: "industrial" }, 22),
    '<span class="ic3d" aria-hidden="true" style="width:22px;height:22px;--bp:50.00%"></span>');
  is("kind 3d never an img of the sheet", k.iconTag({ slug: "copper", kind: "industrial" }).includes("<img"), false);
  is("iconFor kind fallback is the sheet", k.iconFor({ slug: "copper", kind: "industrial" }), "/icons3d/sprite.webp");
}

console.log(`${pass}/${pass + fail} pass`);
process.exit(fail ? 1 : 0);
