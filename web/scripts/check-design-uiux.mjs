// Design/UI-UX/speed contract (audit post-#956, 2027-01-02): source-level
// pins for the V3 invariants this audit verified or fixed, so a later
// layer cannot silently regress them. No dist reads; runs in the
// post-build guard pool beside the other source-level guards.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const css = readFileSync(join(root, "src/styles/global.css"), "utf8");
const base = readFileSync(join(root, "src/layouts/Base.astro"), "utf8");
let fails = 0;
const pin = (name, ok) => { if (!ok) { console.error("FAIL", name); fails++; } };

// Anchor targets clear the sticky header (58px brand + 57px nav row
// desktop AND tablet 768-900px, where the nav row re-shows; 58px
// single row only <=767px).
pin("anchor scroll-padding desktop", css.includes("html{scroll-padding-top:124px}"));
pin("anchor scroll-padding mobile", css.includes("@media(max-width:767px){html{scroll-padding-top:66px}}") && !css.includes("@media(max-width:900px){html{scroll-padding-top:66px}}"));

// iOS Safari focus-zoom floor: web-mobile fields render at 16px even
// though calculator/form labels (their font:inherit source) are 13px
// and the dropdown search is 14px.
pin("mobile input 16px floor", css.includes("@media(max-width:767px){") &&
  css.includes('input:not([type="checkbox"])') && css.includes("select,textarea{font-size:16px}"));

// Skeleton shimmer follows theme ink (navy rgba was invisible in dark).
pin("skeleton theme ink", css.includes("background:linear-gradient(100deg,color-mix(in srgb,var(--fg) 10%,transparent)"));
pin("skeleton no navy rgba", !css.includes("rgba(20,29,51,.10) 40%"));

// V3 shape invariants verified live on both domains in this audit.
pin("58px header desktop", css.includes("@media(min-width:901px){.hd-in{height:58px;flex-wrap:nowrap}}"));
pin("bottom nav 5 columns", css.includes("grid-template-columns:repeat(5,1fr)"));
pin("no WhatsApp surface", !/whatsapp|wa\.me/i.test(css) && !/whatsapp|wa\.me/i.test(base));
pin("selection gold/navy", css.includes("::selection{background:#e9c766;color:#141d33}"));
pin("balanced headings", css.includes("h1,h2{text-wrap:balance}"));

if (fails) process.exit(1);
console.log("check-design-uiux: OK (10 pins)");
