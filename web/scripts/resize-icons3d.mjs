// PROPOSAL (agent3, 2026-12-16) — build-time icon resize, in place in dist.
//
// Problem (measured): web/public/icons3d/*.webp are 1024x1024, 23.6-96.7 KB
// each (55 files / ~2.4 MB); largest CSS display size anywhere is 42px
// (.tile i.ic3 img), then 36px (.as) and 22px (nav). Lighthouse
// image-delivery: 911 KiB estimated waste on country pages (24 icons,
// 915 KiB transferred). Binary files cannot ride the current upload path.
//
// Fix without any binary upload and +0 dist files: keep the 1024px sources
// in the repo, resize the copies Astro already emitted into dist, same
// filenames, same file count (check-filecount stays green). 128px covers
// 42px at 3x DPR (126px) with headroom; one size only — srcset variants
// would add files against the 20,000-file Pages cap and buy nothing at
// these display sizes.
//
// Wiring (package.json build chain, after `astro build`):
//   ... && astro build && node scripts/resize-icons3d.mjs && node scripts/check-fallback.mjs ...
// Dependency: sharp (devDependency; Astro 5 already uses it for its image
// service). VERIFY in CI that the Pages build image installs sharp's
// prebuilt binary; if not, fallback is Python Pillow in the same slot.
// Fail loud: any icon that cannot be resized fails the build — never ship
// a silent mix of 1024px and 128px icons.
import { readdir, stat, rename } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";

const DIST_ICONS = path.resolve(process.cwd(), "dist/icons3d");
const SIZE = 128;
const QUALITY = 80;

const files = (await readdir(DIST_ICONS)).filter((f) => /\.webp$/i.test(f));
if (!files.length) throw new Error(`resize-icons3d: no icons in ${DIST_ICONS}`);

let before = 0, after = 0;
for (const f of files) {
  const src = path.join(DIST_ICONS, f);
  const tmp = src + ".tmp.webp";
  before += (await stat(src)).size;
  const meta = await sharp(src).metadata();
  // Fail loud means fail loud: unreadable dimensions must not silently
  // ship the original (a missing width used to read as 0 <= SIZE and
  // skip), and a tall-but-narrow icon must not skip on width alone.
  if (!Number.isFinite(meta.width) || !Number.isFinite(meta.height) || meta.width <= 0 || meta.height <= 0) {
    throw new Error(`resize-icons3d: unreadable dimensions for ${f} (${meta.width}x${meta.height})`);
  }
  if (meta.width <= SIZE && meta.height <= SIZE) { after += (await stat(src)).size; continue; }
  await sharp(src)
    .resize(SIZE, SIZE, { fit: "inside", withoutEnlargement: true })
    .webp({ quality: QUALITY, effort: 6 })
    .toFile(tmp);
  await rename(tmp, src); // same filename, webp in -> webp out
  after += (await stat(src)).size;
}
console.log(
  `resize-icons3d: ${files.length} icons, ${(before / 1024).toFixed(0)} KiB -> ` +
  `${(after / 1024).toFixed(0)} KiB in dist (same filenames, +0 files)`,
);
