export const SHARE_NETWORKS: string[];
export function shareIntents(url: string, title: string): { id: string; label: string; href: string }[];
export function chartTextSummary(points: unknown, fmt?: (n: number) => string): null | {
  count: number; first: number; last: number; high: number; low: number;
  changePct: number; direction: string; text: string;
};
export function usageSummary(u: unknown): null | Record<string, unknown>;
export function reviewPromptDecision(state: unknown, now?: number): { prompt: boolean; reason: string };
export const WIDGET_CONFIG: Readonly<Record<string, unknown>>;
export function pendingDeepLink(raw: unknown): string | null;
