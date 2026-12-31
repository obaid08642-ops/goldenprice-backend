// Sparkline for the embeddable price card (?chart=1 on /embed/:symbol).
// Pure builder: takes the cached history values the server already holds
// and returns an inline SVG polyline, or "" when there are fewer than two
// usable points — the card then renders exactly as before, with no
// invented or interpolated chart. No external requests, no scripts.

const num = (v) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

/**
 * @param {unknown} values raw history values (numbers or {value} rows)
 * @param {{width?:number,height?:number,stroke?:string}} [opts]
 * @returns {string} SVG markup or "" if not chartable
 */
export function sparklineSvg(values, opts = {}) {
  if (!Array.isArray(values)) return "";
  const pts = values
    .map((v) => num(v != null && typeof v === "object" ? v.value : v))
    .filter((n) => n != null);
  if (pts.length < 2) return "";
  // Cap the point count so a long cache history stays a light card.
  const step = Math.max(1, Math.ceil(pts.length / 60));
  const sampled = pts.filter((_, i) => i % step === 0 || i === pts.length - 1);
  const width = Math.min(600, Math.max(80, num(opts.width) ?? 268));
  const height = Math.min(200, Math.max(24, num(opts.height) ?? 56));
  const stroke = /^#[0-9a-f]{3,8}$/i.test(String(opts.stroke || "")) ? opts.stroke : "#8ab4ff";
  const min = Math.min(...sampled);
  const max = Math.max(...sampled);
  const span = max - min || Math.abs(max) * 0.01 || 1;
  const pad = 3;
  const coords = sampled.map((v, i) => {
    const x = pad + (i / (sampled.length - 1)) * (width - pad * 2);
    const y = pad + (1 - (v - min) / span) * (height - pad * 2);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });
  const up = sampled[sampled.length - 1] >= sampled[0];
  const line = up ? "#3fb97f" : "#e5604f";
  return `<svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="price trend" style="display:block;margin-top:6px;max-width:100%"><polyline fill="none" stroke="${line}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" points="${coords.join(" ")}"/></svg>`;
}
