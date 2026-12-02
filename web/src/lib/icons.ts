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
const VEC_BY_SLUG: Record<string, string> = { silver: "silver", platinum: "jewelry", palladium: "jewelry" };
const VEC_BY_KIND: Record<string, string> = { precious: "precious", industrial: "industrial", energy: "energy", agri: "agri", crypto: "crypto", index: "index", stock: "stock", forex: "forex", construction: "construction" };
export const iconFor = (a: { slug: string; kind: string }) => {
  const own = have.get(a.slug) ?? have.get(a.kind);
  return own ? `/icons3d/${own}` : `/icons-vec/${VEC_BY_SLUG[a.slug] ?? VEC_BY_KIND[a.kind] ?? "industrial"}.svg`;
};
// Full inner tag for an asset icon: an <img> for 3D artwork, or a sprite
// <span> positioned on the asset's own cell. px, when given, fixes the box
// (nav rows); otherwise page CSS sizes it like it sized the <img> before.
export const iconTag = (a: { slug: string; kind: string }, px?: number) => {
  const own3d = have.get(a.slug);
  if (own3d) return `<img src="/icons3d/${own3d}" alt=""${px ? ` width="${px}" height="${px}"` : ""} loading="lazy" decoding="async">`;
  const cell = ICON_SPRITE[a.slug];
  if (cell) {
    const [kind, idx, n] = cell;
    const pos = n > 1 ? (idx / (n - 1)) * 100 : 0;
    const size = px ? `width:${px}px;height:${px}px;` : "";
    // Only the cell position travels inline (as a --bp custom property, rounded
    // to 2 decimals); the image/size/repeat parts live in global.css, one rule
    // per kind (.ics.k-<kind>), instead of a full inline style per span.
    return `<span class="ics k-${kind}" aria-hidden="true" style="${size}--bp:${pos.toFixed(2)}%"></span>`;
  }
  return `<img src="${iconFor(a)}" alt=""${px ? ` width="${px}" height="${px}"` : ""} loading="lazy" decoding="async">`;
};
export const iconHtml = (a: { slug: string; kind: string }) => `<i class="ic3" data-k="${a.kind}">${iconTag(a)}</i>`;
