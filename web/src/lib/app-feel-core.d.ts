export const APP_HOSTS: string[];
export function routeDeepLink(raw: unknown, lang?: string, country?: string): string | null;
export function pushRoute(data: unknown, fallbackLang?: string, fallbackCountry?: string): string | null;
export function backAction(o?: { overlayOpen?: boolean; canGoBack?: boolean; lastRootBackAt?: number; now?: number }): string;
export function compareVersions(a: unknown, b: unknown): number;
export function updateDecision(installed: unknown, remote: unknown): string;
export function reviewDue(o?: { visits?: number; firstSeenAt?: number; lastPromptAt?: number; now?: number }): boolean;
export function activeTab(pathname: unknown): string;
export function resumeAction(hiddenMs: number): string;
