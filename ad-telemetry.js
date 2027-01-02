// Phase 10: ad telemetry server sink.
// Client (web/src/lib/ads.ts tele()) batches rp_ad_* events here instead
// of dataLayer-only. Privacy: NO ip, NO user id, NO url query — only
// aggregate daily counters (day,event,slot,network,page,lang). Every
// field is allowlist-validated; anything else is dropped, never stored.
// Admin summary joins with network dashboards on (day,network,slot) for
// revenue attribution (observability.js aggregateAdTelemetry).
export const AD_EVENTS = ["assigned", "filled", "viewable", "collapse", "unassigned", "density-collapse"];
const SLOT_RE = /^[a-zA-Z0-9_-]{1,32}$/;
const NET_RE = /^[a-z0-9_-]{0,24}$/;
const PAGE_RE = /^[a-z0-9_-]{1,32}$/;
const LANG_RE = /^[a-z]{2,3}(-[a-zA-Z]{2,4})?$/;

export function validateAdEvents(body) {
  const raw = Array.isArray(body?.events) ? body.events.slice(0, 50) : [];
  const out = [];
  for (const e of raw) {
    if (!e || typeof e !== "object") continue;
    const ev = String(e.ev || ""), slot = String(e.slot || ""), net = String(e.net || "").toLowerCase();
    const page = String(e.page || "home").toLowerCase(), lang = String(e.lang || "").slice(0, 8);
    if (!AD_EVENTS.includes(ev) || !SLOT_RE.test(slot) || !NET_RE.test(net) || !PAGE_RE.test(page)) continue;
    if (lang && !LANG_RE.test(lang)) continue;
    out.push({ ev, slot, net, page, lang });
  }
  return out;
}
/** Fold validated events into aggregate counter rows. */
export function aggregateAdEvents(events) {
  const m = new Map();
  for (const e of events) {
    const k = [e.ev, e.slot, e.net, e.page, e.lang].join("|");
    m.set(k, { ...e, n: (m.get(k)?.n || 0) + 1 });
  }
  return [...m.values()];
}

export function mountAdTelemetry({ app, sql, okAdmin, limited, clientIp }) {
  // DDL once per process, not on every beacon batch: CREATE TABLE IF
  // NOT EXISTS per POST was a DB round-trip (and a Neon wake) ahead of
  // every insert, and the inserts themselves ran one query per
  // aggregate row (up to 50 sequential queries per batch). Memoised
  // promise, cleared on failure so a transient error retries; the
  // rows land in ONE unnest upsert (db.js bulk pattern).
  let tableReady = null;
  const ensureTable = () => (tableReady ??= sql`CREATE TABLE IF NOT EXISTS ad_telemetry_daily (
        day DATE NOT NULL, event TEXT NOT NULL, slot TEXT NOT NULL, network TEXT NOT NULL DEFAULT '',
        page TEXT NOT NULL DEFAULT 'home', lang TEXT NOT NULL DEFAULT '', n BIGINT NOT NULL DEFAULT 0,
        PRIMARY KEY (day, event, slot, network, page, lang))`
    .catch((e) => { tableReady = null; throw e; }));
  app.post("/api/ad-telemetry", async (req, res) => {
    if (limited(clientIp(req), "ad-telemetry", 120, 3600 * 1000)) return res.status(429).json({ ok: false });
    const rows = aggregateAdEvents(validateAdEvents(req.body));
    res.set("Cache-Control", "no-store");
    if (!rows.length) return res.json({ ok: true, stored: 0 });
    if (!sql) return res.json({ ok: true, stored: 0, note: "storage unavailable" });
    try {
      await ensureTable();
      const col = (k) => rows.map((r) => r[k]);
      await sql`INSERT INTO ad_telemetry_daily (day,event,slot,network,page,lang,n)
        SELECT CURRENT_DATE, ev, slot, net, page, lang, n
        FROM unnest(${col("ev")}::text[], ${col("slot")}::text[], ${col("net")}::text[],
          ${col("page")}::text[], ${col("lang")}::text[], ${col("n")}::bigint[])
          AS t(ev, slot, net, page, lang, n)
        ON CONFLICT (day,event,slot,network,page,lang) DO UPDATE SET n = ad_telemetry_daily.n + EXCLUDED.n`;
      res.json({ ok: true, stored: rows.reduce((t, r) => t + r.n, 0) });
    } catch (e) { console.error("ad telemetry", e.message || e); res.status(500).json({ ok: false }); }
  });
  app.get("/api/admin/ad-telemetry", async (req, res) => {
    if (!okAdmin(req)) return res.status(401).json({ error: "unauthorized" });
    if (!sql) return res.status(503).json({ error: "storage unavailable" });
    const days = Math.min(90, Math.max(1, Number(req.query.days) || 30));
    const rows = await sql`SELECT day, event, slot, network, page, lang, n::bigint AS n FROM ad_telemetry_daily
      WHERE day > CURRENT_DATE - ${days}::int ORDER BY day DESC, n DESC LIMIT 2000`.catch(() => []);
    const byEvent = {}, byNetwork = {};
    for (const r of rows) {
      byEvent[r.event] = (byEvent[r.event] || 0) + Number(r.n);
      const k = r.network || "(none)";
      byNetwork[k] ??= {}; byNetwork[k][r.event] = (byNetwork[k][r.event] || 0) + Number(r.n);
    }
    const fillRate = byEvent.assigned ? +(((byEvent.filled || 0) / byEvent.assigned) * 100).toFixed(1) : null;
    const viewRate = byEvent.filled ? +(((byEvent.viewable || 0) / byEvent.filled) * 100).toFixed(1) : null;
    res.json({ days, rows, byEvent, byNetwork, fillRatePct: fillRate, viewableRatePct: viewRate });
  });
}
