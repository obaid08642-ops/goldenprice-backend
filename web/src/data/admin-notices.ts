// Administered-price notices per asset×country (data/admin-notices/
// <slug>-<CC>.json, validated by scripts/check-admin-notices.mjs): official
// floor/procurement/farmgate prices that structurally diverge from the global
// benchmark the hero converts — India MSP/FRP, Egypt wheat ardeb, Ghana/Côte
// d'Ivoire cocoa farmgate, Indonesia palm DMO/DPO. One file per notice:
// parallel work never conflicts. A notice is a dated, sourced, quoted fact
// in its local unit (quintal/ardeb/bag); it never replaces the benchmark
// hero and is never captioned as a market price.
export interface AdminNotice {
  cur: string; date: string; season: string;
  label: string; labelAr?: string;
  src: string; publisherType: "official" | "association";
  url: string; quote: string;
  unit: "quintal" | "ardeb" | "bag45" | "bag50" | "bag60" | "bag64" | "kilo" | "ton" | "litre" | "bushel56" | "bushel60" | "maund40" | "rabta830" | "rabta1050" | "tola" | "bhori" | "loaf";
  kgPerUnit: number | null; // null for litre/loaf (no exact mass conversion)
  value: number; valueMax?: number; // valueMax when the official figure is a range
  note?: string;
}
const files = import.meta.glob("./admin-notices/*.json", { eager: true, import: "default" }) as Record<string, AdminNotice>;
const byKey: Record<string, AdminNotice> = {};
for (const [p, d] of Object.entries(files)) { const m = p.match(/admin-notices\/(.+)-([A-Z]{2})\.json$/); if (m) byKey[`${m[1]}:${m[2]}`] = d; }
export const adminNoticeFor = (slug: string, cc: string): AdminNotice | null => byKey[`${slug}:${cc.toUpperCase()}`] ?? null;
export const ADMIN_NOTICE_KEYS = Object.keys(byKey).sort();
export const noticesForCountry = (cc: string): { slug: string; notice: AdminNotice }[] =>
  Object.entries(byKey).filter(([k]) => k.endsWith(`:${cc.toUpperCase()}`)).map(([k, notice]) => ({ slug: k.slice(0, k.lastIndexOf(":")), notice })).sort((a, b) => a.slug.localeCompare(b.slug));
