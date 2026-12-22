#!/usr/bin/env python3
"""Validates the custom illustration set in web/public/icons3d. Run from web/: python3 scripts/check-icons.py"""
import os, re, sys
from PIL import Image
D = "public/icons3d"
KINDS = {"precious", "industrial", "energy", "agri", "crypto", "index", "stock", "forex", "construction"}
FORMATS = {"png": "PNG", "webp": "WEBP"}
errs = []; n = 0; have = set()
try:
    names = sorted(os.listdir(D))
except OSError:
    print(f"FAIL\n{D}: icons directory is missing or unreadable"); sys.exit(1)
for f in names:
    if f.startswith("."): continue
    m = re.fullmatch(r"([a-z0-9]+(?:-[a-z0-9]+)*)\.(png|webp)", f)
    if not m: errs.append(f"{f}: name must be <id>.png or <id>.webp (lowercase, dashes)"); continue
    icon_id, ext = m.groups()
    # One file per id: precious.png beside precious.webp leaves which file
    # the site serves to resolver order, so the pair must not both ship.
    if icon_id in have: errs.append(f"{f}: duplicate icon id '{icon_id}' (one file per id)"); continue
    have.add(icon_id)
    p = os.path.join(D, f)
    # A symlink or directory wearing an icon name is not an icon file; a
    # symlinked set could point outside the repo and still pass every
    # pixel check below.
    if os.path.islink(p) or not os.path.isfile(p):
        errs.append(f"{f}: must be a regular file, not a symlink or directory"); continue
    n += 1
    try:
        im = Image.open(p)
        # Header facts first: format must match the extension (a GIF named
        # .png used to pass), animation is not an icon, and oversized
        # dimensions are rejected before load() decodes the full bitmap.
        if im.format != FORMATS[ext]:
            errs.append(f"{f}: content is {im.format or 'unknown'}, not {FORMATS[ext]} as its name claims"); continue
        if getattr(im, "n_frames", 1) != 1:
            errs.append(f"{f}: must be a single still image, not animated"); continue
        if im.width != im.height or im.width < 384 or im.width > 1024:
            errs.append(f"{f}: must be square, 384-1024 px (is {im.width}x{im.height})"); continue
        im.load()
    except Exception as e:  # corrupt file is a named error, not a traceback
        errs.append(f"{f}: unreadable image ({e})"); continue
    if os.path.getsize(p) > 160_000: errs.append(f"{f}: file larger than 160 KB, export smaller (webp quality 85)")
    im = im.convert("RGBA"); w, h = im.size
    if any(im.getpixel(c)[3] > 8 for c in [(0, 0), (w - 1, 0), (0, h - 1), (w - 1, h - 1)]): errs.append(f"{f}: background is not transparent (corners must be transparent)")
missing = KINDS - have
# An empty set used to pass ("OK (0 icons)") — deleting every icon
# kept CI green while the site lost its illustration set.
if n == 0: errs.append("no icons found in " + D + " (empty set must not pass)")
if missing: errs.append("missing category icons: " + ", ".join(sorted(missing)))
print("FAIL\n" + "\n".join(errs) if errs else f"OK ({n} icons)"); sys.exit(1 if errs else 0)
