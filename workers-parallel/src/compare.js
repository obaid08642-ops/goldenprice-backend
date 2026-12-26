// Output-comparison harness: proves the parallel layer returns the SAME
// payload as the origin for the same route, and names every differing field
// instead of a bare pass/fail. Used by tests now and by the shadow-compare
// step of the cutover plan (README-AR.md) against the live origin later.
// Volatile fields (timestamps/ages) are reported separately, never hidden:
// a price difference is a failure, a ts difference is expected.
//
// 2026-12-26 shadow-wiring extension (backward compatible):
//   - numeric tolerance: two live fetches seconds apart legitimately
//     differ by ticks; |a-b| within tolerancePct (relative) is reported
//     as `withinTolerance`, not a diff and not hidden. Default 0 = exact.
//   - compareRoute captures fetch errors/timeouts/latency/headers
//     instead of throwing, so one dead route cannot abort a shadow run.
//   - diff list is capped (diffCap) with the true total preserved.
export const VOLATILE = new Set(["ts", "updated", "ageSec", "lastUpdate", "generatedAt", "asOf"]);

export function diffJson(a, b, path = "", out = { diffs: [], volatile: [], withinTolerance: [] }, opts = {}) {
  const tolerancePct = Number(opts.tolerancePct) || 0;
  if (Object.is(a, b)) return out;
  const key = path.split(".").pop().replace(/\[\d+\]$/, "");
  if (typeof a !== "object" || typeof b !== "object" || a === null || b === null) {
    if (typeof a === "number" && typeof b === "number" &&
        Number.isFinite(a) && Number.isFinite(b) && tolerancePct > 0 && !VOLATILE.has(key)) {
      const denom = Math.max(Math.abs(a), Math.abs(b), 1e-12);
      const pct = Math.abs(a - b) / denom * 100;
      if (pct <= tolerancePct) {
        out.withinTolerance.push({ path, origin: a, parallel: b, pct });
        return out;
      }
    }
    (VOLATILE.has(key) ? out.volatile : out.diffs).push({ path, origin: a, parallel: b });
    return out;
  }
  if (Array.isArray(a) !== Array.isArray(b)) {
    out.diffs.push({ path, origin: Array.isArray(a) ? "array" : "object", parallel: Array.isArray(b) ? "array" : "object" });
    return out;
  }
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  for (const k of keys) {
    const p = Array.isArray(a) ? `${path}[${k}]` : path ? `${path}.${k}` : k;
    if (!(k in a) || !(k in b)) {
      (VOLATILE.has(k) ? out.volatile : out.diffs).push({ path: p, origin: a[k], parallel: b[k] });
    } else {
      diffJson(a[k], b[k], p, out, opts);
    }
  }
  return out;
}

async function fetchSide(fetchFn, url, headers, timeoutMs) {
  const started = Date.now();
  const controller = timeoutMs ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
  try {
    const res = await fetchFn(url, { headers, ...(controller ? { signal: controller.signal } : {}) });
    const text = await res.text();
    return {
      status: res.status, text, latencyMs: Date.now() - started, error: null,
      contentType: res.headers && res.headers.get ? res.headers.get("content-type") : null,
      cache: res.headers && res.headers.get ? res.headers.get("x-parallel-cache") : null,
    };
  } catch (e) {
    return { status: null, text: "", latencyMs: Date.now() - started,
             error: String((e && e.message) || e), contentType: null, cache: null };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export async function compareRoute(path, {
  originBase, parallelBase, fetchFn = fetch, headers = {},
  tolerancePct = 0, timeoutMs = 15_000, diffCap = 50,
} = {}) {
  const [o, p] = await Promise.all([
    fetchSide(fetchFn, new URL(path, originBase).toString(), headers, timeoutMs),
    fetchSide(fetchFn, new URL(path, parallelBase).toString(), headers, timeoutMs),
  ]);
  let diff = { diffs: [], volatile: [], withinTolerance: [] };
  if (!o.error && !p.error) {
    try {
      diff = diffJson(JSON.parse(o.text), JSON.parse(p.text), "", diff, { tolerancePct });
    } catch {
      if (o.text !== p.text) diff.diffs.push({ path: "$body", origin: o.text.slice(0, 80), parallel: p.text.slice(0, 80) });
    }
  }
  const errors = [o.error && `origin: ${o.error}`, p.error && `parallel: ${p.error}`].filter(Boolean);
  return {
    path,
    originStatus: o.status,
    parallelStatus: p.status,
    statusMatch: o.status !== null && o.status === p.status,
    byteIdentical: !o.error && !p.error && o.text === p.text,
    diffs: diff.diffs.slice(0, diffCap),
    diffCount: diff.diffs.length,
    volatileDiffs: diff.volatile.length,
    withinTolerance: diff.withinTolerance.length,
    originLatencyMs: o.latencyMs,
    parallelLatencyMs: p.latencyMs,
    parallelCache: p.cache,
    contentTypeMatch: o.contentType === p.contentType,
    errors,
    ok: errors.length === 0 && o.status === p.status && diff.diffs.length === 0,
  };
}

/** Run compareRoute over paths with bounded concurrency; summary + rows. */
export async function compareRoutes(paths, opts = {}) {
  const concurrency = Math.min(16, Math.max(1, Number(opts.concurrency) || 4));
  const rows = new Array(paths.length);
  let cursor = 0;
  async function worker() {
    while (cursor < paths.length) {
      const i = cursor++;
      rows[i] = await compareRoute(paths[i], opts);
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, paths.length || 1) }, worker));
  const failed = rows.filter((r) => !r.ok);
  return {
    total: rows.length,
    ok: rows.length - failed.length,
    failed: failed.length,
    byteIdentical: rows.filter((r) => r.byteIdentical).length,
    volatileDiffs: rows.reduce((n, r) => n + r.volatileDiffs, 0),
    withinTolerance: rows.reduce((n, r) => n + r.withinTolerance, 0),
    rows,
  };
}
