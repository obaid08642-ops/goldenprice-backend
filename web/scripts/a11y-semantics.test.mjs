// Accessibility-semantics contracts (audit 2026-12-23, sample both hosts).
// Static pins: each defect below was live on apex+world sample pages.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => readFileSync(join(root, p), "utf8");
let fails = 0;
const pin = (name, ok) => { if (!ok) { console.error("FAIL", name); fails++; } };

// Coins table: first column header was empty (screen readers got no name).
pin("coins th labelled", read("src/pages/[lang]/[country]/coins.astro").includes('<span class="sr-only">{t(lang, "u_coin")}</span>'));
// 404 skip link target must be focusable like every Base consumer main.
pin("404 main tabindex", read("src/pages/404.astro").includes('<main id="main" tabindex="-1">'));
// Currency converter result is announced, not silent visual-only text.
pin("fx output live", read("src/pages/[lang]/currencies.astro").includes('id="fxc-out" role="status" aria-live="polite"'));
// Compare table scroll region is keyboard-focusable with a name, like .tbl.
pin("cmp region", read("src/pages/[lang]/compare/[cmp].astro").includes('class="cmp-tblwrap" tabindex="0" role="region" aria-label={ui.glance}'));
// Widget gallery "use" buttons name their asset, not a repeated bare label.
pin("widget use label", read("src/pages/[lang]/widget.astro").includes("aria-label={`${w.useLabel}: ${label(a)}`}"));
// My-gold row actions name their holding; delete moves focus, never to body.
const mg = read("src/scripts/mygold.ts");
pin("mygold edit label", mg.includes('aria-label="${esc(ui("mg_edit"))}:'));
pin("mygold delete label", mg.includes('aria-label="${esc(ui("mg_delete"))}:'));
pin("mygold delete focus", mg.includes('next || $("mg-holdings-title")'));
pin("mygold holdings title focusable", read("src/pages/[lang]/my-gold.astro").includes('id="mg-holdings-title" tabindex="-1"'));

if (fails) process.exit(1);
console.log("a11y-semantics: OK (9 pins)");
