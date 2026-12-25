// check-ka-staged-noindex sitemap-count contract (2026-12-25).
// World build from main 87971de6 failed only this guard:
// sitemap-langs totalUrls 7,673 != raw sitemap <loc> count 7,677.
// The 4 extra <loc>s were not pages: they are the sitemap.xml
// index's own entries naming the chunk children
// (/sitemap-1.xml … /sitemap-4.xml, SITEMAP_CHUNKS = 4), which the
// census had lumped in with urlset page <loc>s. totalUrls was the
// truthful page count; inflating the generator by 4 would have made
// it count sitemap files as pages. The guard now classifies index
// <loc>s separately and pins them exactly (names, order, files on
// disk), while totalUrls must still equal the page-<loc> count
// exactly — no tolerance. This test builds a synthetic world dist
// and proves the positive case plus the strict negatives.
// Run: node web/scripts/check-ka-staged-noindex.test.mjs
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const guardSrc = fs.readFileSync(path.join(here, "check-ka-staged-noindex.mjs"), "utf8");

let fails = 0;
const check = (name, ok, extra = "") => {
  console.log(`${ok ? "OK  " : "FAIL"} ${name}${ok ? "" : ` ${extra}`}`);
  if (!ok) fails++;
};

// Synthetic web/ tree: the guard copy plus stub sources carrying the
// exact pins it reads (flag, wiring needles, SITEMAP_CHUNKS).
function makeWeb(root) {
  const web = path.join(root, "web");
  const put = (rel, text) => {
    const f = path.join(web, rel);
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, text);
  };
  put("scripts/check-ka-staged-noindex.mjs", guardSrc);
  put("src/lib/paths.ts",
    "export const KA_STAGED_NOINDEX = true;\nconst x = isStagedNoindex(l, country.code, slug);\n");
  put("src/lib/sitemap-chunks.ts", "export const SITEMAP_CHUNKS = 4;\n");
  put("src/layouts/Base.astro", "isStagedNoindexPath(path) isStagedNoindexAlternate(a.hreflang, a.href)\n");
  put("src/pages/sitemap-[lang].xml.ts",
    "isStagedNoindex(lang, c.code) !isKaStagedCountry(l, c.code) !isKaStagedCountry(l, cc)\n");
  put("src/pages/sitemap-langs.json.ts", "isStagedNoindex(lang, c.code)\n");
  return web;
}

// Synthetic world dist: ka remainder in range (Georgia + 46 cities +
// global/editorial filler), 46 en cities, index naming 4 chunks.
function makeDist(root, { totalDelta = 0, indexLocs = [1, 2, 3, 4], dropChunk = 0 } = {}) {
  const dist = path.join(root, "dist");
  fs.mkdirSync(dist, { recursive: true });
  const host = "https://world.radarprice.org";
  const ka = ["/ka/ge/gold/", "/ka/p/", "/ka/crypto/"];
  for (let i = 0; i < 46; i++) ka.push(`/ka/eg/cities/city-${i}/`);
  for (let i = 0; i < 120; i++) ka.push(`/ka/ge/asset-${i}/`);
  const en = [];
  for (let i = 0; i < 46; i++) en.push(`/en/eg/cities/city-${i}/`);
  const pages = [...ka, ...en];
  const per = Math.ceil(pages.length / 4);
  for (let n = 1; n <= 4; n++) {
    if (n === dropChunk) continue;
    const slice = pages.slice((n - 1) * per, n * per);
    fs.writeFileSync(path.join(dist, `sitemap-${n}.xml`),
      `<?xml version="1.0"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${slice.map((p) => `<url><loc>${host}${p}</loc></url>`).join("")}</urlset>`);
  }
  fs.writeFileSync(path.join(dist, "sitemap.xml"),
    `<?xml version="1.0"?><sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${indexLocs.map((n) => `<sitemap><loc>${host}/sitemap-${n}.xml</loc></sitemap>`).join("")}</sitemapindex>`);
  fs.writeFileSync(path.join(dist, "sitemap-langs.json"),
    JSON.stringify({ totalUrls: pages.length + totalDelta, languages: { ka: { total: ka.length } } }));
  const page = (url, html) => {
    const f = path.join(dist, url, "index.html");
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, html);
  };
  page("/ka/eg/gold/", `<meta name="robots" content="noindex,follow"><link rel="canonical" href="${host}/ka/eg/gold/">`);
  page("/ka/ge/gold/", "<html></html>");
  page("/ka/p/", "<html></html>");
  page("/ka/crypto/", "<html></html>");
  page(ka[3], "<html></html>"); // first ka city loc
  return dist;
}

function run(opts) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "ka-sitemap-count-"));
  try {
    const web = makeWeb(root);
    const dist = makeDist(root, opts);
    const r = spawnSync(process.execPath,
      [path.join(web, "scripts/check-ka-staged-noindex.mjs"), dist],
      { encoding: "utf8" });
    return { status: r.status, out: `${r.stdout}${r.stderr}` };
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
}

const pos = run({});
check("index chunk <loc>s classified, totalUrls == page <loc>s passes",
  pos.status === 0 && pos.out.includes("+4 index chunk files"), pos.out);

const inflated = run({ totalDelta: 4 });
check("totalUrls inflated by the 4 index entries still fails (generator must not count chunk files)",
  inflated.status === 1 && inflated.out.includes("totalUrls"), inflated.out);

const short = run({ totalDelta: -1 });
check("totalUrls one short of page <loc>s still fails (no tolerance)",
  short.status === 1 && short.out.includes("totalUrls"), short.out);

const missingIndexEntry = run({ indexLocs: [1, 2, 3] });
check("index naming only 3 of 4 chunks fails",
  missingIndexEntry.status === 1 && missingIndexEntry.out.includes("index <loc>s"), missingIndexEntry.out);

const extraIndexEntry = run({ indexLocs: [1, 2, 3, 4, 5] });
check("index naming an extra chunk fails",
  extraIndexEntry.status === 1 && extraIndexEntry.out.includes("index <loc>s"), extraIndexEntry.out);

const missingChunkFile = run({ dropChunk: 4 });
check("chunk named by index but missing from dist fails",
  missingChunkFile.status === 1 && missingChunkFile.out.includes("missing from dist"), missingChunkFile.out);

if (fails) {
  console.error(`check-ka-staged-noindex.test: ${fails} FAIL`);
  process.exit(1);
}
console.log("check-ka-staged-noindex.test OK");
