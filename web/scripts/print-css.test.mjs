// Print-CSS contract (audit 2026-12-24): no @media print/@page existed
// anywhere, so printing emitted nav/search/ads/app banner on the dark
// theme. One block in Base.astro's global styles covers every consumer;
// these pins keep it from silently regressing.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const base = readFileSync(join(root, "src/layouts/Base.astro"), "utf8");
let fails = 0;
const pin = (name, ok) => { if (!ok) { console.error("FAIL", name); fails++; } };

const start = base.indexOf("@media print{");
pin("print block exists in Base global styles", start !== -1 && start < base.indexOf("</style>", start));
const block = start === -1 ? "" : base.slice(start, base.indexOf("</style>", start));
pin("@page margin", block.includes("@page{margin:14mm}"));
// Dark tokens must lose in print, incl. data-theme="dark" and dark scheme.
pin("light tokens win over dark", block.includes('html:root:not([data-theme="light"])') && block.includes("--bg:#fff") && block.includes("--fg:#111") && block.includes("color-scheme:light"));
pin("white bg dark text", block.includes("body{background:#fff!important;color:#111!important}"));
// Interactive chrome dropped: header/footer, app banner+popup, splash,
// skip link, ticker, ads, search form+inputs, chart expand button.
for (const sel of [".hd", ".ft", ".appstrip", ".pwa", ".apppop", "#rp-splash", ".skip", ".tk", ".adslot", ".sr", 'input[type="search"]', ".chart-expand", ".bnav", ".geo", "#rp-consent", ".dd-p", ".rp-sheet-backdrop", ".partner-slot", ".partner-fallback", ".share-row", ".hacts", ".rg", ".seg", ".mnavp", ".nvd", "#rp-exit-toast", ".pollbar"])
  pin(`print hides ${sel}`, block.includes(`body ${sel}`) && block.includes("display:none!important"));
// What a printed price sheet must keep: the figure's own stamp and source.
pin("price stamp kept", block.includes("body [data-updated]{display:inline-block!important"));
pin("source line kept", block.includes("body p.k.small{display:block!important"));
pin("globox prints dark on white", block.includes("body .globox .globv") && block.includes("background:#fff!important"));
// Tables paginate sanely: rows unbroken, header repeats.
pin("row break avoid", block.includes("body tr{break-inside:avoid"));
pin("thead repeats", block.includes("body thead{display:table-header-group}"));

if (fails) process.exit(1);
console.log("print-css: OK (35 pins)");
