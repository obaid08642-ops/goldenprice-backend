export const SNAPSHOT_STALE_MS: number;
export const SNAPSHOT_FALLBACK_COOLDOWN_MS: number;
export interface SnapshotResult {
  overview: { items: Record<string, any>; updated?: number };
  rates: { rates: Record<string, number> } | null;
  updated: number | null;
  ageMs: number | null;
  notModified: boolean;
  stale: boolean;
}
export function resolveSnapshotPointer(doc: unknown, pointerUrl: string): string | null;
export function isSnapshotPointer(doc: unknown): boolean;
export function normalizeSnapshotDoc(doc: unknown, now?: number): Omit<SnapshotResult, "ageMs" | "notModified" | "stale"> | null;
export function snapshotAgeMs(updated: number | null, now?: number): number | null;
export function isSnapshotStale(updated: number | null, now?: number, staleMs?: number): boolean;
export function createSnapshotFetcher(opts?: {
  url?: string;
  fetchImpl?: typeof fetch;
  now?: () => number;
  staleMs?: number;
  fallbackCooldownMs?: number;
}): { enabled: boolean; fetchSnapshot(signal?: AbortSignal): Promise<SnapshotResult> };
