// Radar Price Local-Gap and Bar-Premium Series — one dated CSV for every
// researched country (number-one plan phase 2, 2026-12-24). One publish
// file total, generated at build time from the same researched records the
// pages render: bar premium per size, buyback/used discounts, making
// charge, taxes, and the observed local board gram price with its date.
// Every row carries its basis and confidence; low-confidence rows are
// research notes and must not be cited as researched values. No live
// figure is baked in — the local gap against today's global price is
// computed on the asset page itself, where both dates are shown. No
// licence is granted by this download beyond the site terms; commercial
// use and redistribution rights are an owner decision still open.
import { RETAIL_ALL } from "../../data/retail";
import { GOLD_PREMIUM_ALL } from "../../data/gold-premium";

const esc = (v: string | number | null | undefined) => {
  if (v == null) return "";
  const s = String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export function GET() {
  const head = [
    "country", "verified_at", "confidence", "basis", "size_g",
    "bar_premium_pct", "bar_buyback_discount_pct", "used_gold_discount_pct",
    "making_pct", "vat_jewelry_pct", "vat_bullion_pct", "import_duty_pct",
    "board_gram_24k", "board_cur", "board_date", "source_count", "version",
  ];
  const rows: string[] = [head.join(",")];
  for (const r of RETAIL_ALL) {
    const board = GOLD_PREMIUM_ALL[r.country];
    const board24 = board?.grams?.["24"] ?? null;
    const sizes = Object.entries(r.gold.barPremiumPct ?? {})
      .map(([k, v]) => [parseFloat(k), v] as const)
      .filter(([g, v]) => Number.isFinite(g) && Number.isFinite(v))
      .sort((a, b) => a[0] - b[0]);
    const emit = (sizeG: number | null, prem: number | null) => rows.push([
      r.country, r.verifiedAt, r.confidence,
      r.confidence === "low" ? "research-note" : "researched",
      sizeG, prem,
      r.gold.barBuybackDiscountPct?.typical ?? null,
      r.gold.usedGoldDiscountPct?.typical ?? null,
      r.gold.makingPct?.typical ?? null,
      r.gold.vatJewelryPct, r.gold.vatBullionPct, r.gold.importDutyPct,
      board24, board?.cur ?? null, board?.date ?? null,
      r.sources?.length ?? 0, "2026-12-24",
    ].map(esc).join(","));
    if (sizes.length) for (const [g, v] of sizes) emit(g, v);
    else emit(null, null);
  }
  return new Response(rows.join("\n") + "\n", {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="radarprice-local-gap-series.csv"',
    },
  });
}
