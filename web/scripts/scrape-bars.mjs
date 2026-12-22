// Dealer bar-price scraper. Usage: node scripts/scrape-bars.mjs <url> [...]  (prints candidate bar rows: weight + prices)
// Pure extraction only: no numbers are invented. A row counts when a cell holds a weight (g/oz/tola/baht...) and >=1 other numeric cells.
// 152: chromium is loaded lazily (CLI only) so the pure bars() extractor is
// importable/testable without playwright installed; malformed rows/cells no
// longer throw, signed/percent/weight cells are never read as prices, and
// row/cell/price counts are bounded. Normal dealer rows parse identically.
import { createRequire } from "node:module";
const W = /^\s*(\d{1,4}(?:[.,]\d{1,3})?)\s*(?:x\s*)?(g|gr|gm|gram|grams|grm|г|гр|грам|грамм|граммов|غ|جرام|غرام|oz|ozt|унц\w*|tola|तोला|baht|บาท|chỉ|lượng|lang)\b/i;
const MAX_ROWS = 2000, MAX_CELLS = 32, MAX_PRICES = 16, MAX_GRAMS = 5000, MAX_PRICE = 1e12;
const toNum = (s) => { let t = String(s).replace(/[\s  ]/g, "");
  // A signed or percent cell is not a price: "-500" must not become +500
  // and "5%" must not become a 5-unit price.
  if (/^-/.test(t) || t.includes("%")) return null;
  const m = t.match(/\d[\d.,]*/); if (!m) return null; t = m[0];
  if (/,\d{1,2}$/.test(t) && /\./.test(t)) t = t.replace(/\./g, "").replace(",", "."); else if (/,\d{1,2}$/.test(t)) t = t.replace(",", "."); else t = t.replace(/,/g, "");
  const v = Number(t); return Number.isFinite(v) && v > 0 && v <= MAX_PRICE ? v : null; };
export async function extract(page) {
  return page.evaluate(() => [...document.querySelectorAll("tr")].slice(0, 2000).map((tr) => [...tr.children].slice(0, 32).map((c) => c.innerText.trim().replace(/\s+/g, " "))).filter((r) => r.length >= 2));
}
export function bars(rows) {
  const out = [], seen = new Set();
  if (!Array.isArray(rows)) return out;
  for (const r0 of rows.slice(0, MAX_ROWS)) {
    if (!Array.isArray(r0)) continue;
    const r = r0.slice(0, MAX_CELLS).map((c) => (typeof c === "string" ? c : (typeof c === "number" && Number.isFinite(c) ? String(c) : "")));
    const wi = r.findIndex((c) => W.test(c) && c.length < 25); if (wi < 0) continue;
    const m = r[wi].match(W); let g = Number(m[1].replace(",", ".")); const u = m[2].toLowerCase();
    if (/^oz|унц/.test(u)) g *= 31.1035; else if (/tola|तोला/.test(u)) g *= 11.6638; else if (/baht|บาท/.test(u)) g *= 15.244; else if (/chỉ/.test(u)) g *= 3.75; else if (/lượng|lang/.test(u)) g *= 37.5;
    if (!(g > 0) || g > MAX_GRAMS) continue;
    // A second weight cell ("20 g") is a weight, never a price of 20.
    const prices = r.filter((c, i) => i !== wi && !(W.test(c) && c.length < 25)).map(toNum).filter((v) => v && v > 0).slice(0, MAX_PRICES);
    if (!prices.length) continue;
    const row = { grams: +g.toFixed(4), prices, raw: r.join(" | ").slice(0, 120) };
    const key = row.grams + ":" + prices.join(",");
    if (seen.has(key)) continue;
    seen.add(key); out.push(row);
  }
  return out;
}
if (process.argv[1]?.endsWith("scrape-bars.mjs")) {
  const urls = process.argv.slice(2);
  const bad = (u) => { try { const x = new URL(u);
    const loop = ["localhost", "127.0.0.1", "::1"].includes(x.hostname);
    return !((x.protocol === "https:" || (loop && x.protocol === "http:")) && !x.username && !x.password);
  } catch { return true; } };
  if (!urls.length || urls.length > 20 || urls.some(bad)) {
    console.error("scrape-bars: usage: node scripts/scrape-bars.mjs <https-url> [...] (max 20, no credentials)");
    process.exit(1);
  }
  let chromium;
  try { ({ chromium } = createRequire(import.meta.url)(process.env.PW_PATH || "playwright")); }
  catch { console.error("scrape-bars: playwright not available (set PW_PATH)"); process.exit(1); }
  const proxy = process.env.HTTPS_PROXY || process.env.https_proxy;
  let b;
  try {
    b = await chromium.launch({ proxy: proxy ? { server: proxy } : undefined });
    const ctx = await b.newContext({ ignoreHTTPSErrors: true, userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36" });
    for (const u of urls) {
      const p = await ctx.newPage();
      try { const r = await p.goto(u, { waitUntil: "domcontentloaded", timeout: 40000 }); await p.waitForTimeout(3500);
        const rows = bars(await extract(p)); console.log(`${r?.status()} ${rows.length} rows ${u}`); for (const x of rows.slice(0, 4)) console.log("   ", x.grams, x.prices.join("/"), "::", x.raw);
      } catch (e) { console.log("ERR", u, String(e.message).split("\n")[0].slice(0, 80)); }
      finally { await p.close().catch(() => {}); }
    }
  } catch (e) { console.error("scrape-bars: " + String(e.message || e).split("\n")[0]); process.exitCode = 1; }
  finally { if (b) await b.close().catch(() => {}); }
}
