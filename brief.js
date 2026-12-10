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

// Weekly variant (Friday report): the same catalogue walk over a 7-day
// window instead of 1 day. dailyHistory(sym, 10) fetches ten calendar days
// of closes so weekends/holidays still leave an anchor: the anchor is the
// close closest to 7 days before the last close, and it must sit 6–10 days
// before it — an asset without both ends is excluded, never interpolated.
// Levels carry the week change, movers are the top 3 gainers/losers by
// week %, and goldWeek is gold's anchor-to-last close range with the
// current (overview) price's position in it. moverCount is how many
// assets had a computable week change; the caller skips the week below 5.
const dayMs = (d) => { const t = Date.parse(`${d}T00:00:00Z`); return Number.isFinite(t) ? t : null; };
export async function buildWeeklyBrief({ getOverview, dailyHistory, catalog, bySym }) {
  const ov = await getOverview();
  const hist = async (sym, days) => { try { return byDate((await dailyHistory(sym, days)) || []); } catch { return []; } };
  const weekChange = async (sym) => {
    const rows = (await hist(sym, 10)).filter((r) => r && r.value != null && Number.isFinite(Number(r.value)) && dayMs(r.date) != null);
    if (rows.length < 2) return null;
    const last = rows[rows.length - 1], lastMs = dayMs(last.date);
    let anchor = null, anchorGap = null;
    for (const r of rows.slice(0, -1)) {
      const gap = Math.round((lastMs - dayMs(r.date)) / 86400000);
      if (gap < 6 || gap > 10) continue;
      if (anchor == null || Math.abs(gap - 7) < Math.abs(anchorGap - 7)) { anchor = r; anchorGap = gap; }
    }
    if (!anchor) return null;
    const changePct = pct(Number(last.value), Number(anchor.value));
    if (changePct == null) return null;
    return { price: Number(last.value), changePct, date: last.date, fromDate: anchor.date, rows: rows.filter((r) => dayMs(r.date) >= dayMs(anchor.date)) };
  };
  const levels = [];
  const weekBySym = {};
  for (const sym of HEADLINE) {
    if (!bySym[sym]) continue;
    const c = await weekChange(sym);
    if (c) weekBySym[sym] = c;
    levels.push({ sym, name: bySym[sym].name, price: c?.price ?? ov.items?.[sym]?.price ?? null, changePct: c?.changePct ?? null, date: c?.date ?? null, fromDate: c?.fromDate ?? null });
  }
  const moves = [];
  for (const c of catalog) {
    const r = weekBySym[c.sym] || await weekChange(c.sym);
    if (r && r.changePct != null) moves.push({ sym: c.sym, name: c.name, kind: c.kind, price: r.price, changePct: r.changePct });
  }
  moves.sort((a, b) => b.changePct - a.changePct);
  const gainers = moves.filter((m) => m.changePct > 0).slice(0, 3);
  const losers = moves.filter((m) => m.changePct < 0).slice(-3).reverse();
  let goldWeek = null;
  const gw = weekBySym.GOLD || await weekChange("GOLD");
  if (gw) {
    const closes = gw.rows.map((r) => Number(r.value));
    const low = Math.min(...closes), high = Math.max(...closes);
    const price = ov.items?.GOLD?.price ?? gw.price;
    goldWeek = {
      low, high, price, changePct: gw.changePct, fromDate: gw.fromDate, toDate: gw.date,
      positionPct: high > low && price != null ? Math.round(((price - low) / (high - low)) * 10000) / 100 : null,
    };
  }
  return { asOf: ov.updated || null, levels, gainers, losers, moverCount: moves.length, goldWeek };
}
