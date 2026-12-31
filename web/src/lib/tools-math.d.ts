export const KARATS: number[];
export function finenessOfKarat(karat: unknown): number | null;
export interface KaratConversion {
  grams: number; fineness: number; finenessPermille: number; karat: number;
  pureGrams: number; alloyGrams: number;
  equivalents: { karat: number; finenessPermille: number; grams: number }[];
}
export function karatConvert(input: { grams?: unknown; fromKarat?: unknown; fromFinenessPermille?: unknown }): KaratConversion | null;
export interface SavingsPlan {
  targetGrams: number; currentGrams: number; remainingGrams: number;
  pricePerGram: number; remainingCost: number; totalCost: number;
  months: number | null; gramsPerMonth: number | null; requiredMonthly: number | null;
  scenarios: { pct: number; pricePerGram: number; remainingCost: number; months: number | null }[];
}
export function savingsPlan(input: { targetGrams?: unknown; currentGrams?: unknown; pricePerGram?: unknown; monthlyAmount?: unknown; monthsWanted?: unknown }): SavingsPlan | null;
