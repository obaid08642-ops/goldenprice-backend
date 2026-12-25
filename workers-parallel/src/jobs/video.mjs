// Parallel slice 5: daily price video. OFF by default
// (VIDEO_PARALLEL_ENABLED!="1" => no-op). Builds a dated episode manifest
// from overview data only (no invented prices), dedupes per Riyadh day,
// and reports KV/R2 binding readiness by name. Rendering/publishing stay
// on the origin until owner env (KV/R2) exists; nothing uploads here.
import { riyadhParts } from "./telegram.mjs";
export function episodeManifest({ overview, date }) {
  const rows = (overview?.assets || []).filter(a => a && a.symbol && Number.isFinite(a.price)).slice(0, 6);
  if (!rows.length) return null;
  return {
    episode: `daily-${date}`, date, lang: ["ar", "en"],
    scenes: rows.map(a => ({ symbol: a.symbol, price: a.price, changePct: Number.isFinite(a.changePct) ? a.changePct : null })),
    hashtags: ["#RadarPrice", "#GoldPrice", "#أسعار_الذهب"],
    aiLabel: "platform-toggle-only", // never burned into video/cover
  };
}
export function videoConfigStatus(env = {}) {
  return {
    enabled: env.VIDEO_PARALLEL_ENABLED === "1",
    kv: Boolean(env.VIDEO_KV), r2: Boolean(env.VIDEO_R2),
    ready: env.VIDEO_PARALLEL_ENABLED === "1" && Boolean(env.VIDEO_KV) && Boolean(env.VIDEO_R2),
  };
}
export async function scheduledVideo(env = {}, deps = {}) {
  const st = videoConfigStatus(env);
  if (!st.enabled) return { status: "off", ...st };
  const { date } = riyadhParts(deps.now ? new Date(deps.now) : new Date());
  const key = `video:daily:${date}`;
  const seen = deps.seen || new Set();
  if (seen.has(key)) return { status: "deduped", key, ...st };
  const manifest = episodeManifest({ overview: deps.overview, date });
  if (!manifest) return { status: "no-data", key, ...st };
  if (!st.ready) return { status: "manifest-ready-publish-blocked", key, manifest, ...st };
  seen.add(key);
  return { status: "manifest-ready", key, manifest, ...st };
}
