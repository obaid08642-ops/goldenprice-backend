# App store assets (generated, not committed)

`icon.png` (1024×1024), `splash.png` and `splash-dark.png` (2732×2732)
are **generated binaries**. They are not committed to this repo because
binary files cannot cross the GitHub App text channel used for pull
requests — a PR that "adds" them would silently drop them.

Generate them (needs Python 3 + Pillow) from `web/public/logo.png`:

```sh
python3 app/scripts/generate-assets.py
# writes app/assets/icon.png, app/assets/splash.png, app/assets/splash-dark.png
```

Then expand into every iOS/Android size on the build machine:

```sh
cd app && npx @capacitor/assets generate
```

Codemagic (`codemagic.yaml`) runs the generator before the unit tests
and before each native build, and fails loudly if generation fails and
the assets are absent — there is no committed fallback copy.

Tests (`tests/p5-ios.test.mjs`, `tests/p9-reaudit-fixes.test.mjs`)
verify exact PNG dimensions/size when the files are present, and
report an explicit SKIP (never a silent pass) when they are absent,
while still requiring the generator and source logo to exist.

Re-run after any logo change.
