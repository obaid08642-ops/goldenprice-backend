export const PLANT_CAPS: Readonly<{
  title: number; h2: number; faq: number; relatedLinks: number;
  popularLinks: number; totalDistinct: number; maxPhraseChars: number;
  minPhraseChars: number; titleMaxChars: number;
}>;
export function normalizePhrase(s: unknown): string;
export function phraseSimilarity(a: string, b: string): number;
export function allocatePhrases(
  phrases: readonly string[] | null | undefined,
  opts?: { cap?: number; exclude?: readonly string[]; isDenied?: (p: string) => boolean },
): string[];
export function plantTitle(
  title: string,
  phrases: readonly string[] | null | undefined,
  opts?: { isDenied?: (p: string) => boolean },
): string;
export function coverageStats(corpus: Record<string, Record<string, string[]>>): {
  combos: number; languages: number; assets: number;
  harvestedPhrases: number; structuredPhrases: number; combosWithHarvested: number;
  topAssets: { slug: string; phrases: number }[];
  thinnestAssets: { slug: string; phrases: number }[];
};
