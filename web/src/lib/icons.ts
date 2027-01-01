// Icon resolution: a custom 3D illustration in /public/icons3d/<slug>.(webp|png)
// wins; otherwise the asset's own cell in its kind sprite
// (/public/icons-vec/sprite-<kind>.svg, see scripts/gen-icons.mjs) renders as
// a background-positioned span; then a per-kind 3D illustration, then the
// per-kind vector fallback. Every catalog asset has its own icon in one of
// the first two sets, so fallbacks only fire for assets added before their
// icon ships. Sprites (7 files) instead of one file per asset keep the built
// site under the hosting plan's 20,000-file cap.
import { ICON_SPRITE } from "./icon-map";
const found = Object.keys(import.meta.glob("../../public/icons3d/*.{png,webp}")).map((f) => f.split("/").pop()!);
const have = new Map(found.map((f) => [f.replace(/\.(png|webp)$/, ""), f]));
// File-cap sprite (2027-01-01): the 55 icons3d files ship as ONE vertical
// sprite (scripts/resize-icons3d.mjs composites dist/icons3d/sprite.webp
// in this same sorted-slug order and deletes the individual files),
// freeing 55 dist files with zero page/SEO change. Cell order = sorted
// slugs; CSS .ic3d background-size must match the count (55 -> 5500%).
const ICON3D_ORDER = [...have.keys()].sort();
const icon3dSpan = (slug: string, sizePx: number, px?: number) => {
  const idx = ICON3D_ORDER.indexOf(slug); const n = ICON3D_ORDER.length;
  const pos = n > 1 ? (idx / (n - 1)) * 100 : 0;
  // px omitted -> page CSS sizes the span (.tile/.as), as it sized the
  // <img> before; px given but invalid -> the 42px default, never an
  // unsized span (height collapses to 0 outside the CSS contexts).
  const size = px === undefined ? "" : `width:${sizePx}px;height:${sizePx}px;`;
  return `<span class="ic3d" aria-hidden="true" style="${size}--bp:${pos.toFixed(2)}%"></span>`;
};
const VEC_BY_SLUG: Record<string, string> = { silver: "silver", platinum: "jewelry", palladium: "jewelry" };
const VEC_BY_KIND: Record<string, string> = { precious: "precious", industrial: "industrial", energy: "energy", agri: "agri", crypto: "crypto", index: "index", stock: "stock", forex: "forex", construction: "construction" };
// Own-property lookup only: these maps are plain objects, so a prototype
// key ("constructor"/"toString"/"__proto__") otherwise reads as an
// inherited Object.prototype member — iconFor built a URL out of the
// Object constructor function and iconTag threw destructuring it as a
// sprite cell, failing the whole render from one bad asset record.
const ownOf = <T,>(map: Record<string, T>, key: unknown): T | undefined =>
  typeof key === "string" && Object.hasOwn(map, key) ? map[key] : undefined;
const slugOf = (a: { slug: string; kind: string } | null | undefined) =>
  a && typeof a.slug === "string" ? a.slug : "";
const kindOf = (a: { slug: string; kind: string } | null | undefined) =>
  a && typeof a.kind === "string" && /^[a-z][a-z-]*$/.test(a.kind) ? a.kind : "industrial";
// URL of the shipped artwork file. For 3D artwork that is the sprite
// SHEET (55 cells tall) — never use it as a standalone <img> src, it
// would squash every cell into the box; iconTag renders the positioned
// span instead. Only the vector fallback is a standalone image.
export const iconFor = (a: { slug: string; kind: string }) => {
  const slug = slugOf(a), kind = kindOf(a);
  const own = have.get(slug) ?? have.get(kind);
  return own ? `/icons3d/sprite.webp` : `/icons-vec/${ownOf(VEC_BY_SLUG, slug) ?? ownOf(VEC_BY_KIND, kind) ?? "industrial"}.svg`;
};
// Full inner tag for an asset icon: a sprite <span> positioned on the
// asset's own 3D or vector cell, or a standalone vector <img>. px, when given, fixes the box
// (nav rows); otherwise page CSS sizes it like it sized the <img> before.
export const iconTag = (a: { slug: string; kind: string }, px?: number) => {
  // px is interpolated into attributes/inline style: only a finite
  // positive size survives (clamped), anything else is the 42 default —
  // NaN/Infinity rendered as width="NaN", a string broke out of the tag.
  const sizePx = typeof px === "number" && Number.isFinite(px) && px > 0
    ? Math.min(512, Math.max(1, Math.round(px))) : 42;
  // Priority (header contract): own 3D cell, then own vector-sprite
  // cell, then per-kind 3D cell, then per-kind vector. The kind check
  // must NOT precede the sprite cell: every kind has a 3D icon, so
  // checking kind first shadowed all 124 assets' own sprite cells
  // behind the generic kind artwork (2027-01-01 sprite regression).
  if (have.get(slugOf(a))) return icon3dSpan(slugOf(a), sizePx, px);
  const cell = ownOf(ICON_SPRITE, slugOf(a));
  if (Array.isArray(cell) && typeof cell[0] === "string" && /^[a-z][a-z-]*$/.test(cell[0])
    && Number.isFinite(cell[1]) && Number.isFinite(cell[2])) {
    const [kind, idx, n] = cell;
    const pos = n > 1 ? Math.min(100, Math.max(0, (idx / (n - 1)) * 100)) : 0;
    const size = px === undefined ? "" : `width:${sizePx}px;height:${sizePx}px;`;
    // Only the cell position travels inline (as a --bp custom property, rounded
    // to 2 decimals); the image/size/repeat parts live in global.css, one rule
    // per kind (.ics.k-<kind>), instead of a full inline style per span.
    return `<span class="ics k-${kind}" aria-hidden="true" style="${size}--bp:${pos.toFixed(2)}%"></span>`;
  }
  if (have.get(kindOf(a))) return icon3dSpan(kindOf(a), sizePx, px);
  return `<img src="${iconFor(a)}" alt="" width="${sizePx}" height="${sizePx}" loading="lazy" decoding="async">`;
};
export const iconHtml = (a: { slug: string; kind: string }) => `<i class="ic3" data-k="${kindOf(a)}">${iconTag(a)}</i>`;
