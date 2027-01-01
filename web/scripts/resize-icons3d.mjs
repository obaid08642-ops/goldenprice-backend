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
//
// 2026-12-23: dist/logo.png shipped the same way — 1024x1024, 83,162 B
// live on both hosts — but nothing displays it above the Organization
// JSON-LD logo slot (the header uses /logo.svg at 30px). 512px stays
// far above search engines' logo minimums; resize it in the same pass,
// same filename, +0 dist files.
import { readdir, stat, rename, rm } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";

const DIST_ICONS = path.resolve(process.cwd(), "dist/icons3d");
const DIST_LOGO = path.resolve(process.cwd(), "dist/logo.png");
const SIZE = 128;
const LOGO_SIZE = 512;
const QUALITY = 80;
// Real sources are 1024x1024 and <=96.7 KB. Caps sit far above that and
// far below a decompression bomb: reject before sharp decodes anything.
const MAX_DIM = 4096;
const MAX_BYTES = 2 * 1024 * 1024;

class Fail extends Error {}
const fail = (msg) => { throw new Fail(msg); };

async function main() {
  let entries;
  try {
    entries = await readdir(DIST_ICONS, { withFileTypes: true });
  } catch {
    fail(`cannot read ${DIST_ICONS}`);
  }
  if (!entries.length) fail(`no icons in ${DIST_ICONS}`);

  // dist/icons3d must contain exactly the icon set: a stray file ships
  // against the file cap, a symlink/subdirectory is not an icon, and a
  // case-duplicate pair resolves differently per filesystem.
  const seen = new Set();
  const files = [];
  let gitkeep = false;
  for (const e of entries) {
    // .gitkeep rides along from web/public/icons3d; it is the one
    // non-icon entry the normal build may legitimately emit here.
    if (e.name === ".gitkeep" && e.isFile()) { gitkeep = true; continue; }
    // sprite.webp is this script's OUTPUT name: a source icon with that
    // slug would be composited, renamed over, then deleted with the
    // individual files — shipping no sprite at all, silently.
    if (e.name === "sprite.webp" || e.name === "sprite.tmp.webp") fail(`reserved sprite output name in dist/icons3d: ${e.name}`);
    if (!/^[a-z0-9][a-z0-9-]*\.webp$/.test(e.name)) fail(`unexpected entry in dist/icons3d: ${e.name}`);
    if (!e.isFile()) fail(`not a regular file: ${e.name}`);
    const id = e.name.toLowerCase();
    if (seen.has(id)) fail(`duplicate icon id: ${e.name}`);
    seen.add(id);
    files.push(e.name);
  }
  if (!files.length) fail(`no icons in ${DIST_ICONS}`);
  files.sort();

  let before = 0, after = 0;
  for (const f of files) {
    const src = path.join(DIST_ICONS, f);
    const tmp = src + ".tmp.webp";
    const { size } = await stat(src);
    if (size <= 0 || size > MAX_BYTES) fail(`icon size out of bounds: ${f} (${size} bytes)`);
    before += size;

    let meta;
    try {
      meta = await sharp(src).metadata();
    } catch {
      fail(`unreadable icon: ${f}`);
    }
    // Content must really be a still webp: a png renamed .webp would be
    // silently converted, an animated webp silently flattened to frame 1.
    if (meta.format !== "webp") fail(`not webp content: ${f} (${meta.format})`);
    if ((meta.pages ?? 1) !== 1) fail(`animated icon: ${f} (${meta.pages} pages)`);
    // Fail loud means fail loud: unreadable dimensions must not silently
    // ship the original (a missing width used to read as 0 <= SIZE and
    // skip), and a tall-but-narrow icon must not skip on width alone.
    if (!Number.isFinite(meta.width) || !Number.isFinite(meta.height) || meta.width <= 0 || meta.height <= 0) {
      fail(`unreadable dimensions for ${f} (${meta.width}x${meta.height})`);
    }
    if (meta.width > MAX_DIM || meta.height > MAX_DIM) {
      fail(`icon dimensions out of bounds: ${f} (${meta.width}x${meta.height})`);
    }
    // Every icon must end as an exact SIZE x SIZE sprite cell: a small
    // or non-square source composited as-is would sit top-left in its
    // cell at the wrong size/offset. contain+withoutEnlargement pads
    // with transparency to the exact cell without upscaling artwork.
    if (meta.width === SIZE && meta.height === SIZE) { after += size; continue; }

    try {
      await sharp(src)
        .resize(SIZE, SIZE, { fit: "contain", withoutEnlargement: true, background: { r: 0, g: 0, b: 0, alpha: 0 } })
        .webp({ quality: QUALITY, effort: 6 })
        .toFile(tmp);
      // Verify the tmp output before it replaces the original: a bad
      // resize must fail the build, never ship, and never leave the
      // .tmp behind in dist (+1 file against the cap).
      const out = await sharp(tmp).metadata();
      if (out.format !== "webp" || (out.pages ?? 1) !== 1 ||
          out.width !== SIZE || out.height !== SIZE) {
        fail(`bad resize output for ${f} (${out.format} ${out.width}x${out.height})`);
      }
      await rename(tmp, src); // same filename, webp in -> webp out
    } catch (err) {
      await rm(tmp, { force: true }).catch(() => {});
      if (err instanceof Fail) throw err;
      fail(`resize failed for ${f}`);
    }
    after += (await stat(src)).size;
  }
  // Organization JSON-LD logo: same fail-loud contract as the icons.
  // A missing/unreadable logo.png must fail the build, not ship the
  // 1024px original silently.
  const logoTmp = DIST_LOGO + ".tmp.png";
  let logoBefore, logoAfter;
  try {
    logoBefore = (await stat(DIST_LOGO)).size;
  } catch {
    fail(`cannot read ${DIST_LOGO}`);
  }
  if (logoBefore <= 0 || logoBefore > MAX_BYTES) {
    fail(`logo size out of bounds: ${logoBefore} bytes`);
  }
  let logoMeta;
  try {
    logoMeta = await sharp(DIST_LOGO).metadata();
  } catch {
    fail("unreadable logo.png");
  }
  if (logoMeta.format !== "png") fail(`not png content: logo.png (${logoMeta.format})`);
  if ((logoMeta.pages ?? 1) !== 1) fail(`animated logo.png (${logoMeta.pages} pages)`);
  if (!Number.isFinite(logoMeta.width) || !Number.isFinite(logoMeta.height) ||
      logoMeta.width <= 0 || logoMeta.height <= 0) {
    fail(`unreadable dimensions for logo.png (${logoMeta.width}x${logoMeta.height})`);
  }
  if (logoMeta.width > MAX_DIM || logoMeta.height > MAX_DIM) {
    fail(`logo dimensions out of bounds: ${logoMeta.width}x${logoMeta.height}`);
  }
  if (logoMeta.width <= LOGO_SIZE && logoMeta.height <= LOGO_SIZE) {
    logoAfter = logoBefore;
  } else {
    try {
      await sharp(DIST_LOGO)
        .resize(LOGO_SIZE, LOGO_SIZE, { fit: "inside", withoutEnlargement: true })
        .png({ compressionLevel: 9 })
        .toFile(logoTmp);
      const out = await sharp(logoTmp).metadata();
      if (out.format !== "png" || (out.pages ?? 1) !== 1 ||
          !Number.isFinite(out.width) || !Number.isFinite(out.height) ||
          out.width <= 0 || out.height <= 0 ||
          out.width > LOGO_SIZE || out.height > LOGO_SIZE) {
        fail(`bad resize output for logo.png (${out.format} ${out.width}x${out.height})`);
      }
      await rename(logoTmp, DIST_LOGO); // same filename, png in -> png out
    } catch (err) {
      await rm(logoTmp, { force: true }).catch(() => {});
      if (err instanceof Fail) throw err;
      fail("resize failed for logo.png");
    }
    logoAfter = (await stat(DIST_LOGO)).size;
  }
  // File-cap sprite (2027-01-01): composite the resized icons into ONE
  // vertical sprite in sorted-slug order (src/lib/icons.ts ICON3D_ORDER)
  // and delete the individual dist files: 55 icons + .gitkeep -> 1 file,
  // freeing 55 files against the 20,000 cap with no page/SEO change.
  const spriteTmp = path.join(DIST_ICONS, "sprite.tmp.webp");
  try {
    await sharp({ create: { width: SIZE, height: SIZE * files.length, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
      .composite(files.map((f, i) => ({ input: path.join(DIST_ICONS, f), top: i * SIZE, left: 0 })))
      .webp({ quality: QUALITY, effort: 6 }).toFile(spriteTmp);
    const sm = await sharp(spriteTmp).metadata();
    if (sm.format !== "webp" || (sm.pages ?? 1) !== 1 || sm.width !== SIZE || sm.height !== SIZE * files.length) fail(`bad sprite output ${sm.format} ${sm.width}x${sm.height}`);
    await rename(spriteTmp, path.join(DIST_ICONS, "sprite.webp"));
  } catch (err) { await rm(spriteTmp, { force: true }).catch(() => {}); if (err instanceof Fail) throw err; fail("sprite composite failed"); }
  for (const f of files) await rm(path.join(DIST_ICONS, f));
  await rm(path.join(DIST_ICONS, ".gitkeep"), { force: true });
  const spriteSize = (await stat(path.join(DIST_ICONS, "sprite.webp"))).size;
  console.log(
    `resize-icons3d: ${files.length} icons -> 1 sprite (${files.length - 1 + (gitkeep ? 1 : 0)} dist files freed), ` +
    `${(before / 1024).toFixed(0)} KiB -> ${(spriteSize / 1024).toFixed(0)} KiB sprite ` +
    `(resized cells ${(after / 1024).toFixed(0)} KiB), logo.png ${(logoBefore / 1024).toFixed(0)} KiB -> ` +
    `${(logoAfter / 1024).toFixed(0)} KiB in dist`,
  );
}

try {
  await main();
} catch (err) {
  console.error(`resize-icons3d: FAIL — ${err instanceof Fail ? err.message : "unexpected error"}`);
  process.exit(1);
}
