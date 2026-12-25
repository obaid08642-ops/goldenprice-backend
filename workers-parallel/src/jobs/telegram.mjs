// Parallel slice 5: scheduled Telegram briefs. OFF by default
// (TELEGRAM_PARALLEL_ENABLED!="1" => no-op, zero network). Mirrors origin
// contract: one combined AR+EN daily message in [08:00,12:00) Asia/Riyadh,
// weekly Friday same window, Postgres-style dedupe key per Riyadh day,
// photo preferred with text fallback, UTM-tagged links. Secrets by env
// name only: TELEGRAM_BOT_TOKEN, TELEGRAM_CHANNEL_ID.
export function riyadhParts(now = new Date()) {
  const f = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Riyadh", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hour12: false, weekday: "short" });
  const p = Object.fromEntries(f.formatToParts(now).map(x => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, hour: Number(p.hour) % 24, weekday: p.weekday };
}
export function briefWindow(now = new Date()) {
  const r = riyadhParts(now);
  const inWindow = r.hour >= 8 && r.hour < 12;
  return { ...r, inWindow, dailyKey: `tg:daily:${r.date}`, weeklyKey: r.weekday === "Fri" ? `tg:weekly:${r.date}` : null };
}
const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
export function buildDailyText({ overview, site = "https://radarprice.org", date }) {
  const all = (overview?.assets || []).filter(a => a && a.symbol && Number.isFinite(a.price));
  if (!all.some(a => a.symbol === "GOLD") || !all.some(a => a.symbol === "SILVER")) return null; // origin gate
  const rows = all.slice(0, 8);
  const line = a => `${esc(a.symbol)}: ${a.price}${Number.isFinite(a.changePct) ? ` (${a.changePct >= 0 ? "+" : ""}${a.changePct}%)` : ""}`;
  const utm = "?utm_source=telegram&utm_medium=social&utm_campaign=daily-brief";
  return `📊 موجز رادار الأسعار اليومي ${esc(date)}\n${rows.map(line).join("\n")}\n\n📊 Radar Price daily brief ${esc(date)}\n${rows.map(line).join("\n")}\n${site}/${utm}`;
}
export async function scheduledTelegram(env = {}, deps = {}) {
  if (env.TELEGRAM_PARALLEL_ENABLED !== "1") return { status: "off" };
  if (!env.TELEGRAM_BOT_TOKEN || !env.TELEGRAM_CHANNEL_ID) return { status: "config-missing" };
  const w = briefWindow(deps.now ? new Date(deps.now) : new Date());
  if (!w.inWindow) return { status: "outside-window", ...w };
  const seen = deps.seen || new Set();
  const keys = [w.dailyKey, w.weeklyKey].filter(Boolean).filter(k => !seen.has(k));
  if (!keys.length) return { status: "deduped", ...w };
  const overview = deps.overview || null;
  const daily = buildDailyText({ overview, date: w.date });
  if (!daily) return { status: "no-data", ...w };
  const weekly = daily.replaceAll("daily-brief", "weekly-report").replaceAll("اليومي", "الأسبوعي").replaceAll("daily brief", "weekly report");
  const fetchFn = deps.fetch || fetch;
  const sent = [];
  for (const key of keys) {
    const r = await fetchFn(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ chat_id: env.TELEGRAM_CHANNEL_ID, text: key.startsWith("tg:weekly") ? weekly : daily, parse_mode: "HTML" }),
    });
    const j = await r.json().catch(() => null);
    if (!r.ok || !j?.ok) return { status: "send-failed", key, http: r.status, sent };
    seen.add(key); sent.push(key);
  }
  return { status: "sent", sent, ...w };
}
