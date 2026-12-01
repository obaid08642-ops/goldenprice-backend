// Daily market brief, computed only from our own price data: headline levels with their
// last daily change, the biggest movers across the whole catalogue, and gold's distance
// below its one-year high. No editorial text is invented here — the web layer renders
// these facts with dictionary templates in each language. One build walks the catalogue's
// daily history once; server.js caches the result for 30 minutes.
const HEADLINE = ["GOLD", "SILVER", "PLAT", "COPPER", "BRENT", "WTI", "BTC", "ETH"];
const pct = (a, b) => (a == null || b == null || !b) ? null : Math.round(((a - b) / b) * 10000) / 100;
const byDate = (rows) => rows.slice().sort((a, b) => (a.date > b.date ? 1 : a.date < b.date ? -1 : 0));

export async function buildBrief({ getOverview, dailyHistory, catalog, bySym }) {
  const ov = await getOverview();
  const hist = async (sym, days) => { try { return byDate((await dailyHistory(sym, days)) || []); } catch { return []; } };
  const lastChange = async (sym) => {
    const rows = await hist(sym, 10);
    if (rows.length < 2) return null;
    const last = rows[rows.length - 1], prev = rows[rows.length - 2];
    return { price: last.value, changePct: pct(last.value, prev.value), date: last.date };
  };
  const levels = [];
  for (const sym of HEADLINE) {
    if (!bySym[sym]) continue;
    const c = await lastChange(sym);
    levels.push({ sym, name: bySym[sym].name, price: c?.price ?? ov.items?.[sym]?.price ?? null, changePct: c?.changePct ?? null, date: c?.date ?? null });
  }
  const moves = [];
  for (const c of catalog) {
    const r = await lastChange(c.sym);
    if (r && r.changePct != null) moves.push({ sym: c.sym, name: c.name, kind: c.kind, price: r.price, changePct: r.changePct });
  }
  moves.sort((a, b) => b.changePct - a.changePct);
  const gainers = moves.filter((m) => m.changePct > 0).slice(0, 5);
  const losers = moves.filter((m) => m.changePct < 0).slice(-5).reverse();
  const goldRows = await hist("GOLD", 370);
  let goldHigh = null;
  if (goldRows.length > 30) {
    const high = Math.max(...goldRows.map((r) => r.value));
    const last = goldRows[goldRows.length - 1].value;
    goldHigh = { high1y: high, price: last, belowPct: pct(last, high) };
  }
  return { asOf: ov.updated || null, levels, gainers, losers, goldHigh };
}
