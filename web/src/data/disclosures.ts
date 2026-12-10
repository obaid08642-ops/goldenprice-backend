// Parallel-market / P2P disclosure notes per country x asset class
// (data/disclosures.json, validated by scripts/check-disclosures.mjs).
// Where a parallel rate exists but publishing a live number is illegal,
// unsafe or unsourceable (LY/DZ/IR parallel FX, banned-market crypto), the
// page discloses the situation instead of implying the official/global
// figure is the only rate. A disclosure never carries a parallel figure.
import raw from "./disclosures.json";
export interface Disclosure { body: string; bodyAr?: string; date: string; src: string; url: string; quote: string; historical?: boolean; figures?: { label: string; value: number; cur: string }[] }
const d = raw as Record<string, Record<string, Disclosure>>;
export const disclosureFor = (cc: string, kind: string): Disclosure | null => d[cc.toUpperCase()]?.[kind] ?? null;
