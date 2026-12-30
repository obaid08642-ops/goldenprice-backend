// Watchlist sync-ready: portable versioned code (no account needed).
// Format RPW1.<base64url(JSON {v:1,s:[symbols]})> — paste on another
// device to merge. Validation: symbols uppercase alnum/_/- , cap 100,
// dedupe preserving order. Merge = union, existing order first.
export const WL_MAX = 100;
const SYM = /^[A-Z0-9][A-Z0-9_-]{0,19}$/;
export function cleanWatchlist(list: unknown): string[] {
  if (!Array.isArray(list)) return [];
  const out: string[] = [];
  for (const x of list) {
    if (typeof x !== "string") continue;
    const s = x.trim().toUpperCase();
    if (SYM.test(s) && !out.includes(s)) out.push(s);
    if (out.length >= WL_MAX) break;
  }
  return out;
}
const b64url = (s: string) => btoa(unescape(encodeURIComponent(s))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64url = (s: string) => decodeURIComponent(escape(atob(s.replace(/-/g, "+").replace(/_/g, "/"))));
export function encodeWatchlist(list: string[]): string {
  return "RPW1." + b64url(JSON.stringify({ v: 1, s: cleanWatchlist(list) }));
}
export function decodeWatchlist(code: unknown): string[] | null {
  if (typeof code !== "string") return null;
  const m = /^RPW1\.([A-Za-z0-9_-]{2,4000})$/.exec(code.trim());
  if (!m) return null;
  try {
    const o = JSON.parse(unb64url(m[1]));
    if (!o || o.v !== 1 || !Array.isArray(o.s)) return null;
    return cleanWatchlist(o.s);
  } catch { return null; }
}
export function mergeWatchlist(current: string[], incoming: string[]): string[] {
  return cleanWatchlist([...cleanWatchlist(current), ...cleanWatchlist(incoming)]);
}
