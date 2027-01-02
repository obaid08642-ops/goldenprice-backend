// Regression contract for the 2027-01-02 check-a11y speed work
// (regex caching, style dedupe/strip, single tag pass, merged
// partners/locale/BCP pins, shard merge): the guard must still pass
// a clean synthetic dist and still fail every defect class below.
// Synthetic dists are tiny, so they exercise the inline census; the
// shard merge is exercised separately by forcing A11Y_SHARD_* state
// comparison against the inline verdict on the same dist via the
// full-dist run recorded in the PR. Run: node web/scripts/a11y-guard-speed.test.mjs
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const WEB = join(dirname(fileURLToPath(import.meta.url)), "..");
const GUARD = join(WEB, "scripts", "check-a11y.mjs");
let fails = 0;
const pin = (name, ok, extra = "") => { if (!ok) { console.error("FAIL", name, extra); fails++; } };

const ld = (nodes) => `<script type="application/ld+json">${JSON.stringify(nodes)}</script>`;
const page = ({ lang, title, canon, head = "", body = "" }) =>
  `<!doctype html><html lang="${lang}"><head><meta charset="utf-8">` +
  `<meta name="viewport" content="width=device-width, initial-scale=1">` +
  `<meta name="description" content="${title} description">` +
  `<title>${title}</title><link rel="canonical" href="${canon}">${head}</head>` +
  `<body><h1>${title}</h1>${body}</body></html>`;
const webPage = (name, canon, inLanguage) =>
  ({ "@type": "WebPage", name, description: `${name} description`, url: canon, inLanguage });

function buildDist(mutate) {
  const dist = mkdtempSync(join(tmpdir(), "a11y-guard-"));
  const put = (rel, html) => {
    mkdirSync(join(dist, dirname(rel)), { recursive: true });
    writeFileSync(join(dist, rel), html);
  };
  const O = "https://radarprice.org";
  put("404.html", page({
    lang: "en", title: "Not found", canon: `${O}/404.html`,
    head: `<style>.skip{min-height:48px}.lg{min-height:48px}.nav a{min-height:48px}.cta{min-height:48px}.links a{min-height:48px}</style>`,
    body: `<a href="${O}/en/eg/">Home</a>`,
  }));
  put("assets.css", "[hidden]{display:none!important}\n.x[aria-hidden]{opacity:0}\n");
  put("en/partners/index.html", page({
    lang: "en", title: "Partners – Radar Price", canon: `${O}/en/partners/`,
    head: ld([
      webPage("Partners", `${O}/en/partners/`, "en"),
      { "@type": "BreadcrumbList", itemListElement: [
        { "@type": "ListItem", position: 1, name: "Egypt", item: `${O}/en/eg/` },
        { "@type": "ListItem", position: 2, name: "Partners", item: `${O}/en/partners/` },
      ] },
    ]),
  }));
  const fam = (rel, lang, canon, nodes, extra = {}) => put(rel, page({
    lang, title: extra.title || "Gold", canon, head: ld(nodes) + (extra.head || ""), body: extra.body || "",
  }));
  fam("en/eg/coins/index.html", "en-EG", `${O}/en/eg/coins/`, [
    webPage("Coins", `${O}/en/eg/coins/`, "en-EG"),
    { "@type": "FAQPage", inLanguage: "en-EG" },
  ], { title: "Coins" });
  fam("en/eg/costs/index.html", "en-EG", `${O}/en/eg/costs/`, [
    webPage("Costs", `${O}/en/eg/costs/`, "en-EG"),
    { "@type": "Dataset", inLanguage: "en-EG" },
    { "@type": "FAQPage", inLanguage: "en-EG" },
  ], { title: "Costs" });
  fam("en/p/index.html", "en", `${O}/en/p/`, [webPage("Prices", `${O}/en/p/`, "en")], { title: "Prices" });
  fam("en/eg/index.html", "en-EG", `${O}/en/eg/`, [webPage("Egypt", `${O}/en/eg/`, "en-EG")], {
    title: "Egypt",
    head: `<link rel="alternate" hreflang="zh-Hant-HK" href="${O}/zh-tw/hk/">`,
    body: `<button type="button">Refresh</button><a href="${O}/en/eg/gold/">Gold</a>` +
      `<label for="q">Search</label><input id="q" type="text">` +
      `<div aria-hidden="true"><a href="${O}/en/eg/" tabindex="-1">hidden</a></div>`,
  });
  fam("en/eg/gold/index.html", "en-EG", `${O}/en/eg/gold/`, [webPage("Gold", `${O}/en/eg/gold/`, "en-EG")]);
  fam("en/p/gold/index.html", "en", `${O}/en/p/gold/`, [webPage("Gold tail", `${O}/en/p/gold/`, "en")], { title: "Gold tail" });
  if (mutate) mutate(dist, put);
  return dist;
}

function runGuard(dist, env = {}) {
  const r = spawnSync(process.execPath, [GUARD, dist], { cwd: WEB, encoding: "utf8", env: { ...process.env, ...env } });
  return { code: r.status, out: (r.stdout || "") + (r.stderr || "") };
}

// Clean dist passes, every pin exercised.
{
  const dist = buildDist();
  const { code, out } = runGuard(dist);
  pin("clean synthetic dist passes", code === 0, out);
  pin("partners pin exercised", out.includes("partners JSON-LD pin exercised on 1 page(s)"), out);
  pin("locale pin exercised", /coins=1 costs=1 .*p-index=1 country-home=1 country-asset=1 tail=1/.test(out), out);
  pin("bcp pin exercised", out.includes("zh-Hant-<CC> alternates=1"), out);
  rmSync(dist, { recursive: true, force: true });
}

// Each defect class still fails with its signature.
const defects = [
  ["unnamed button", `<button type="button"></button>`, "button with no accessible name"],
  ["unnamed link", `<a href="https://radarprice.org/en/eg/"></a>`, "link with no accessible name"],
  ["unlabelled field", `<input type="text">`, "field with no label"],
  ["duplicate id", `<p id="x">a</p><p id="x">b</p>`, "#x — duplicate id"],
  ["focusable in aria-hidden", `<div aria-hidden="true"><a href="https://radarprice.org/en/eg/">x</a></div>`, "focusable inside aria-hidden"],
  ["positive tabindex", `<p tabindex="3">x</p>`, "positive tabindex"],
  ["img unsized/no alt/no decoding", `<img src="/x.png">`, "img without width+height"],
  ["aria-expanded without controls", `<button type="button" aria-expanded="false">x</button>`, "aria-expanded without aria-controls"],
  ["invalid aria token", `<button type="button" aria-expanded="yes" aria-controls="q">x</button>`, "is not a valid token"],
  ["dangling aria-controls", `<button type="button" aria-expanded="false" aria-controls="nope">x</button>`, "aria-controls target #nope does not exist"],
  ["empty heading", `<h2></h2>`, "h2 — empty heading"],
  ["javascript href", `<a href="javascript:void(0)">x</a>`, "javascript: href"],
  ["target blank no noopener", `<a href="https://example.com" target="_blank">x</a>`, "target=_blank without rel=noopener"],
  ["svg not hidden/named", `<svg viewBox="0 0 1 1"></svg>`, "svg neither aria-hidden nor named role=img"],
  ["autofocus", `<input type="text" aria-label="q" autofocus>`, "autofocus steals focus"],
  ["invalid hreflang", `<link rel="alternate" hreflang="zh-tw-HK" href="https://radarprice.org/zh-tw/hk/">`, "invalid BCP 47 language tag"],
];
for (const [name, body, sig] of defects) {
  const dist = buildDist((d, put) => put("en/eg/gold/index.html", page({
    lang: "en-EG", title: "Gold", canon: "https://radarprice.org/en/eg/gold/",
    head: ld([webPage("Gold", "https://radarprice.org/en/eg/gold/", "en-EG")]), body,
  })));
  const { code, out } = runGuard(dist);
  pin(`defect fails: ${name}`, code === 1 && out.includes(sig), out);
  rmSync(dist, { recursive: true, force: true });
}

// Dead CSS aria selector still fails; live one passes (clean case above).
{
  const dist = buildDist((d, put) => put("dead.css", ".y[aria-selected]{color:red}\n"));
  const { code, out } = runGuard(dist);
  pin("dead aria css selector fails", code === 1 && out.includes("[aria-selected] state selector"), out);
  rmSync(dist, { recursive: true, force: true });
}

// Wrong inLanguage still fails the locale pin.
{
  const dist = buildDist((d, put) => put("en/eg/coins/index.html", page({
    lang: "en-EG", title: "Coins", canon: "https://radarprice.org/en/eg/coins/",
    head: ld([webPage("Coins", "https://radarprice.org/en/eg/coins/", "en"),
              { "@type": "FAQPage", inLanguage: "en-EG" }]),
  })));
  const { code, out } = runGuard(dist);
  pin("wrong inLanguage fails", code === 1 && out.includes('coins WebPage inLanguage "en"'), out);
  rmSync(dist, { recursive: true, force: true });
}

if (fails) process.exit(1);
console.log(`a11y-guard-speed: OK (${4 + defects.length + 2} pins)`);
