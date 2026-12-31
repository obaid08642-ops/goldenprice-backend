# Apex file-cap study (2027-01-01): 20,053 > 20,000

## What pushed apex over
Baseline after the 2026-12-26 merge was ~19,810 files. Since then, per-language
page families multiplied by the 49 apex languages:
- Phase 7 history page, expanded Phase 13 to all languages: +49 apex files.
- Phase 13 karat-converter: +49. Phase 13 gold-savings: +49.
That is +147 gross, landing at 20,053 (53 over Cloudflare Pages' free cap).
World is a separate Pages project with its own 20,000 count (~19,085), so
moving files there only helps if the moved thing is genuinely world-owned.

## Options
1. **Move a tail language to world (ka/hy precedent).** Frees ~130 apex files;
   /km/* 301s to world, hreflang/sitemap follow the canonical host. Cons: that
   language's SEO equity moves subdomain, copy counts 49/48 flip in all 97
   dictionaries, and it spends the last easy language move. Rejected for now:
   apex pages should keep their own domain while non-page files can pay.
2. **Move assets to world/R2.** Icons/boot could be served cross-host, but
   adds a second origin dependency, CORS/cache divergence, and breaks if
   world lags a deploy. Rejected.
3. **Edge-generated duplicates (chosen).** Non-SEO per-language/per-icon
   files collapse without touching any page, URL, canonical or sitemap:
   - icons3d: 55 individual webp + .gitkeep -> 1 vertical sprite
     (resize-icons3d.mjs composites, icons.ts renders background-position
     spans). Frees **55** files per build.
   - boot: 49 per-language JSON -> 1 /boot/all.json sliced at the edge by
     functions/boot/[lang].json.js; client URL/payload unchanged, /boot/
     already robots-disallowed. Frees **48** files per build.
   Total freed **103**, apex 20,053 -> ~19,950, world likewise. Cost: boot
   hits invoke a Pages Function (browser-cached 1h; add a zone cache rule
   for /boot/* to keep repeat hits off the 100k/day function budget), and
   the sprite is one larger image instead of lazy per-icon files (128px
   cells, ~same total bytes, cached once).
4. **Raise the plan limit.** Paid; owner ruled free tier. Not used.

## Verdict
Option 3: root-cause (duplicate non-page files), zero SEO surface change,
both hosts gain headroom. Language move remains the reserve lever if page
families grow another ~100 files.
