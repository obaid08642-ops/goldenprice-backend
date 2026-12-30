#!/usr/bin/env python3
"""Generate store icon/splash sources from the existing web logo.

Outputs (consumed by `npx @capacitor/assets generate` on the build
machine, which expands them into every iOS/Android size):
  app/assets/icon.png        1024x1024, no alpha (iOS requirement)
  app/assets/splash.png      2732x2732 logo centered on brand bg
  app/assets/splash-dark.png same (brand bg is already dark)

Source: web/public/logo.png (1024x1024, transparent corners), flattened
on the shell backgroundColor from app/capacitor.config.ts (#12131c).
Re-run after any logo change:  python3 app/scripts/generate-assets.py
"""
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
BG = (0x12, 0x13, 0x1C, 255)


def main() -> None:
    logo = Image.open(ROOT / "web/public/logo.png").convert("RGBA")
    out = ROOT / "app/assets"
    out.mkdir(parents=True, exist_ok=True)

    icon = Image.new("RGBA", (1024, 1024), BG)
    icon.alpha_composite(logo.resize((1024, 1024), Image.LANCZOS))
    icon.convert("RGB").save(out / "icon.png")

    for name in ("splash.png", "splash-dark.png"):
        splash = Image.new("RGBA", (2732, 2732), BG)
        mark = logo.resize((1024, 1024), Image.LANCZOS)
        splash.alpha_composite(mark, ((2732 - 1024) // 2, (2732 - 1024) // 2))
        splash.convert("RGB").save(out / name)
    print(f"wrote {out}/icon.png splash.png splash-dark.png")


if __name__ == "__main__":
    main()
