// Duplicate/thin-content defence (Phase 2 slice A, owner concern
// 2026-12-31): asset x country x language pages share templates, so the
// per-page computed facts must carry real, page-specific numbers in
// EVERY language — not only the en/ar long-form analysis. This module
// holds the pure helpers; render.ts turns them into the facts table and
// scripts/check-duplicate-similarity.mjs measures template similarity
// with the same shingle math so regression is caught in CI.

export interface UniqueFactsInput {
  localPrice: number | null;
  globalPrice: number | null;
  /** local board vs global pure value, percent; null when unobserved */
  localDeltaPct: number | null;
  usdRate: number | null;
  changePct: number | null;
  d7: number | null;
  d30: number | null;
  y1: number | null;
  rangePosPct: number | null;
  karats: { label: string; value: number }[];
}

/** Facts that are genuinely different on every asset x country page. */
export function uniqueFactRows(f: UniqueFactsInput): { key: string; value: number }[] {
  const rows: { key: string; value: number }[] = [];
  const push = (key: string, v: number | null) => {
    if (typeof v === "number" && Number.isFinite(v)) rows.push({ key, value: v });
  };
  push("local", f.localPrice);
  push("global", f.globalPrice);
  push("delta", f.localDeltaPct);
  push("usdRate", f.usdRate);
  push("change", f.changePct);
  push("d7", f.d7);
  push("d30", f.d30);
  push("y1", f.y1);
  push("rangePos", f.rangePosPct);
  for (const k of f.karats) push(`karat:${k.label}`, k.value);
  return rows;
}

/** Word 3-gram shingles, numbers kept: two pages that differ only by
 *  their computed figures score below identical-template pages. */
export function shingles(text: string, n = 3): Set<string> {
  const words = text.toLowerCase().replace(/[^\p{L}\p{N}.%+-]+/gu, " ").split(/\s+/).filter(Boolean);
  const out = new Set<string>();
  for (let i = 0; i + n <= words.length; i++) out.add(words.slice(i, i + n).join(" "));
  if (!out.size && words.length) out.add(words.join(" "));
  return out;
}

export function jaccard(a: Set<string>, b: Set<string>): number {
  if (!a.size || !b.size) return 0;
  let inter = 0;
  for (const x of a) if (b.has(x)) inter++;
  return inter / (a.size + b.size - inter);
}

export function textSimilarity(a: string, b: string): number {
  return jaccard(shingles(a), shingles(b));
}
