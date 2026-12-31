// CSP inline-surface ratchet (2026-12-20, audit slice gp-csp2).
//
// Why: the report-only CSP in public/_headers still needs
// script-src 'unsafe-inline' because first-party inline <script> blocks
// exist (inventory: radar-audit-2026-12-17/CSP-INLINE-INVENTORY-20261220-AR.md).
// Enforcement will allowlist the static blocks by sha256 hash, so the
// inline surface must only ever SHRINK: every new inline block is a new
// hash to maintain (or, with define:vars, one hash per language variant).
// This gate therefore fails when the surface grows past the 2026-12-20
// baseline, and hard-fails on the two classes that must stay at zero:
//   - inline event-handler attributes (onload=, onclick=, ...): these
//     force script-src-attr 'unsafe-inline'. The last one (the font-CSS
//     preload onload swap in layouts/Base.astro) was removed 2026-12-20;
//     the processed hub module does the swap now. With zero handlers,
//     script-src-attr can be 'none' even while script-src hashes are
//     still being staged.
//   - javascript: URLs (script-src-attr / navigation sink).
// JS property assignments (el.onclick = ..., l.onload = ...) inside
// processed/inline scripts are NOT handler attributes and are not
// flagged: the regex requires whitespace before on<name>= and a quote
// or brace right after =, which property assignment never matches.
// Usage (from web/): node scripts/check-csp-inline.mjs
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SRC = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "src");
// Baselines measured 2026-12-20 at cff004ee (merge #665). Lower them in
// the same PR that removes a block; never raise them to make a PR pass.
const BASELINE = {
  // <script is:inline ...> blocks in .astro templates.
  astroInlineScripts: 18, // 2026-12-31: AdSense push/watch moved to shared loader (-2 from 20; was 19)
  // `<script>` template literals generated from lib/ads.ts string markup
  // (AdSense slot push, Infolinks, Cointraffic, Hilltop, Monetag).
  // AD_LOADER_JS is a script BODY emitted via Base.astro is:inline
  // set:html and is already counted in astroInlineScripts.
  adsTemplateScripts: 5,
};

let fail = 0;
const bad = (msg) => { console.error(`check-csp-inline: ${msg}`); fail++; };

function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else if (/\.(astro|ts)$/.test(e.name)) out.push(p);
  }
  return out;
}

let astroInline = 0;
for (const file of walk(SRC)) {
  const rel = path.relative(SRC, file);
  const text = fs.readFileSync(file, "utf8");
  const lines = text.split("\n");
  lines.forEach((line, i) => {
    const at = `${rel}:${i + 1}`;
    // Inline event-handler attribute in markup / template strings.
    // Excludes comment lines (a documented `onerror=...` example in
    // lib/mygold-math.ts is prose, not markup).
    if (!/^\s*(\/\/|\*|\/\*)/.test(line) && /\son[a-z]+\s*=\s*["'{]/.test(line))
      bad(`${at}: inline event-handler attribute (forces script-src-attr 'unsafe-inline') — bind it from a processed script instead`);
    if (/href\s*=\s*["']javascript:/i.test(line))
      bad(`${at}: javascript: URL`);
  });
  if (file.endsWith(".astro"))
    astroInline += (text.match(/<script\s+is:inline/g) || []).length;
}
if (astroInline > BASELINE.astroInlineScripts)
  bad(`is:inline script blocks grew: ${astroInline} > baseline ${BASELINE.astroInlineScripts} — move it to a processed script or lower another block first (hash inventory in the CSP audit file)`);

const ads = fs.readFileSync(path.join(SRC, "lib", "ads.ts"), "utf8");
const adsScripts = (ads.match(/<script>/g) || []).length;
if (adsScripts > BASELINE.adsTemplateScripts)
  bad(`lib/ads.ts <script> templates grew: ${adsScripts} > baseline ${BASELINE.adsTemplateScripts}`);

// The font-CSS preload swap must stay handler-free AND wired: a preload
// nobody applies silently drops Inter/Readex to the fallback stack.
const base = fs.readFileSync(path.join(SRC, "layouts", "Base.astro"), "utf8");
if (!/<link rel="preload" as="style" href=\{fontsHref\} data-rp-fonts \/>/.test(base))
  bad("Base.astro: font preload link lost its data-rp-fonts marker");
if (!base.includes('querySelector<HTMLLinkElement>("link[data-rp-fonts]")'))
  bad("Base.astro: hub script no longer applies the preloaded font CSS");

// 2026-12-21: public/*.html ships under the same /* _headers CSP
// (script-src-attr 'none' enforced), but this gate only walked src/ —
// offline.html's retry button kept an onclick the enforced policy
// blocks, so it silently did nothing. Scan the static HTML too.
const PUB = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "public");
for (const name of fs.readdirSync(PUB).filter((n) => n.endsWith(".html"))) {
  const text = fs.readFileSync(path.join(PUB, name), "utf8");
  text.split("\n").forEach((line, i) => {
    if (/\son[a-z]+\s*=\s*["'{]/.test(line))
      bad(`public/${name}:${i + 1}: inline event-handler attribute (blocked by enforced script-src-attr 'none') — bind it from a script instead`);
    if (/href\s*=\s*["']javascript:/i.test(line))
      bad(`public/${name}:${i + 1}: javascript: URL`);
  });
}

if (fail) { console.error(`check-csp-inline: ${fail} failure(s)`); process.exit(1); }
console.log(`check-csp-inline OK (is:inline ${astroInline}/${BASELINE.astroInlineScripts}, ads templates ${adsScripts}/${BASELINE.adsTemplateScripts}, inline handlers 0, javascript: URLs 0)`);
