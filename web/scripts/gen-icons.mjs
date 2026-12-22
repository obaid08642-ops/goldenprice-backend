// Per-asset SVG icon generator — builds one vertical sprite per kind in
// web/public/icons-vec/sprite-<kind>.svg (one 64x64 cell per asset) plus the
// lookup map web/src/lib/icon-map.ts. Sprites instead of one file per asset
// because the hosting plan caps the built site at 20,000 files and 124 extra
// files would break the cap; 9 sprite files keep every asset's own icon —
// a pictogram or monogram in the asset's own colours, never a generic icon.
// Usage: node scripts/gen-icons.mjs
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const webRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const pub = path.join(webRoot, "public", "icons-vec");
const fail = (msg) => { console.error(`gen-icons: FAIL ${msg}`); process.exit(1); };
let CATALOG;
try {
  ({ CATALOG } = await import(path.join(webRoot, "..", "catalog.js")));
} catch {
  fail("catalog.js could not be loaded");
}
// The catalog drives output filenames (sprite-<kind>.svg) and coverage, so
// its shape is validated before anything is read or written: a traversal or
// case-variant kind must never reach a path, and a duplicate slug must not
// silently shadow another asset's icon.
const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
if (!Array.isArray(CATALOG) || CATALOG.length === 0 || CATALOG.length > 10000)
  fail("CATALOG must be a non-empty array");
const KIND_OF = new Map();
for (const a of CATALOG) {
  if (!a || typeof a !== "object" || !SLUG_RE.test(a.slug ?? "") || !SLUG_RE.test(a.kind ?? ""))
    fail(`catalog entry with bad slug/kind: ${JSON.stringify(a?.slug)}/${JSON.stringify(a?.kind)}`);
  if (KIND_OF.has(a.slug)) fail(`duplicate catalog slug: ${a.slug}`);
  KIND_OF.set(a.slug, a.kind);
}
const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
  .replace(/"/g, "&quot;").replace(/'/g, "&apos;");

function cell(gid, c1, c2, inner) {
  return `<defs><linearGradient id="${gid}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${c1}"/><stop offset="1" stop-color="${c2}"/></linearGradient></defs><rect width="64" height="64" rx="14" fill="url(#${gid})"/>${inner}`;
}
const T = (txt, size, y, fill = "#fff", weight = 700) =>
  `<text x="32" y="${y}" font-family="Arial, Helvetica, sans-serif" font-size="${size}" font-weight="${weight}" fill="${fill}" text-anchor="middle">${esc(txt)}</text>`;
const coin = (fg, txt, size = 15) =>
  `<circle cx="32" cy="32" r="18" fill="none" stroke="${fg}" stroke-width="2.5" opacity="0.65"/><circle cx="32" cy="32" r="14.5" fill="${fg}" opacity="0.16"/>${T(txt, size, 38)}`;
const bars = (label, up = true) =>
  `<rect x="14" y="34" width="7" height="12" rx="1.5" fill="#fff" opacity="0.55"/><rect x="24" y="28" width="7" height="18" rx="1.5" fill="#fff" opacity="0.75"/><rect x="34" y="22" width="7" height="24" rx="1.5" fill="#fff" opacity="0.9"/><rect x="44" y="15" width="7" height="31" rx="1.5" fill="#fff"/><polyline points="15,30 27,24 37,18 49,10" fill="none" stroke="${up ? "#4ade80" : "#f87171"}" stroke-width="3" stroke-linecap="round"/><text x="32" y="60" font-family="Arial, Helvetica, sans-serif" font-size="8.5" font-weight="700" fill="#fff" text-anchor="middle">${esc(label)}</text>`;
const pair = (a, b) =>
  `<circle cx="25" cy="30" r="12" fill="#fff" opacity="0.92"/><circle cx="40" cy="36" r="12" fill="#fff" opacity="0.55"/>${T(a, 13, 35, "#1f2937")}<text x="40" y="41" font-family="Arial, Helvetica, sans-serif" font-size="13" font-weight="700" fill="#111827" text-anchor="middle">${esc(b)}</text>`;
const flame = (fill = "#fff") =>
  `<path d="M32 8c2 8-6 12-6 20a10 10 0 0 0 20 0c0-4-2-7-4-10-1 3-2 4-4 5 1-5-2-11-6-15z" fill="${fill}"/><ellipse cx="32" cy="42" rx="12" ry="4" fill="${fill}" opacity="0.35"/>`;
const drop = (fill = "#fff") =>
  `<path d="M32 8c6 9 12 16 12 24a12 12 0 1 1-24 0c0-8 6-15 12-24z" fill="${fill}"/>`;
const barrel = (band) =>
  `<rect x="18" y="12" width="28" height="40" rx="5" fill="#fff"/><rect x="18" y="22" width="28" height="4" fill="${band}"/><rect x="18" y="38" width="28" height="4" fill="${band}"/>${T("≡", 1, 1)}`;
const sack = (label, fill = "#fff") =>
  `<path d="M22 16h20l3 6v26a6 6 0 0 1-6 6H25a6 6 0 0 1-6-6V22z" fill="${fill}"/>${T(label, 10, 42, "#374151")}`;
const bottle = (fill = "#fff") =>
  `<path d="M28 10h8v8l4 6v26a5 5 0 0 1-5 5h-6a5 5 0 0 1-5-5V24l4-6z" fill="${fill}"/><rect x="22" y="34" width="20" height="10" fill="#f59e0b" opacity="0.85"/>`;
const crystals = (fill = "#fff") =>
  `<path d="M20 44l6-16 6 10 5-14 7 20z" fill="${fill}"/><path d="M14 50h36" stroke="${fill}" stroke-width="3" stroke-linecap="round"/>`;
const cow = (body = "#fff", spot = "#374151") =>
  `<rect x="12" y="18" width="40" height="30" rx="13" fill="${body}"/><circle cx="10" cy="24" r="5" fill="${body}"/><circle cx="54" cy="24" r="5" fill="${body}"/><path d="M16 16l-3-6M48 16l3-6" stroke="${body}" stroke-width="3" stroke-linecap="round"/><ellipse cx="32" cy="38" rx="10" ry="7" fill="${spot}" opacity="0.18"/><circle cx="28" cy="38" r="1.8" fill="${spot}"/><circle cx="36" cy="38" r="1.8" fill="${spot}"/><circle cx="24" cy="28" r="2" fill="${spot}"/><circle cx="40" cy="28" r="2" fill="${spot}"/>`;
const pig = (fill = "#fff") =>
  `<circle cx="32" cy="34" r="17" fill="${fill}"/><path d="M20 22l-2-7 8 3zM44 22l2-7-8 3z" fill="${fill}"/><ellipse cx="32" cy="36" rx="7" ry="5.5" fill="#f9a8d4"/><circle cx="29.5" cy="36" r="1.4" fill="#9d174d"/><circle cx="34.5" cy="36" r="1.4" fill="#9d174d"/><circle cx="25" cy="29" r="1.8" fill="#374151"/><circle cx="39" cy="29" r="1.8" fill="#374151"/>`;
const chicken = (fill = "#fff") =>
  `<ellipse cx="30" cy="38" rx="15" ry="13" fill="${fill}"/><circle cx="42" cy="26" r="8" fill="${fill}"/><circle cx="36" cy="16" r="3.4" fill="#ef4444"/><circle cx="42" cy="14" r="3.8" fill="#ef4444"/><path d="M49 25l7 3-7 3z" fill="#f59e0b"/><circle cx="44" cy="25" r="1.6" fill="#374151"/><path d="M16 34l-8-4 2 8-2 6z" fill="${fill}"/>`;
const fish = (fill = "#fff") =>
  `<path d="M8 32c7-10 16-15 26-15 8 0 14 6 22 15-8 9-14 15-22 15-10 0-19-5-26-15z" fill="${fill}"/><circle cx="44" cy="29" r="2.4" fill="#374151"/>`;
const frog = (fill = "#fff") =>
  `<circle cx="21" cy="20" r="7" fill="${fill}"/><circle cx="43" cy="20" r="7" fill="${fill}"/><circle cx="21" cy="20" r="3" fill="#166534"/><circle cx="43" cy="20" r="3" fill="#166534"/><ellipse cx="32" cy="38" rx="19" ry="14" fill="${fill}"/><path d="M20 40a14 8 0 0 0 24 0" fill="none" stroke="#166534" stroke-width="2.5" stroke-linecap="round"/>`;
const fruit = (fill = "#fff", leaf = "#22c55e") =>
  `<circle cx="32" cy="38" r="16" fill="${fill}"/><path d="M32 22c0-5 3-8 8-9-1 5-3 8-8 9z" fill="${leaf}"/><rect x="30.5" y="18" width="3" height="7" rx="1.5" fill="#92400e"/>`;
const banana = (fill = "#fde047") =>
  `<path d="M14 14c2 20 14 32 36 34-4 4-8 6-12 5C22 49 12 34 12 18z" fill="${fill}"/><rect x="12" y="10" width="5" height="7" rx="2" fill="#92400e"/>`;
const flower = (petal = "#facc15") =>
  `<g fill="${petal}"><ellipse cx="32" cy="18" rx="5" ry="9"/><ellipse cx="32" cy="46" rx="5" ry="9"/><ellipse cx="18" cy="32" rx="9" ry="5"/><ellipse cx="46" cy="32" rx="9" ry="5"/><ellipse cx="22" cy="22" rx="6" ry="6"/><ellipse cx="42" cy="22" rx="6" ry="6"/><ellipse cx="22" cy="42" rx="6" ry="6"/><ellipse cx="42" cy="42" rx="6" ry="6"/></g><circle cx="32" cy="32" r="7" fill="#92400e"/>`;
const stalk = (fill = "#fff") =>
  `<path d="M32 56V26" stroke="${fill}" stroke-width="3" stroke-linecap="round"/><g fill="${fill}"><ellipse cx="32" cy="18" rx="4" ry="9"/><ellipse cx="24" cy="24" rx="4" ry="8" transform="rotate(-24 24 24)"/><ellipse cx="40" cy="24" rx="4" ry="8" transform="rotate(24 40 24)"/><ellipse cx="25" cy="34" rx="4" ry="8" transform="rotate(-24 25 34)"/><ellipse cx="39" cy="34" rx="4" ry="8" transform="rotate(24 39 34)"/></g>`;
const tire = (fill = "#1f2937") =>
  `<circle cx="32" cy="32" r="19" fill="${fill}"/><circle cx="32" cy="32" r="10" fill="#d1d5db"/><circle cx="32" cy="32" r="4" fill="#6b7280"/>`;
const coil = (fill = "#fff") =>
  `<circle cx="32" cy="32" r="18" fill="none" stroke="${fill}" stroke-width="5"/><circle cx="32" cy="32" r="10" fill="none" stroke="${fill}" stroke-width="4" opacity="0.7"/><circle cx="32" cy="32" r="3.5" fill="${fill}"/>`;
const rock = (fill = "#fff") =>
  `<path d="M12 46l6-20 12-8 14 6 8 22z" fill="${fill}"/><path d="M30 18l-4 14 10 4" fill="none" stroke="#6b7280" stroke-width="2" opacity="0.6"/>`;
const planks = (fill = "#fff") =>
  `<g fill="${fill}"><rect x="12" y="18" width="40" height="7" rx="2"/><rect x="12" y="29" width="40" height="7" rx="2" opacity="0.8"/><rect x="12" y="40" width="40" height="7" rx="2" opacity="0.6"/></g>`;
const steak = (fill = "#fff") =>
  `<path d="M14 26c8-8 30-8 36 2 5 9-2 20-14 22-13 2-26-4-26-13 0-5 1-8 4-11z" fill="${fill}"/><ellipse cx="33" cy="36" rx="9" ry="6" fill="#fca5a5"/>`;
const glass = (fill = "#fff") =>
  `<path d="M20 12h24l-3 38a5 5 0 0 1-5 4h-8a5 5 0 0 1-5-4z" fill="${fill}" opacity="0.9"/><path d="M22 26h20l-1 12H23z" fill="#f97316"/>`;
const coconut = (fill = "#fff") =>
  `<path d="M32 12a20 20 0 0 1 20 20H12a20 20 0 0 1 20-20z" fill="#92400e"/><path d="M32 18a14 14 0 0 1 14 14H18a14 14 0 0 1 14-14z" fill="${fill}"/><path d="M14 36h36v4a14 10 0 0 1-36 0z" fill="#92400e" opacity="0.75"/>`;
const window4 = () =>
  `<g><rect x="14" y="14" width="16" height="16" fill="#f25022"/><rect x="34" y="14" width="16" height="16" fill="#7fba00"/><rect x="14" y="34" width="16" height="16" fill="#00a4ef"/><rect x="34" y="34" width="16" height="16" fill="#ffb900"/></g>`;
const appleFruit = (fill = "#fff") =>
  `<path d="M32 26c-3-4-9-6-13-3C13 27 13 38 18 45c3 5 7 7 9 5 1-1 9-1 10 0 2 2 6 0 9-5 5-7 5-18 0-22-4-3-10-1-13 3z" fill="${fill}"/><path d="M32 24c0-6 3-10 9-11 0 6-3 10-9 11z" fill="#4ade80"/>`;
const smile = () =>
  `<text x="30" y="42" font-family="Arial, Helvetica, sans-serif" font-size="30" font-weight="700" fill="#fff" text-anchor="middle">a</text><path d="M16 44c10 8 22 8 32-1" fill="none" stroke="#fbbf24" stroke-width="3" stroke-linecap="round"/><path d="M48 43l-6 1 3 5z" fill="#fbbf24"/>`;
const infinity = (fill = "#fff") =>
  `<path d="M20 32c0-6 8-10 12-4l12 8c4 3 12 0 12-4s-8-10-12-4l-12 8c-4 3-12 0-12-4z" fill="none" stroke="${fill}" stroke-width="4.5"/>`;
const solana = () =>
  `<g fill="#fff"><path d="M20 16h24l-5 6H15z"/><path d="M20 29h24l-5 6H15z" opacity="0.75"/><path d="M20 42h24l-5 6H15z" opacity="0.5"/></g>`;
const diamond = () =>
  `<g fill="#111827"><rect x="27" y="10" width="10" height="10" transform="rotate(45 32 15)"/><rect x="16" y="27" width="10" height="10" transform="rotate(45 21 32)"/><rect x="38" y="27" width="10" height="10" transform="rotate(45 43 32)"/><rect x="27" y="38" width="10" height="10" transform="rotate(45 32 43)"/></g><rect width="64" height="64" rx="14" fill="none"/>`;
const atom = (fg = "#fff") =>
  `<circle cx="32" cy="32" r="3.5" fill="${fg}"/><g fill="none" stroke="${fg}" stroke-width="2.4"><ellipse cx="32" cy="32" rx="17" ry="7"/><ellipse cx="32" cy="32" rx="17" ry="7" transform="rotate(60 32 32)"/><ellipse cx="32" cy="32" rx="17" ry="7" transform="rotate(120 32 32)"/></g>`;
const ghost = () =>
  `<path d="M20 50V30a12 12 0 0 1 24 0v20l-5-4-4 4-3-4-4 4-3-4z" fill="#fff"/><circle cx="27" cy="30" r="2.4" fill="#7c3aed"/><circle cx="37" cy="30" r="2.4" fill="#7c3aed"/>`;

// slug -> [bg1, bg2, innerSVG]
const SPEC = {
  // crypto
  "bnb": ["#f8d365", "#f0b90b", diamond()],
  "xrp": ["#4b5563", "#23292f", coin("#fff", "X", 17)],
  "solana": ["#9945ff", "#14f195", solana()],
  "cardano": ["#0033ad", "#3468d1", `<circle cx="32" cy="32" r="5" fill="#fff"/><g fill="#fff"><circle cx="32" cy="18" r="2.6"/><circle cx="32" cy="46" r="2.6"/><circle cx="18" cy="32" r="2.6"/><circle cx="46" cy="32" r="2.6"/><circle cx="22" cy="22" r="2.2"/><circle cx="42" cy="22" r="2.2"/><circle cx="22" cy="42" r="2.2"/><circle cx="42" cy="42" r="2.2"/></g>`],
  "dogecoin": ["#d3b755", "#c2a633", coin("#fff", "Ð", 17)],
  "tron": ["#eb0029", "#b91c1c", `<path d="M18 14l30 8-14 6 2 20-10-16-10 4z" fill="#fff"/>`],
  "polkadot": ["#e6007a", "#c2185b", `<ellipse cx="32" cy="32" rx="10" ry="16" fill="#fff"/>`],
  "chainlink": ["#2a5ada", "#1e40af", `<path d="M32 12l16 10v20L32 52 16 42V22z" fill="none" stroke="#fff" stroke-width="4"/><path d="M32 22l8 5v10l-8 5-8-5V27z" fill="#fff" opacity="0.5"/>`],
  "litecoin": ["#345d9d", "#26436e", coin("#fff", "Ł", 17)],
  "avalanche": ["#e84142", "#c62828", `<path d="M14 48L32 16l6 10-8 14h20z" fill="#fff"/>`],
  "shiba-inu": ["#ffa409", "#f57c00", coin("#fff", "S", 17)],
  "toncoin": ["#0098ea", "#0277bd", `<path d="M14 16h36l-18 30z" fill="#fff"/><path d="M32 24v14" stroke="#0098ea" stroke-width="4"/>`],
  "bitcoin-cash": ["#8dc351", "#689f38", coin("#fff", "B", 17)],
  "stellar": ["#3b4a6b", "#1f2937", `<path d="M32 12l4 12 12 1-9 8 3 12-10-7-10 7 3-12-9-8 12-1z" fill="#fff"/>`],
  "cosmos": ["#5061c5", "#2e3148", atom()],
  "ethereum-classic": ["#34fa99", "#0da86a", coin("#0b3d2e", "Ξ", 16)],
  "monero": ["#ff6600", "#e65100", `<path d="M14 44V24l9 9 9-12 9 12 9-9v20h-9V34l-9 10-9-10v10z" fill="#fff"/>`],
  "near-protocol": ["#111827", "#000000", T("N", 26, 42)],
  "uniswap": ["#ff007a", "#d6006d", coin("#fff", "U", 17)],
  "internet-computer": ["#3b00b9", "#29abe2", infinity("#fff")],
  "aptos": ["#0f766e", "#134e4a", T("A", 26, 42)],
  "filecoin": ["#0090ff", "#0066cc", coin("#fff", "f", 18)],
  "hedera": ["#222222", "#000000", T("H", 26, 42)],
  "vechain": ["#15bdff", "#0284c7", `<path d="M14 16l18 34L50 16H38L32 30 26 16z" fill="#fff"/>`],
  "algorand": ["#111827", "#000000", `<path d="M32 12l14 40h-9l-3-9H24l-3 9h-9zm0 14l-4 11h8z" fill="#fff"/>`],
  "aave": ["#b6509e", "#2ebac6", ghost()],
  "arbitrum": ["#213147", "#28a0f0", `<path d="M32 12l16 28H16z" fill="#fff" opacity="0.92"/><path d="M32 24l8 14H24z" fill="#213147"/>`],
  "optimism": ["#ff0420", "#cc0318", T("OP", 15, 39)],
  "injective": ["#00b4d8", "#0077b6", `<path d="M32 10a22 22 0 1 1-16 38L32 32z" fill="#fff"/>`],
  "sui": ["#6fbcf0", "#4da2ff", drop("#fff")],
  "pepe": ["#3d8130", "#2e7d32", frog()],
  "cronos": ["#002d74", "#001a45", `<path d="M32 12l14 8v24l-14 8-14-8V20z" fill="none" stroke="#fff" stroke-width="4"/><circle cx="32" cy="32" r="5" fill="#fff"/>`],
  "thorchain": ["#00ffaa", "#00cc88", `<text x="32" y="42" font-family="Arial" font-size="24" font-weight="700" fill="#063">R</text><path d="M18 48c8-4 20-4 28 0" stroke="#063" stroke-width="3" fill="none" stroke-linecap="round"/>`],
  "the-sandbox": ["#04adef", "#0288d1", `<rect x="16" y="16" width="32" height="32" rx="4" fill="#fff"/><rect x="24" y="24" width="7" height="7" fill="#04adef"/><rect x="34" y="24" width="7" height="7" fill="#04adef" opacity="0.6"/><rect x="24" y="34" width="7" height="7" fill="#04adef" opacity="0.6"/><rect x="34" y="34" width="7" height="7" fill="#04adef"/>`],
  "decentraland": ["#ff2d55", "#d81b60", `<path d="M12 50L32 14l20 36z" fill="#fff"/><circle cx="32" cy="38" r="6" fill="#ff2d55"/>`],
  "the-graph": ["#6f4cff", "#4a2fb5", `<circle cx="32" cy="32" r="16" fill="none" stroke="#fff" stroke-width="4"/><circle cx="48" cy="32" r="4" fill="#fff"/><circle cx="32" cy="16" r="3" fill="#fff" opacity="0.7"/>`],
  "multiversx": ["#111827", "#000000", T("e", 28, 43)],
  // energy
  "brent-oil": ["#1e3a8a", "#172554", barrel("#f59e0b")],
  "wti-oil": ["#0f766e", "#134e4a", barrel("#f59e0b")],
  // industrial
  "steel-hrc": ["#64748b", "#334155", coil()],
  "rubber": ["#374151", "#111827", tire()],
  "urea": ["#a16207", "#713f12", sack("UREA")],
  "dap": ["#4d7c0f", "#365314", sack("DAP")],
  "potash": ["#be185d", "#831843", crystals()],
  "phosphate-rock": ["#78716c", "#44403c", rock()],
  "plywood": ["#b45309", "#92400e", planks()],
  "sawnwood": ["#92400e", "#78350f", `<circle cx="24" cy="32" r="13" fill="#fff"/><circle cx="24" cy="32" r="8" fill="none" stroke="#b45309" stroke-width="2.5"/><circle cx="24" cy="32" r="3.5" fill="#b45309"/><rect x="36" y="26" width="16" height="12" rx="2" fill="#fff" opacity="0.8"/>`],
  // agri
  "oats": ["#d97706", "#b45309", stalk()],
  "orange-juice": ["#f97316", "#ea580c", glass()],
  "live-cattle": ["#b45309", "#92400e", cow()],
  "feeder-cattle": ["#78716c", "#57534e", cow()],
  "lean-hogs": ["#f472b6", "#db2777", pig()],
  "soybean-oil": ["#65a30d", "#3f6212", bottle()],
  "soybean-meal": ["#84cc16", "#4d7c0f", sack("SOY")],
  "coconut-oil": ["#0d9488", "#115e59", coconut()],
  "sunflower-oil": ["#eab308", "#a16207", flower()],
  "rapeseed-oil": ["#facc15", "#ca8a04", flower("#fef08a")],
  "beef": ["#dc2626", "#991b1b", steak()],
  "chicken": ["#f59e0b", "#d97706", chicken()],
  "banana": ["#eab308", "#a16207", banana()],
  "orange": ["#f97316", "#c2410c", fruit()],
  "fish-meal": ["#0284c7", "#075985", fish()],
  // index
  "sp500": ["#1e40af", "#172554", bars("S&P 500")],
  "nasdaq": ["#0ea5e9", "#075985", bars("NASDAQ")],
  "dow-jones": ["#1d4ed8", "#1e3a8a", bars("DOW")],
  "ftse-100": ["#7c3aed", "#4c1d95", bars("FTSE")],
  "dax": ["#111827", "#374151", bars("DAX")],
  "cac-40": ["#2563eb", "#1e40af", bars("CAC 40")],
  "nikkei-225": ["#dc2626", "#7f1d1d", bars("NIKKEI")],
  "hang-seng": ["#e11d48", "#881337", bars("HSI")],
  "shanghai": ["#b91c1c", "#7f1d1d", bars("SSE")],
  "nifty-50": ["#ea580c", "#7c2d12", bars("NIFTY")],
  "sensex": ["#c2410c", "#431407", bars("SENSEX")],
  "egx30": ["#a16207", "#713f12", bars("EGX 30")],
  "tasi": ["#047857", "#064e3b", bars("TASI")],
  "bist-100": ["#e11d48", "#9f1239", bars("BIST")],
  "bovespa": ["#16a34a", "#14532d", bars("IBOV")],
  "asx-200": ["#0369a1", "#082f49", bars("ASX")],
  "tsx": ["#b91c1c", "#450a0a", bars("TSX")],
  "kospi": ["#1e3a8a", "#172554", bars("KOSPI")],
  "euro-stoxx-50": ["#1d4ed8", "#172554", bars("STOXX")],
  // stocks (monograms / marks)
  "apple": ["#374151", "#111827", appleFruit()],
  "microsoft": ["#1f2937", "#111827", window4()],
  "nvidia": ["#65a30d", "#3f6212", T("N", 27, 43)],
  "alphabet": ["#2563eb", "#1e40af", T("G", 27, 43)],
  "amazon": ["#374151", "#111827", smile()],
  "meta": ["#0082fb", "#0064d1", infinity()],
  "tesla": ["#cc0000", "#7f1d1d", T("T", 27, 43)],
  "berkshire-hathaway": ["#1e3a8a", "#172554", T("B", 27, 43)],
  "jpmorgan": ["#0f2a4a", "#081c33", T("JPM", 14, 39)],
  "visa": ["#1a1f71", "#0d1142", `<text x="32" y="41" font-family="Arial" font-size="19" font-weight="700" font-style="italic" fill="#fff" text-anchor="middle">V</text>`],
  "exxonmobil": ["#d22630", "#8f1620", T("XOM", 13, 39)],
  "saudi-aramco": ["#047857", "#065f46", flame()],
  "al-rajhi-bank": ["#0e7490", "#155e75", T("RJ", 17, 40)],
  "cib-egypt": ["#00579f", "#003a6b", T("CIB", 15, 40)],
  "garanti-bbva": ["#16a34a", "#166534", T("G", 27, 43)],
  "toyota": ["#eb0a1e", "#991b1b", `<ellipse cx="32" cy="32" rx="17" ry="12" fill="none" stroke="#fff" stroke-width="3.5"/><ellipse cx="32" cy="32" rx="6" ry="10" fill="none" stroke="#fff" stroke-width="3"/>`],
  "samsung-electronics": ["#1428a0", "#0a1a6b", `<ellipse cx="32" cy="32" rx="21" ry="12" fill="#fff" transform="rotate(-12 32 32)"/><text x="32" y="37" font-family="Arial" font-size="10.5" font-weight="700" fill="#1428a0" text-anchor="middle" transform="rotate(-12 32 32)">SAMSUNG</text>`],
  "tencent": ["#0052d9", "#003a9e", T("T", 27, 43)],
  "alibaba": ["#ff6a00", "#cc5500", T("a", 28, 43)],
  "tsmc": ["#d22630", "#8f1620", T("T", 27, 43)],
  "reliance-industries": ["#b45309", "#92400e", flame("#fde68a")],
  "asml": ["#00539f", "#003a6b", T("A", 27, 43)],
  "sap": ["#0070d2", "#004a8f", T("SAP", 14, 39)],
  "nestle": ["#2563eb", "#1e3a8a", T("N", 27, 43)],
  "lvmh": ["#111827", "#000000", T("LV", 18, 40)],
  "novo-nordisk": ["#005eb8", "#003a70", T("N", 27, 43)],
  "petrobras": ["#008542", "#005c2e", T("BR", 17, 40)],
  "vale": ["#007a33", "#14532d", `<path d="M16 16l16 34L48 16H37L32 30 27 16z" fill="#facc15"/>`],
  // forex pairs
  "eur-usd": ["#2563eb", "#1e3a8a", pair("€", "$")],
  "gbp-usd": ["#7c3aed", "#4c1d95", pair("£", "$")],
  "usd-jpy": ["#dc2626", "#7f1d1d", pair("$", "¥")],
  "usd-chf": ["#b91c1c", "#7f1d1d", pair("$", "F")],
  "aud-usd": ["#0369a1", "#082f49", pair("A$", "$")],
  "usd-cad": ["#b91c1c", "#7f1d1d", pair("$", "C$")],
  "nzd-usd": ["#111827", "#374151", pair("N$", "$")],
  "usd-cny": ["#dc2626", "#991b1b", pair("$", "¥")],
  "usd-inr": ["#ea580c", "#7c2d12", pair("$", "₹")],
  "usd-try": ["#e11d48", "#881337", pair("$", "₺")],
  "usd-egp": ["#a16207", "#713f12", pair("$", "E£")],
  "usd-sar": ["#047857", "#064e3b", pair("$", "SR")],
  "eur-gbp": ["#2563eb", "#1e3a8a", pair("€", "£")],
  "eur-jpy": ["#2563eb", "#1e40af", pair("€", "¥")],
  "dollar-index": ["#065f46", "#022c22", `<circle cx="32" cy="30" r="15" fill="#fff"/>${T("$", 17, 36, "#065f46")}<polyline points="16,52 26,47 36,50 50,42" fill="none" stroke="#4ade80" stroke-width="3" stroke-linecap="round"/>`],
};

// Validate: every SPEC slug exists in the catalog, and every catalog asset
// is covered by icons3d artwork or a SPEC cell. SPEC colours land inside SVG
// attributes, so they must be plain hex; inner markup must stay inert.
const COLOR_RE = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;
for (const [slug, spec] of Object.entries(SPEC)) {
  if (!KIND_OF.has(slug)) fail(`SPEC slug not in catalog: ${slug}`);
  if (!Array.isArray(spec) || spec.length !== 3 || !COLOR_RE.test(spec[0] ?? "") ||
      !COLOR_RE.test(spec[1] ?? "") || typeof spec[2] !== "string" ||
      spec[2].length === 0 || spec[2].length > 20000 ||
      /<script|<foreignObject|\son\w+\s*=|javascript:/i.test(spec[2]))
    fail(`SPEC entry malformed: ${slug}`);
}
// Artwork counts only as a regular lowercase <slug>.webp|png file: a
// directory or symlink with an artwork name, a foreign file, or the same
// slug in both extensions must not mark an asset covered or ship silently.
const icons3dDir = path.join(pub, "..", "icons3d");
let icons3dStat;
try { icons3dStat = fs.lstatSync(icons3dDir); } catch { fail("icons3d directory is missing"); }
if (!icons3dStat.isDirectory()) fail("icons3d is not a directory");
const d3 = new Set();
for (const name of fs.readdirSync(icons3dDir)) {
  if (name === ".gitkeep") continue;
  const m = /^([a-z0-9]+(?:-[a-z0-9]+)*)\.(?:webp|png)$/.exec(name);
  if (!m) fail(`foreign file in icons3d: ${name}`);
  if (!fs.lstatSync(path.join(icons3dDir, name)).isFile())
    fail(`icons3d entry is not a regular file: ${name}`);
  if (d3.has(m[1])) fail(`duplicate icons3d artwork slug: ${m[1]}`);
  d3.add(m[1]);
}
const uncovered = CATALOG.filter((a) => !d3.has(a.slug) && !Object.hasOwn(SPEC, a.slug)).map((a) => a.slug);
if (uncovered.length) fail(`assets with no icon: ${uncovered.join(", ")}`);

// Build every output in memory and pre-validate every target before writing
// anything, so a failure cannot leave sprites and the map inconsistent, a
// stale sprite for a vanished kind shipping, or a symlinked output followed.
const byKind = Object.create(null);
for (const [slug, spec] of Object.entries(SPEC)) (byKind[KIND_OF.get(slug)] ??= []).push([slug, spec]);
const map = {};
const outputs = [];
for (const [kind, entries] of Object.entries(byKind)) {
  entries.sort(([a], [b]) => a.localeCompare(b));
  const cells = entries.map(([slug, [c1, c2, inner]], i) => {
    map[slug] = [kind, i, entries.length];
    return `<g transform="translate(0 ${i * 64})">${cell(`g${i}`, c1, c2, inner)}</g>`;
  });
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 ${entries.length * 64}" width="64" height="${entries.length * 64}">${cells.join("")}</svg>\n`;
  outputs.push([path.join(pub, `sprite-${kind}.svg`), svg]);
}
const mapTs = `// Generated by scripts/gen-icons.mjs — slug -> [kind, cell index, cell count] in /icons-vec/sprite-<kind>.svg.\nexport const ICON_SPRITE: Record<string, [string, number, number]> = ${JSON.stringify(map, null, 0)};\n`;
outputs.push([path.join(webRoot, "src", "lib", "icon-map.ts"), mapTs]);

let pubStat = null;
try { pubStat = fs.lstatSync(pub); } catch { /* created below */ }
if (pubStat && !pubStat.isDirectory()) fail("icons-vec is not a directory");
const wanted = new Set(outputs.map(([p]) => path.basename(p)));
const stale = [];
if (pubStat) {
  for (const name of fs.readdirSync(pub)) {
    if (!/^sprite-[a-z0-9-]+\.svg$/.test(name) || wanted.has(name)) continue;
    if (!fs.lstatSync(path.join(pub, name)).isFile()) fail(`stale sprite is not a regular file: ${name}`);
    stale.push(path.join(pub, name));
  }
}
for (const [target] of outputs) {
  let st = null;
  try { st = fs.lstatSync(target); } catch { /* new file */ }
  if (st && !st.isFile()) fail(`output is not a regular file: ${path.basename(target)}`);
}
if (!pubStat) fs.mkdirSync(pub, { recursive: true });
for (const [target, content] of outputs) {
  const tmp = `${target}.tmp`;
  try {
    fs.writeFileSync(tmp, content);
    fs.renameSync(tmp, target);
  } catch {
    try { fs.unlinkSync(tmp); } catch { /* already gone */ }
    fail(`could not write ${path.basename(target)}`);
  }
}
for (const p of stale) fs.unlinkSync(p);
console.log(`sprites: ${outputs.length - 1} files, cells: ${Object.keys(map).length}, uncovered assets: 0`);
