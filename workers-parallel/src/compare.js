// Output-comparison harness: proves the parallel layer returns the SAME
// payload as the origin for the same route, and names every differing field
// instead of a bare pass/fail. Used by tests now and by the shadow-compare
// step of the cutover plan (README-AR.md) against the live origin later.
// Volatile fields (timestamps/ages) are reported separately, never hidden:
// a price difference is a failure, a ts difference is expected.
export const VOLATILE = new Set(["ts", "updated", "ageSec", "lastUpdate", "generatedAt", "asOf"]);

export function diffJson(a, b, path = "", out = { diffs: [], volatile: [] }) {
  if (Object.is(a, b)) return out;
  const key = path.split(".").pop().replace(/\[\d+\]$/, "");
  if (typeof a !== "object" || typeof b !== "object" || a === null || b === null) {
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
      diffJson(a[k], b[k], p, out);
    }
  }
  return out;
}

export async function compareRoute(path, { originBase, parallelBase, fetchFn = fetch }) {
  const [o, p] = await Promise.all([
    fetchFn(new URL(path, originBase).toString()),
    fetchFn(new URL(path, parallelBase).toString()),
  ]);
  const [oText, pText] = await Promise.all([o.text(), p.text()]);
  let diff = { diffs: [], volatile: [] };
  try {
    diff = diffJson(JSON.parse(oText), JSON.parse(pText));
  } catch {
    if (oText !== pText) diff.diffs.push({ path: "$body", origin: oText.slice(0, 80), parallel: pText.slice(0, 80) });
  }
  return {
    path,
    originStatus: o.status,
    parallelStatus: p.status,
    statusMatch: o.status === p.status,
    byteIdentical: oText === pText,
    diffs: diff.diffs,
    volatileDiffs: diff.volatile.length,
    ok: o.status === p.status && diff.diffs.length === 0,
  };
}
