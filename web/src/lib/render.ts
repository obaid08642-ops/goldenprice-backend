// Pure HTML renderers used at build time (first paint for SEO) and again in the browser (live updates).
import { ASSETS, CORE, CONSTRUCTION, GOLD, KINDS, TROY_OZ_G, defaultUnitFor, hasFx, perUnit, unitsFor, type Asset } from "../data/assets";
import { TOP_CURRENCIES, type Country } from "../data/countries";
import { bcpOf, type Lang } from "../data/languages";
import { iconHtml } from "./icons";
import type { Retail } from "../data/retail";
import type { Costs, FuelTier } from "../data/costs";
import type { GoldPremium } from "../data/gold-premium";
import type { AdminNotice } from "../data/admin-notices";
import type { Disclosure } from "../data/disclosures";
import { assetLabel, contentOf, kwOf, t } from "../i18n/ui";
import { tp } from "./plural";
import { DEFUNCT_CURRENCIES, countryName, currencyName, fmt, pct } from "./format";
import { assetHref, brandName, sourceDbName, url } from "./paths-core";
export { sourceDbName };
import type { Data } from "./api";
import { barBuySell, calcMaking, defaultMakingPerGram, karatGramPrice, localGramRows, makingBoundsPerGram } from "./making-calc";

export interface GoldBasis { makingMedianPct: number | null; usedMedianPct: number | null; researchedCountries: number }
export interface Ctx { lang: Lang; country: Country; asset: Asset; unit: string; data: Data; retail: Retail | null; fuel?: Costs["fuel"] | null; gp?: GoldPremium | null; notice?: AdminNotice | null; disclosure?: Disclosure | null; heroHref?: string; h1?: string; basis?: GoldBasis | null; gasTier?: string[] }
const UNIT_KEY: Record<string, string> = { gram: "u_gram", ounce: "u_ounce", kilo: "u_kilo", tola: "u_tola", g10: "u_g10", ton: "u_ton", lb: "u_lb", share: "u_share", rate: "u_rate", mbf: "u_mbf", barrel: "u_barrel", mmbtu: "u_mmbtu", gallon: "u_gallon", igallon: "u_igallon", litre: "u_litre", bushel: "u_bushel", cwt: "u_cwt", quintal: "u_quintal", ardeb: "u_ardeb", coin: "u_coin", point: "u_point", sheet: "u_sheet", m3: "u_m3", therm: "u_therm", mwh: "u_mwh", kwh: "u_kwh", saca: "u_saca", candy: "u_candy", kgu: "u_kgu", bag50: "u_bag50", bag64: "u_bag64", shortton: "u_shortton" };
export const assetName = (lang: Lang, a: Asset) => assetLabel(lang, a.slug, a.name);
export const unitLabel = (lang: Lang, unit: string) => {
  if (UNIT_KEY[unit]) return t(lang, UNIT_KEY[unit]);
  // Administered-notice units bag45/bag60/bushel56/bushel60 have no dict
  // key of their own; derive from the localized bag50/bushel labels
  // instead of leaking English ("60 kg bag") or the raw key into AR pages.
  const bag = unit.match(/^bag(\d+)$/);
  if (bag) return t(lang, "u_bag50").replace("50", bag[1]);
  if (/^bushel\d+$/.test(unit)) return t(lang, "u_bushel");
  // The remaining administered-notice units (maund40, rabta830/1050,
  // bhori, loaf) had no derivation either, so the raw internal key
  // printed as the unit — live "4,500.00 PKR per maund40" on
  // /en/pk/wheat/ and /ur/pk/wheat/ (audit 2026-12-24). These are local
  // unit proper names, like saca/candy/quintal: keep the name, spell
  // the mass the key encodes instead of gluing digits to it.
  const maund = unit.match(/^maund(\d+)$/);
  if (maund) return `maund (${maund[1]} kg)`;
  const rabta = unit.match(/^rabta(\d+)$/);
  if (rabta) { const g = Number(rabta[1]); return g < 1000 ? `rabta (${g} g)` : `rabta (${g / 1000} kg)`; }
  if (unit === "bhori") return "bhori (11.664 g)";
  if (unit === "loaf") return "loaf";
  return unit;
};
export const defaultUnit = (a: Asset) => a.units[0].key;
export const hasPrice = (data: Data, a: Asset) => data.items[a.sym]?.price != null;
/** slugs of CORE assets with a price in this snapshot — the set that gets country pages */
export const pricedCore = (_data: Data) => CORE.map((a) => a.slug); // CORE pages exist unconditionally; tiles still only render priced assets
// 0810: a missing/invalid page-currency rate defaulted to 1, so every
// local() figure repeated the USD price under the page currency's name
// (hero, tiles, markets, brief — sanitizeRates drops a bad EGP value
// and getData only floors the table at 20 codes + USD, so the page
// currency itself can be absent; 0800 fixed the two currency tables,
// this is the same defect in the central conversion). No rate, no
// local figure: rateOf is NaN and local() returns null, the existing
// "no price to show" value every consumer already dashes or omits.
const rateOf = (c: Ctx) => { const r = c.data.rates[c.country.cur]; return typeof r === "number" && Number.isFinite(r) && r > 0 ? r : NaN; };
/** Multi-tier local fuel prices (Iran/Venezuela): the lead tier is the
 * row's petrol95 hero figure; every tier is also named in the FAQ/card
 * note so no surface presents one tier as the country's only price.
 * Tier values are per litre in the tier's own currency (row currency
 * when `cur` is absent); a range is used only where the source itself
 * publishes an approximate range, never as an invented exact figure. */
export const fuelTierLabel = (lang: Lang, tier: FuelTier) =>
  t(lang, `fuel_tier_${tier.label}`, tier.volume != null ? { volume: fmt(lang, tier.volume, 0) } : {});
export const fuelTierText = (lang: Lang, row: NonNullable<Costs["fuel"]>, tier: FuelTier) => {
  const cur = tier.cur ?? row.cur;
  const value = tier.range ? `${fmt(lang, tier.range[0])}–${fmt(lang, tier.range[1])}` : fmt(lang, tier.value);
  return `${fuelTierLabel(lang, tier)}: ${value} ${cur}`;
};
export const fuelTierNote = (lang: Lang, row: NonNullable<Costs["fuel"]> | null | undefined) =>
  row?.tiers?.length ? t(lang, "fuel_tiers_note", { tiers: row.tiers.map((tier) => fuelTierText(lang, row, tier)).join("; ") }) : "";

/** price of asset `a` in the page currency per `unit` (indices stay in points) */
export function local(c: Ctx, a: Asset, unit: string): number | null {
  const u = c.data.items[a.sym]?.price;
  if (u == null) return null;
  if (!hasFx(a)) return u;
  const rate = rateOf(c);
  if (!Number.isFinite(rate)) return null;
  // stocks are quoted in their listing currency: convert through the USD rates
  if (a.nativeCur) { const nr = c.data.rates[a.nativeCur]; return typeof nr === "number" && Number.isFinite(nr) && nr > 0 ? (u / nr) * rate : null; }
  return perUnit(a, u, unit) * rate;
}
// 0400: backend date strings (athDay/atlDay/since) were interpolated
// raw into renderStats' HTML — set:html at build and innerHTML on
// every live poll, and the live merge in live.ts bypasses getData's
// sanitizeItemDates, so escape at the sink too (defence in depth,
// same pattern as mygold.ts esc).
const escHtml = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
/** Scrollable table region (audit 2026-12-21): .tbl is overflow-x:auto
 * (global.css) and dense tables keep a readable minimum width, so on a
 * narrow screen the wrapper scrolls sideways — but a plain <div> is not
 * keyboard-focusable, and most of these tables contain no link or control
 * to tab to, so a keyboard-only visitor could not scroll the off-screen
 * columns into view at all (axe scrollable-region-focusable). Every table
 * this module emits now sits in a focusable, labelled region named by the
 * section's own localised title; :focus-visible in global.css already
 * draws the ring. Markup-only: no geometry change, no CLS, +0 files. */
const tblRegion = (label: string) => `<div class="tbl" tabindex="0" role="region" aria-label="${escHtml(label)}">`;
const cls = (v: number | null | undefined) => (v == null ? "" : v >= 0 ? "up" : "dn");
const arrow = (v: number | null | undefined) => (v == null ? "" : v >= 0 ? "▲ " : "▼ ");
const curLabel = (c: Ctx, a = c.asset) => (a.kind === "forex" ? "" : hasFx(a) ? c.country.cur : t(c.lang, "u_point"));

/** Stamp helpers (audit 2026-12-17, lane 4 #1/#9/#10): a baked figure
 * must carry its own date/age so old HTML never reads as "now". Ages are
 * computed against the payload assembly time (data.updated) at build and
 * against the poll time in the browser, never against a guessed clock. */
export const stampMsOf = (it: Data["items"][string] | undefined, data: Data): number | null => {
  const v = typeof it?.t === "number" && it.t > 0 ? it.t : typeof data.updated === "number" && data.updated > 0 ? data.updated : null;
  return v != null && Number.isFinite(v) ? v : null;
};
export const isoDay = (ms: number | null): string => (ms == null ? "" : new Date(ms).toISOString().slice(0, 10));
/** Absolute stamp "YYYY-MM-DD HH:MM UTC" — the owner's standing decision:
 * update times are absolute, never a relative age ("now"/"5m") that reads
 * fresh forever on baked HTML or hides a genuinely unchanged price. */
export const absStamp = (ms: number | null | undefined): string =>
  ms != null && Number.isFinite(ms) && ms > 0 ? `${isoDay(ms)} ${new Date(ms).toISOString().slice(11, 16)} UTC` : "";
/** Localised "7 days ago" / "today" for a YYYY-MM-DD date, relative to
 * `nowMs` (payload time). Empty when the date is unparseable or future. */
export function ageLabel(lang: Lang, date: string | null | undefined, nowMs: number | null | undefined): string {
  if (!date || !nowMs) return "";
  const then = Date.parse(`${date}T00:00:00Z`);
  if (!Number.isFinite(then)) return "";
  const days = Math.floor((nowMs - then) / 864e5);
  if (days < 0) return "";
  try { return new Intl.RelativeTimeFormat(bcpOf(lang), { numeric: "auto" }).format(-days, "day"); }
  catch { return days === 0 ? "" : `${days}d`; }
}
/** True when the item must not be presented as a fresh/live figure:
 * explicit stale/status verdict, or its own stamp is over 48h older
 * than the payload that carries it. */
export function isDelayedItem(it: Data["items"][string] | undefined, data?: Data): boolean {
  if (!it || it.price == null) return true;
  const src = String(it.src || "");
  const st = it.status;
  if (it.stale === true || src === "manual" || src.startsWith("history") || /monthly/i.test(src)
    || (st != null && st !== "" && st !== "real-time" && st !== "near-real-time" && st !== "derived")) return true;
  const ms = typeof it.t === "number" && it.t > 0 ? it.t : null;
  return !!(ms && data?.updated && data.updated - ms > 48 * 3600e3);
}

export function spark(vals: number[], up: boolean, w = 92, h = 28) {
  if (vals.length < 2) return "";
  // 0930: loop, never spread vals into Math.min/max — spreading an unbounded
  // series throws RangeError (call stack) around 200k points. The
  // sanitizer caps spark at 64 points; this keeps the sink safe for
  // any caller that bypasses it.
  let mn = Infinity, mx = -Infinity;
  for (const v of vals) { if (v < mn) mn = v; if (v > mx) mx = v; }
  const p = 2;
  const d = vals.map((v, i) => `${i ? "L" : "M"}${(p + ((w - 2 * p) * i) / (vals.length - 1)).toFixed(1)} ${(h - p - ((h - 2 * p) * (v - mn)) / (mx - mn || 1)).toFixed(1)}`).join("");
  return `<svg class="sp ${up ? "up" : "dn"}" viewBox="0 0 ${w} ${h}" aria-hidden="true"><path d="${d}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
}

/** Phase 5 (§5.2) — the data-status chip. Until this phase every hero
 * asserted LIVE unconditionally, including monthly benchmark series,
 * manual entries and stale values; the plan's taxonomy forbids calling
 * indicative or estimated data a live quote. The backend now ships an
 * explicit `status` per price (data-quality.js); this renderer also
 * derives the same verdict from src/stale so a build against an older
 * backend snapshot stays honest. Labels reuse the dict keys that exist
 * in all 97 languages: kw.live for a fresh feed value, ui.delayed for
 * everything that is not one (the monthly loader's own contract is
 * "shown as delayed rather than live"). */
export function statusChipHtml(lang: Lang, it: Data["items"][string] | undefined, data?: Data): string {
  if (!it || it.price == null) return "";
  const src = String(it.src || "");
  // 0620: the status test was a denylist of four values, so the
  // taxonomy's own "unavailable" (openapi enum) — and any unknown,
  // mis-cased or non-string status in a malformed payload — fell
  // through to the LIVE pulse, the one verdict the taxonomy says is
  // earned only by a fresh feed value. Fail closed instead: a status
  // that is present must name a fresh class (real-time /
  // near-real-time, plus derived — a cross computed from fresh inputs,
  // live as before) or the chip is the delayed label. An absent status
  // (older backend snapshot) keeps deriving from src/stale as before.
  void src;
  const delayed = isDelayedItem(it, data);
  if (!delayed) return `<span class="chip lv"><span class="lv-dot"></span>${kwOf(lang, "live")}</span>`;
  const day = data ? isoDay(stampMsOf(it, data)) : isoDay(typeof it.t === "number" && it.t > 0 ? it.t : null);
  return `<span class="chip k">${t(lang, "delayed")}${day ? ` · ${day}` : ""}</span>`;
}

/** Edge fresh-price placeholders (Phase 2 slice D): build-time markers the
 *  Pages Function (web/functions/_middleware.js) rewrites with the freshest
 *  snapshot figure so crawlers/AI fetchers do not read the ~3h-old baked
 *  price. Attributes carry everything conversion needs (symbol, mode,
 *  currency, unit factor, language) — the edge holds no catalog copy.
 *  Administered/benchmark heroes are excluded: their lead figure is a
 *  verified local/board price or a labelled benchmark, never a converted
 *  spot figure the edge may silently refresh. */
export function edgeAttrs(c: Ctx, mode: "local" | "global"): string {
  const { lang, country, asset, unit } = c;
  if (asset.pricing !== "market") return "";
  const factor = asset.units.find((u) => u.key === unit)?.f;
  const m = !hasFx(asset) ? "raw" : mode;
  const parts = [
    `data-edge-price`, `data-edge-sym="${asset.sym}"`, `data-edge-mode="${m}"`,
    `data-edge-lang="${bcpOf(lang)}"`,
  ];
  if (m === "local") parts.push(`data-edge-cur="${country.cur}"`);
  if (m === "local" && asset.nativeCur) parts.push(`data-edge-native="${asset.nativeCur}"`);
  if (m !== "raw" && factor != null && Number.isFinite(factor)) parts.push(`data-edge-factor="${factor}"`);
  return " " + parts.join(" ");
}

export function renderHero(c: Ctx) {
  const { lang, country, asset, unit } = c;
  const it = c.data.items[asset.sym];
  const price = local(c, asset, unit);
  const units = unitsFor(asset, country);
  const seg = units.length > 1
    ? `<div class="seg" role="group" aria-label="${t(lang, "calc_unit")}">${units.map((u) => `<button type="button" data-unit="${u}" class="${u === unit ? "on" : ""}" aria-pressed="${u === unit}">${unitLabel(lang, u)}</button>`).join("")}</div>` : "";
  const usd = it?.price;
  // Audit 2026-12-17 (lane 4 #1): baked HTML can sit for days, so the
  // chip beside the price carries the figure's own stamp (date + UTC
  // time) instead of a bare "Updated" that reads as "now" forever.
  // data-stamp-ms lets the page downgrade the LIVE chip client-side
  // when the baked stamp is old at view time, before any live poll
  // succeeds; after a successful poll live.ts re-asserts its label.
  const stampMs = stampMsOf(it, c.data);
  const stampText = absStamp(stampMs);
  const upd = stampText ? t(lang, "updated", { t: stampText }) : "";
  const per = hasFx(asset) && !asset.nativeCur ? ` · ${t(lang, "per", { u: unitLabel(lang, unit) })}` : "";
  // Phase 5 (§5.2): the status chip states the price's actual data
  // status — the LIVE pulse is earned only by a fresh feed value.
  const live = statusChipHtml(lang, it, c.data);
  // No daily change in the payload is "unavailable as of <date>", never
  // a bare "— today" (Egypt gold, audit lane 2 #12b).
  const todayChip = it?.changePct != null && Number.isFinite(it.changePct)
    ? `<span class="chip n ${cls(it.changePct)}">${arrow(it.changePct)}${pct(lang, it.changePct)} ${t(lang, "today")}</span>`
    : ""; // status + stamp chips beside it already say delayed + date
  const updChip = upd ? `<span class="chip k" data-updated${stampMs ? ` data-stamp-ms="${stampMs}" data-delayed-label="${t(lang, "delayed")}"` : ""}${asset.pricing === "market" ? ` data-edge-price data-edge-sym="${asset.sym}" data-edge-mode="raw" data-edge-lang="${bcpOf(lang)}" data-edge-tpl="${escHtml(t(lang, "updated", { t: "{t}" }))}"` : ""}>${upd}</span>` : "";
  // Phase B (honesty labelling): an administered asset's converted figure
  // is a wholesale futures benchmark (RBOB / heating-oil futures), not the
  // country's price — its hero caption is the benchmark-reference label,
  // never "local price". Where the costs track holds a VERIFIED local fuel
  // price for this country it leads the hero as the real local price
  // (source + as-of date, the costs-page pattern) and the benchmark is
  // demoted under it. Enforced at build time by
  // scripts/check-administered.mjs.
  const administered = asset.pricing === "administered";
  // Other-assets audit 2026-12-10: a wholesale-benchmark asset (CBOT
  // wheat, Henry Hub gas, LME/COMEX metals…) is captioned with the same
  // benchmark-reference label — the converted figure is not the country's
  // local price. Unlike administered assets it keeps the USD globox: the
  // benchmark in USD beside its conversion is exactly the honest pair.
  const benchmark = asset.pricing === "benchmark";
  // Local-fuel promotion parity: gasoline promotes the verified petrol95
  // price, heating-oil the verified kerosene/heating-gas-oil price (EU
  // Weekly Oil Bulletin heating gas oil via fetch-costs.py, Jordan
  // kerosene via costs-extra). Per-country conditional: no field, no
  // local block, benchmark labelling stands.
  const fuelField = administered ? ({ gasoline: "petrol95", "heating-oil": "kerosene" } as const)[asset.slug as "gasoline" | "heating-oil"] : undefined;
  const fuelRow = fuelField ? c.fuel : null;
  const localVal = fuelRow && fuelField ? fuelRow[fuelField] : null;
  let localFuelHtml = "";
  if (fuelRow && localVal != null) {
    // costs fuel values are per litre in the row's own currency. Convert to the
    // page currency (the costs.astro conv), then express it per the
    // catalog's canonical fuel unit (US gallon = 3.785411784 litres, the
    // constant the unit converter uses) so perUnit() reaches the selected
    // unit exactly through the Phase A litre/gallon unit factors.
    const perLitre = (localVal / (c.data.rates[fuelRow.cur] ?? NaN)) * rateOf(c);
    const v = perUnit(asset, perLitre * 3.785411784, unit);
    if (Number.isFinite(v)) {
      const tiers = fuelRow.tiers ?? [];
      const leadTier = tiers.find((tier) => tier.lead);
      const tierValue = (tier: FuelTier, value: number) =>
        perUnit(asset, ((value / (c.data.rates[tier.cur ?? fuelRow.cur] ?? NaN)) * rateOf(c)) * 3.785411784, unit);
      const otherTiers = tiers.filter((tier) => !tier.lead).map((tier) => {
        const shown = tier.range
          ? `${fmt(lang, tierValue(tier, tier.range[0]))}–${fmt(lang, tierValue(tier, tier.range[1]))}`
          : fmt(lang, tierValue(tier, tier.value ?? NaN));
        return `<li>${fuelTierLabel(lang, tier)}: <span class="n">${shown} ${curLabel(c)}</span></li>`;
      }).join("");
      const tierList = otherTiers ? `<ul class="k small" data-fuel-tiers style="margin:4px 0 0;padding-inline-start:18px">${otherTiers}</ul>` : "";
      const leadLabel = leadTier ? ` · ${fuelTierLabel(lang, leadTier)}` : "";
      // The local-price caption stays exactly ui.local_price (the
      // check-administered gate matches it verbatim); the lead tier's
      // label rides in its own span beside it, never inside the caption.
      localFuelHtml = `<div class="pwrap lfuel" data-local-fuel><div class="p n">${fmt(lang, v)}<small>${curLabel(c)}</small></div><span class="plabel loc">${t(lang, "local_price")}</span>${leadLabel ? `<span class="plabel tier">${leadLabel}</span>` : ""}${tierList}<div class="k small lsrc">${t(lang, "costs_asof", { date: fuelRow.date })} · ${t(lang, "costs_source", { src: sourceDbName(lang) })}</div></div>`;
    }
  }
  // Local vs global (stacked on mobile via .prices): the local price in the
  // primary text colour with a "local price" caption under it; the global
  // USD price in its own dark-navy box (.globox) — label + unit in one meta
  // column, the lime value nowrap beside them, so the value can never wrap
  // away from its label (the old free-flow layout let it drift to the far
  // side in RTL and readers mistook the local number for the global price).
  // In a USD country the local price IS the global price, so no second
  // block is shown. Administered assets get no globox: a second global
  // expression beside the benchmark caption (or a real local price) would
  // re-blur exactly the hierarchy Phase B fixes.
  const second = hasFx(asset) && !asset.nativeCur && usd != null && country.cur !== "USD" && !administered
    ? `<div class="pwrap globox"><div class="gmeta"><span class="plabel glob">${t(lang, "global_price")}</span><span class="gunit">${t(lang, "per", { u: unitLabel(lang, unit) })} · USD</span></div><div class="p2 n globv"${edgeAttrs(c, "global")} data-edge-prefix="$">$${fmt(lang, perUnit(asset, usd, unit))}</div></div>`
    : "";
  let chips: string;
  if (asset.kind === "precious" && usd != null) {
    // The other anchor unit (gram when ounce is showing, ounce when gram
    // is) is demoted to the chips row.
    const alt = unit === "gram" ? "ounce" : "gram";
    chips = `${todayChip}<span class="chip n">${t(lang, "per", { u: unitLabel(lang, alt) })} ${fmt(lang, local(c, asset, alt))} ${country.cur}</span>${live}${updChip}`;
  } else if (hasFx(asset) && !asset.nativeCur && usd != null) {
    chips = `${todayChip}${live}${updChip}`;
  } else {
    const ref = asset.nativeCur && usd ? `<span class="chip n">${asset.nativeCur} ${fmt(lang, usd)}</span>` : "";
    chips = `${todayChip}${ref}${live}${updChip}`;
  }
  // On the home view the hero is a doorway to the full gold page: the asset
  // name and the price itself link to /{lang}/{cc}/gold/. The [data-price]
  // flash logic in live.ts targets the attribute, so it works on the anchor.
  const nameHtml = `${assetName(lang, asset)}${per} · ${countryName(lang, country.code)}${benchmark && asset.benchmarkOrigin ? ` · ${asset.benchmarkOrigin}` : ""}`;
  const priceInner = `${fmt(lang, price)}<small>${curLabel(c)}</small>`;
  const priceBlock = c.heroHref ? `<a class="p n plink" data-price${edgeAttrs(c, "local")} data-edge-suffix="${escHtml(`<small>${curLabel(c)}</small>`)}" href="${c.heroHref}">${priceInner}</a>` : `<div class="p n" data-price${edgeAttrs(c, "local")} data-edge-suffix="${escHtml(`<small>${curLabel(c)}</small>`)}">${priceInner}</div>`;
  // Visible byline in the hero (Phase 4, §4.5 / gap 2.3): publisher name +
  // the plain "Updated" label. The full publication date that used to ride
  // here was removed with every other update timestamp at the owner's
  // order — the dateline carries no date and no age any more.
  // Moved here from the Phase-8-staged ai_discovery patch, whose render.ts
  // hunk is spent — Phase 8 must not re-apply it.
  const byline = upd ? `<div class="k small byline">${brandName(lang)} · ${upd}</div>` : "";
  // Exactly one <h1> per page (Phase 4, §4.2): on the home view AssetPage
  // already emits the page's sr-only <h1> (its title), so the hero name —
  // a doorway link to the gold page there — renders as a plain div. On
  // asset views the hero name IS the page's <h1>.
  // The local price's currency code rides inside the price itself (the
  // <small> in priceInner); the old free-floating code label above the
  // number duplicated it and read as a stray line. The code stays on top
  // only where it IS the pair identifier (forex, where curLabel is empty),
  // and the local price is captioned under the number instead.
  const topLabel = curLabel(c) ? "" : `<span class="plabel">${asset.code}</span>`;
  const nameTag = c.heroHref ? "div" : "h1";
  // Search-intent H1 (visibility fix 2026-12-23): the asset page H1 is the
  // page title phrase ("Gold price in Saudi Arabia today | per gram in
  // Saudi riyal (SAR) | Karat 21"), not the label fragment "Gold · per gram
  // · Saudi Arabia". AssetPage passes it via ctx.h1 (and boot, so live.ts
  // re-renders keep it); the home doorway link keeps the short label.
  const h1Html = c.h1 ? c.h1.replace(/&/g, "&amp;").replace(/</g, "&lt;") : nameHtml;
  return `<div class="hh"><${nameTag} class="k">${c.heroHref ? `<a class="hname" href="${c.heroHref}">${nameHtml}</a>` : h1Html}</${nameTag}>${seg}</div>
<div class="prices">${localFuelHtml}<div class="pwrap">${topLabel}${priceBlock}${administered || benchmark ? `<span class="plabel bench">${t(lang, "benchmark_reference")}</span>${benchmark && asset.benchmarkOrigin ? `<span class="plabel origin">${asset.benchmarkOrigin}</span>` : ""}` : `<span class="plabel loc">${t(lang, "local_price")}</span>`}</div>${second}</div>
<div class="chips">${chips}</div>${byline}`;
}

/** spot price by weight for the precious metals (the only assets quoted per
    gram/ounce/kilo): pure spot in USD and in the page currency, computed from
    the page snapshot — no retail data involved, so it renders in every
    country. No VISIBLE section title: the table speaks through its column
    headers (bar_size / global_price / currency code), so no new dict key is
    needed — but the section still carries an sr-only <h2> (W3C "section
    lacks heading" warning on the gold pages), reusing coin_weight. */
export function renderWeights(c: Ctx) {
  const { lang, country, asset, data } = c;
  const keys = asset.units.map((u) => u.key);
  if (!keys.includes("gram") || !keys.includes("ounce") || !keys.includes("kilo")) return "";
  const usd = data.items[asset.sym]?.price;
  const perGramUsd = usd != null ? perUnit(asset, usd, "gram") : null;
  const perGramLocal = local(c, asset, "gram");
  if (perGramUsd == null || perGramLocal == null) return "";
  const rowsDef: { label: string; g: number }[] = [
    { label: `1 ${t(lang, "u_gram")}`, g: 1 },
    { label: `2.5 ${t(lang, "u_gram")}`, g: 2.5 },
    { label: `5 ${t(lang, "u_gram")}`, g: 5 },
    { label: `10 ${t(lang, "u_gram")}`, g: 10 },
    { label: `50 ${t(lang, "u_gram")}`, g: 50 },
    { label: `1 ${t(lang, "u_ounce")}`, g: TROY_OZ_G },
    { label: `100 ${t(lang, "u_gram")}`, g: 100 },
    { label: `500 ${t(lang, "u_gram")}`, g: 500 },
    { label: `1 ${t(lang, "u_kilo")}`, g: 1000 },
    // The 5 kg bar is a gold/silver market size; platinum and palladium are
    // not traded in 5 kg bars, so the row stops at 1 kg for them.
    ...(asset.sym === "GOLD" || asset.sym === "SILVER" ? [{ label: `5 ${t(lang, "u_kilo")}`, g: 5000 }] : []),
  ];
  const rowHtml = rowsDef.map(({ label, g }) => `<tr><th scope="row">${label}</th><td class="n">${fmt(lang, perGramUsd * g)}</td><td class="n">${fmt(lang, perGramLocal * g)}</td></tr>`);
  return `<h2 class="sr-only">${t(lang, "coin_weight")} · ${assetName(lang, asset)}</h2>${tblRegion(`${t(lang, "coin_weight")} · ${assetName(lang, asset)}`)}<table><thead><tr><th scope="col">${t(lang, "coin_weight")}</th><th scope="col" class="n">${t(lang, "global_price")} · USD</th><th scope="col" class="n">${t(lang, "price")} · ${country.cur}</th></tr></thead><tbody>${rowHtml.join("")}</tbody></table></div>`;
}

const gramsOf = (k: string) => parseFloat(k);
// Local retail data is shown only when it is at least medium confidence (several sources); low-confidence files stay as research notes.
const usable = (r: Retail | null): r is Retail => !!r && r.confidence !== "low";
export function renderBars(c: Ctx) {
  const { lang, country, asset, retail } = c;
  const rule = usable(retail) && (asset.sym === "GOLD" ? retail.gold : asset.sym === "SILVER" ? retail.silver : null);
  const g = local(c, asset, "gram");
  if (!rule || g == null) return "";
  const sizes = Object.entries(rule.barPremiumPct).sort((a, b) => gramsOf(a[0]) - gramsOf(b[0]));
  if (sizes.length < 3) return "";
  const bb = rule.barBuybackDiscountPct?.typical;
  // No blank sell cells: without a researched buyback discount the
  // sell-to-dealer column shows the melt value (pure metal content at the
  // global price), marked † and declared in the note as the global price,
  // not a dealer quote. Buy-from-dealer is melt plus the premium shown.
  const rows = sizes.map(([k, prem]) => {
    const gr = gramsOf(k);
    const { buy, sell, sellIsMelt } = barBuySell({ melt: g * gr, premiumPct: prem, buybackDiscountPct: bb });
    return `<tr><th scope="row">${gr === 31.1 ? "1 " + t(lang, "u_ounce") : k.replace("g", " " + t(lang, "u_gram"))}</th><td class="n">${fmt(lang, buy)}</td><td class="n">${fmt(lang, sell)}${sellIsMelt ? " †" : ""}</td><td class="n">${prem < 0 ? "" : "+"}${fmt(lang, prem, 1)}%</td></tr>`;
  }).join("");
  const sellNote = bb != null ? t(lang, "used_note") : t(lang, "bar_sell_melt_note");
  return `<section class="card"><h2>${t(lang, "bars_title", { a: assetName(lang, asset), cur: country.cur })}</h2>${tblRegion(t(lang, "bars_title", { a: assetName(lang, asset), cur: country.cur }))}<table><thead><tr><th scope="col">${t(lang, "bar_size")}</th><th scope="col" class="n">${t(lang, "bar_buy")}</th><th scope="col" class="n">${t(lang, "bar_sell")}</th><th scope="col" class="n">${t(lang, "bar_prem")}</th></tr></thead><tbody>${rows}</tbody></table></div><div class="k small">${t(lang, "bars_note")} ${sellNote} ${tp(lang, "retail_basis", retail!.sources.length, { d: retail!.verifiedAt })}</div></section>`;
}

export function renderUsed(c: Ctx) {
  const { lang, country, asset, retail } = c;
  // Wherever the combined shop table renders, it presents the used buyback
  // figures itself — this table steps aside (exactly one presentation of
  // each number).
  if (asset.sym !== "GOLD" || !usable(retail) || !retail.gold.usedGoldDiscountPct || shopBases(c) != null) return "";
  const g = local(c, asset, "gram");
  if (g == null) return "";
  const d = retail.gold.usedGoldDiscountPct.typical;
  const rows = [24, 22, 21, 18, 14].map((k) => `<tr${k===21?' class="hl"':""}><th scope="row">${k}K</th><td class="n">${fmt(lang, g * (k / 24))}</td><td class="n">${fmt(lang, g * (k / 24) * (1 - d / 100))}</td></tr>`).join("");
  return `<section class="card"><h2>${t(lang, "used_title", { a: assetName(lang, asset), cur: country.cur })}</h2>${tblRegion(t(lang, "used_title", { a: assetName(lang, asset), cur: country.cur }))}<table><thead><tr><th scope="col">${t(lang, "karat")}</th><th scope="col" class="n">${t(lang, "global_price")}</th><th scope="col" class="n">${t(lang, "used_col")}</th></tr></thead><tbody>${rows}</tbody></table></div><div class="k small">${t(lang, "used_note")}</div></section>`;
}

/** Estimate bases for the combined shop table: the country's own researched
    figures first; where a figure is missing, the global median across
    researched countries (c.basis, computed server-side and passed in Ctx/boot), flagged via the *FromMedian
    markers so the footnote discloses it. Returns null when the country has
    no gold retail data in any form, or when neither side has any basis at
    all — the table then does not render. */
function shopBases(c: Ctx) {
  const { asset, retail } = c;
  if (asset.sym !== "GOLD" || !retail?.gold) return null;
  const gold = retail.gold;
  const hasGoldData = gold.makingPct != null || gold.usedGoldDiscountPct != null || Object.keys(gold.barPremiumPct ?? {}).length > 0 || gold.vatJewelryPct != null;
  if (!hasGoldData) return null;
  const newPrem = gold.makingPct?.typical ?? (c.basis ?? { makingMedianPct: null, usedMedianPct: null, researchedCountries: 0 }).makingMedianPct;
  const usedDisc = gold.usedGoldDiscountPct?.typical ?? (c.basis ?? { makingMedianPct: null, usedMedianPct: null, researchedCountries: 0 }).usedMedianPct;
  if (newPrem == null && usedDisc == null) return null;
  return {
    gold,
    newPrem,
    usedDisc,
    newFromMedian: gold.makingPct == null && newPrem != null,
    usedFromMedian: gold.usedGoldDiscountPct == null && usedDisc != null,
    countryFigure: gold.makingPct != null || gold.usedGoldDiscountPct != null,
  };
}

// 0915: vatJewelryPct null is unevidenced, not an evidenced 0% —
// check-retail allows "number 0-40 or null" and update-retail seeds
// null for a new country, while making-calc applies VAT "only when
// evidenced (vatPct non-null)" and the tax calculator hides the VAT
// row. The shop table, before-you-buy spread and sidebar estimate
// defaulted null to 0, printing melt+making as the retail/buy figure
// indistinguishable from a researched zero-VAT country. Only a
// finite non-negative rate is evidenced; unknown VAT omits the
// VAT-bearing figure (declared melt † / no spread line / no est
// block) instead of inventing 0%.
const evidencedVat = (v: number | null | undefined): number | null =>
  typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : null;

/** combined shop table for gold: the price of buying new (melt + making
    charge + jewellery VAT — the sidebar estimate-card formula per karat)
    next to the buyback price of used gold (renderUsed's formula), per
    karat. Renders wherever the country has gold retail data in any form;
    each side falls back to the disclosed global median basis when the
    country lacks the figure. Where it renders it supersedes the used
    table and the sidebar estimate card. */
export function renderShopTable(c: Ctx) {
  const { lang, country, asset, retail } = c;
  const b = shopBases(c);
  if (!b) return "";
  const g = local(c, asset, "gram");
  if (g == null) return "";
  const vat = evidencedVat(b.gold.vatJewelryPct);
  const vatOnMaking = b.gold.vatJewelryOnMakingOnly === true;
  // No blank cells: a side with no premium/discount basis at all repeats
  // the melt value (pure gold at the global price) marked †, declared in
  // the note — never presented as a researched shop/buyback figure.
  // 0915: unknown VAT takes the same declared melt † on the new side.
  let meltFallback = false;
  const rows = [24, 22, 21, 18, 14].map((k) => {
    const melt = g * (k / 24);
    if (b.newPrem == null || b.usedDisc == null || vat == null) meltFallback = true;
    const nw = b.newPrem != null && vat != null ? fmt(lang, vatOnMaking ? melt * (1 + b.newPrem / 100) + melt * (b.newPrem / 100) * (vat / 100) : melt * (1 + b.newPrem / 100) * (1 + vat / 100)) : `${fmt(lang, melt)} †`;
    const us = b.usedDisc != null ? fmt(lang, melt * (1 - b.usedDisc / 100)) : `${fmt(lang, melt)} †`;
    return `<tr${k===21?' class="hl"':""}><th scope="row">${k}K</th><td class="n">${nw}</td><td class="n">${us}</td></tr>`;
  });
  const rowsHtml = rows.join("");
  let note = `${t(lang, "est_note")} ${t(lang, "used_note")}`;
  if (b.countryFigure) note += ` ${tp(lang, "retail_basis", retail!.sources.length, { d: retail!.verifiedAt })}`;
  if (b.newFromMedian) note += ` ${t(lang, "est_median_making", { p: fmt(lang, (c.basis ?? { makingMedianPct: null, usedMedianPct: null, researchedCountries: 0 }).makingMedianPct!, 1) })}`;
  if (b.usedFromMedian) note += ` ${t(lang, "est_median_used", { p: fmt(lang, (c.basis ?? { makingMedianPct: null, usedMedianPct: null, researchedCountries: 0 }).usedMedianPct!, 1) })}`;
  if (meltFallback) note += ` † ${t(lang, "est_size_note")}`;
  return `<section class="card"><h2>${t(lang, "shop_title", { a: assetName(lang, asset), cur: country.cur })}</h2>${tblRegion(t(lang, "shop_title", { a: assetName(lang, asset), cur: country.cur }))}<table class="ptbl"><thead><tr><th scope="col">${t(lang, "karat")}</th><th scope="col" class="n">${t(lang, "est_retail")} · ${country.cur}</th><th scope="col" class="n">${t(lang, "used_col")} · ${country.cur}</th></tr></thead><tbody>${rowsHtml}</tbody></table></div><div class="k small">${note}</div></section>`;
}

/** Local market board gold price (association / official / market publisher,
    data/gold-premium/<CC>.json) beside the spot-derived gram price, with the
    board-vs-spot difference. The board figure is an observed, dated, sourced
    fact — unlike the estimated shop table it is not computed from spot. In
    every shipped market the board price EXCLUDES the making charge
    (المصنعية and its verified local equivalents: الأجرة in Jordan, işçilik
    in Türkiye, making charges in India/Pakistan), so the difference column
    is board margin vs spot, never the consumer making charge; the note says
    so in the page language and names the local term. Where a making-charge
    range is evidenced it renders as its own line with its source. */
export function renderGoldPremium(c: Ctx) {
  const { lang, country, asset, gp } = c;
  if (asset.sym !== "GOLD" || !gp) return "";
  const g = local(c, asset, "gram");
  if (g == null) return "";
  const term = lang === "ar" ? (gp.termAr ?? gp.term) : lang === "en" ? gp.termEn : t(lang, "lg_making"); // full-review 2026-12-22: gp.term is the Arabic/local term; never inject it into other languages
  const perGram = (v: number) => (gp.quotedUnit === "tola" ? v / 11.6638 : v);
  const conv = (v: number) => (v / (c.data.rates[gp.cur] ?? NaN)) * rateOf(c);
  const karats = Object.keys(gp.grams).map(Number).sort((a, b) => b - a);
  const rows = karats.map((k) => {
    const board = conv(perGram(gp.grams[String(k)]));
    const spot = g * (k / 24);
    if (!Number.isFinite(board)) return "";
    const diff = board - spot;
    const pctv = spot ? (diff / spot) * 100 : 0;
    return `<tr${k===21?' class="hl"':""}><th scope="row">${k}K</th><td class="n">${fmt(lang, board)}</td><td class="n">${fmt(lang, spot)}</td><td class="n">${diff >= 0 ? "+" : "−"}${fmt(lang, Math.abs(diff))} (${diff >= 0 ? "+" : "−"}${fmt(lang, Math.abs(pctv), 1)}%)</td></tr>`;
  }).join("");
  if (!rows) return "";
  let note = t(lang, gp.includesMaking ? "gp_note_incl" : "gp_note_excl", { term });
  if (gp.range) note += ` ${t(lang, "gp_range", { term, range: gpRangeLabel(c) })}`;
  if (gp.wedge && (lang === "en" || (lang === "ar" && gp.wedge.whyAr))) note += ` ${t(lang, "gp_wedge", { why: lang === "ar" && gp.wedge.whyAr ? gp.wedge.whyAr : gp.wedge.why, date: gp.wedge.date, src: sourceDbName(lang) })}`; // pages close-out: wedge why is English-only (whyAr for ar); do not leak it into other languages
  note += ` ${t(lang, "costs_asof", { date: gp.date })}${ageLabel(lang, gp.date, c.data.updated) ? ` (${ageLabel(lang, gp.date, c.data.updated)})` : ""} · ${t(lang, "costs_source", { src: sourceDbName(lang) })}`;
  return `<section class="card"><h2>${t(lang, "gp_title", { country: countryName(lang, country.code) })}</h2>${tblRegion(t(lang, "gp_title", { country: countryName(lang, country.code) }))}<table class="ptbl"><thead><tr><th scope="col">${t(lang, "karat")}</th><th scope="col" class="n">${t(lang, "gp_board")} · ${country.cur}</th><th scope="col" class="n">${t(lang, "global_price")} · ${country.cur}</th><th scope="col" class="n">${t(lang, "gp_diff")} · ${country.cur}</th></tr></thead><tbody>${rows}</tbody></table></div><div class="k small">${note}</div></section>`;
}


/** Local making-charge term in the page language: the verified per-market
    term where a board row exists (المصنعية / الأجرة / işçilik / making
    charges), else the generic dictionary term. Never assumed per market. */
const makingTerm = (c: Ctx) => {
  const { lang, gp } = c;
  return gp ? (lang === "ar" ? (gp.termAr ?? gp.term) : lang === "en" ? gp.termEn : t(lang, "lg_making")) : t(lang, "lg_making");
};

/** Evidenced making-charge range as printed text, in the range's own
    currency/unit (the calculator converts it; the note quotes it as-is). */
function gpRangeLabel(c: Ctx): string {
  const { lang, gp } = c;
  const r = gp!.range!;
  return r.unit === "pct" ? `${fmt(lang, r.min)}–${fmt(lang, r.max)}%`
    : `${fmt(lang, r.min)}–${fmt(lang, r.max)} ${gp!.cur}${r.unit === "per_tola" ? " / tola" : ` / ${t(lang, "u_gram")}`}`;
}

/** Board gram prices by karat, converted to the page currency per gram
    (tola-quoted boards divided out). Null where no board row exists. */
function boardGrams(c: Ctx): Record<string, number> | null {
  const { country, gp } = c;
  if (!gp) return null;
  const conv = (v: number) => ((gp.quotedUnit === "tola" ? v / 11.6638 : v) / (c.data.rates[gp.cur] ?? NaN)) * rateOf(c);
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(gp.grams)) {
    const cv = conv(v);
    if (Number.isFinite(cv) && cv > 0) out[k] = cv;
  }
  return Object.keys(out).length ? out : null;
}

/** Factor basis for the estimated shop gram, in order: the country's own
    researched making charge, else its researched 1 g bar premium (an all-in
    dealer figure — no VAT added on top), else the disclosed global median
    making charge. The kind drives the footnote declaration; a median is
    never presented as local researched data. */
function gramFactor(c: Ctx): { pct: number; kind: "making" | "bar" | "median"; applyVat: boolean } | null {
  const gold = c.retail?.gold;
  if (gold?.makingPct) return { pct: gold.makingPct.typical, kind: "making", applyVat: true };
  const bar1g = gold?.barPremiumPct?.["1g"];
  if (bar1g != null) return { pct: bar1g, kind: "bar", applyVat: false };
  if ((c.basis ?? { makingMedianPct: null, usedMedianPct: null, researchedCountries: 0 }).makingMedianPct != null) return { pct: (c.basis ?? { makingMedianPct: null, usedMedianPct: null, researchedCountries: 0 }).makingMedianPct, kind: "median", applyVat: true };
  return null;
}

/** «سعر جرام الذهب في بلدك» — the local gram section on gold country pages.
    One section, three clearly separated gram figures per karat: the observed
    board price (dated, sourced, excludes the making charge — the
    renderGoldPremium figure), the spot-derived gram price, and the factor
    estimate (labelled, factor % declared in the footnote — the
    renderShopTable figure, with its used-buyback column kept).
    Supersedes the former separate cards so no number is presented twice.
    The melt-value bar ladder table was removed entirely at the owner's
    order (2026-12-11) — do not re-add it. */
export function renderLocalGram(c: Ctx) {
  const { lang, country, asset, retail, gp } = c;
  if (asset.sym !== "GOLD") return "";
  const spot24 = local(c, asset, "gram");
  if (spot24 == null) return "";
  const board = boardGrams(c);
  const factor = gramFactor(c);
  const vat = retail?.gold.vatJewelryPct ?? null;
  const vatOnMaking = retail?.gold.vatJewelryOnMakingOnly === true;
  const usedDisc = shopBases(c)?.usedDisc ?? null;
  const karats = [...new Set([24, 21, 18, 14, ...Object.keys(board ?? {}).map(Number)])];
  const rows = localGramRows({
    spot24, board, karats,
    factorPct: factor?.pct ?? null, factorApplyVat: factor?.applyVat,
    vatPct: vat, vatOnMakingOnly: vatOnMaking, usedDiscPct: usedDisc,
  });
  const hasBoard = rows.some((r) => r.board != null);
  const hasEst = rows.some((r) => r.estimate != null);
  const hasUsed = rows.some((r) => r.used != null);
  // Karats the board does not publish (e.g. SA publishes 24/22 only) are
  // filled in the local-market column with the purity-scaled estimate
  // from the board's anchor karat, marked † and declared in the note —
  // same basis as the board column, not an observed board price, and
  // distinct from the factor estimate column (making charge + tax).
  const boardEstAnchor = rows.find((r) => r.boardEst != null)?.boardEstAnchor ?? null;
  const boardCell = (r: (typeof rows)[number]) => r.board != null ? fmt(lang, r.board)
    : r.boardEst != null ? `${fmt(lang, r.boardEst)} †` : "—";
  const rowsHtml = rows.map((r) => `<tr${r.k===21?' class="hl"':""}><th scope="row">${r.k}K</th>${hasBoard ? `<td class="n">${boardCell(r)}</td>` : ""}<td class="n">${fmt(lang, r.spot)}</td>${hasEst ? `<td class="n">${r.estimate != null ? fmt(lang, r.estimate) : "—"}</td>` : ""}${hasUsed ? `<td class="n">${r.used != null ? fmt(lang, r.used) : "—"}</td>` : ""}</tr>`).join("");
  const term = makingTerm(c);
  let note = "";
  if (gp && hasBoard) {
    // The excl/incl sentence rides in the prominent estimate explanation
    // above the table when that renders; do not repeat it in the footnote.
    if (!(factor && hasEst && !gp.includesMaking)) note += t(lang, gp.includesMaking ? "gp_note_incl" : "gp_note_excl", { term });
    if (gp.range) note += ` ${t(lang, "gp_range", { term, range: gpRangeLabel(c) })}`;
    if (gp.wedge && (lang === "en" || (lang === "ar" && gp.wedge.whyAr))) note += ` ${t(lang, "gp_wedge", { why: lang === "ar" && gp.wedge.whyAr ? gp.wedge.whyAr : gp.wedge.why, date: gp.wedge.date, src: sourceDbName(lang) })}`;
    note += ` ${t(lang, "costs_asof", { date: gp.date })}${ageLabel(lang, gp.date, c.data.updated) ? ` (${ageLabel(lang, gp.date, c.data.updated)})` : ""} · ${t(lang, "costs_source", { src: sourceDbName(lang) })}`;
  }
  if (boardEstAnchor != null) note += `${note ? " " : ""}${t(lang, "lg_board_est_note", { a: boardEstAnchor })}`;
  let estExplain = "";
  if (factor && hasEst) {
    const p = fmt(lang, factor.pct, 1);
    const vatDecl = vat != null && vat > 0
      ? t(lang, vatOnMaking ? "lg_factor_vat_making" : "lg_factor_vat_full", { p, v: fmt(lang, vat, 1) })
      : t(lang, "lg_factor", { p });
    const decl = factor.kind === "bar" ? t(lang, "lg_factor_bar", { p })
      : factor.kind === "median" ? `${vatDecl} ${t(lang, "est_median_making", { p })}`
      : vatDecl;
    // Prominent, above the table: what the estimate column includes and
    // why it is not comparable with the board/global columns beside it.
    estExplain = `<p class="k"><strong>${t(lang, "local_estimate")}:</strong> ${decl} ${t(lang, "est_note")}${hasBoard && gp && !gp.includesMaking ? ` ${t(lang, "gp_note_excl", { term })}` : ""}</p>`;
  }
  const countryFigure = factor?.kind === "making" || factor?.kind === "bar" || retail?.gold.usedGoldDiscountPct != null;
  if (countryFigure && retail) note += ` ${tp(lang, "retail_basis", retail.sources.length, { d: retail.verifiedAt })}`;
  if (hasUsed) note += ` ${t(lang, "used_note")}`;
  return `<section class="card" id="localgram"><h2>${t(lang, "lg_title", { country: countryName(lang, country.code) })}</h2>${estExplain}${tblRegion(t(lang, "lg_title", { country: countryName(lang, country.code) }))}<table class="ptbl"><thead><tr><th scope="col">${t(lang, "karat")}</th>${hasBoard ? `<th scope="col" class="n">${t(lang, "gp_board")} · ${country.cur}</th>` : ""}<th scope="col" class="n">${t(lang, "global_price")} · ${country.cur}</th>${hasEst ? `<th scope="col" class="n">${t(lang, "local_estimate")} · ${country.cur}</th>` : ""}${hasUsed ? `<th scope="col" class="n">${t(lang, "used_col")} · ${country.cur}</th>` : ""}</tr></thead><tbody>${rowsHtml}</tbody></table></div><div class="k small">${note}</div></section>`;
}

/** Interactive making-charge calculator, rendered once (static) under the
    local gram section: live.ts recomputes the breakdown and refreshes the
    spot-derived prefill on each poll, but never re-renders this card, so
    visitor input survives polls. The gram price is prefilled from the board
    where the board publishes the selected karat (dated, editable), else
    spot-derived at that karat. The making-charge slider exists only where
    an evidenced range exists; elsewhere the field is manual entry with the
    declared factor % as its starting value. The VAT toggle renders only
    where a researched jewelry VAT exists. All outputs are estimates and
    labelled as such (lg_total + est_note). */
export function renderMakingCalc(c: Ctx) {
  const { lang, country, asset, retail, gp } = c;
  if (asset.sym !== "GOLD") return "";
  const spot24 = local(c, asset, "gram");
  if (spot24 == null) return "";
  const board = boardGrams(c);
  const karats = [24, 21, 18, 14];
  const defK = karats.includes(retail?.defaultKarat ?? 0) ? retail!.defaultKarat! : 21;
  const defPrice = board?.[String(defK)] ?? karatGramPrice(spot24, defK);
  const fx = gp ? rateOf(c) / (c.data.rates[gp.cur] ?? NaN) : NaN; // 0900: no gp/range -> no fx, never parity 1
  const factor = gramFactor(c);
  const factorPct = factor && factor.kind !== "bar" ? factor.pct : null;
  const bounds = makingBoundsPerGram(gp?.range, defPrice, fx);
  const defMaking = defaultMakingPerGram({ range: gp?.range, gramPrice: defPrice, fx, factorPct });
  const vat = retail?.gold.vatJewelryPct ?? null;
  const vatOnMaking = retail?.gold.vatJewelryOnMakingOnly === true;
  const term = makingTerm(c);
  const init = calcMaking({ weightG: 10, gramPrice: defPrice, makingPerGram: defMaking, vatPct: vat, vatOnMakingOnly: vatOnMaking, vatOn: vat != null });
  const payload = JSON.stringify({
    cur: country.cur, spot24, board, range: gp?.range ?? null, fx: Number.isFinite(fx) && fx > 0 ? fx : null, // 0900: ship null, not invented 1
    factorPct, vatPct: vat, vatOnMakingOnly: vatOnMaking,
    srcBoard: gp ? t(lang, "lg_price_board", { date: gp.date }) : "", srcSpot: t(lang, "lg_price_spot"),
  }).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
  const num = (v: number) => String(Math.round(v * 10000) / 10000);
  const step = bounds ? num(Math.max((bounds.max - bounds.min) / 100, 0.01)) : "any";
  const sliderLabel = gp?.range ? t(lang, "gp_range", { term, range: gpRangeLabel(c) }) : t(lang, "lg_making_g", { term, cur: country.cur });
  const slider = bounds
    ? `<label for="mk-r">${sliderLabel}<input id="mk-r" type="range" min="${num(bounds.min)}" max="${num(bounds.max)}" step="${step}" value="${num(defMaking)}" aria-label="${sliderLabel}"></label>`
    : "";
  const vatRow = vat != null && vat > 0
    ? `<label><input id="mk-vat" type="checkbox" checked> ${t(lang, "tax_vat")} ${fmt(lang, vat, 1)}%</label>`
    : "";
  const vatOut = vat != null && vat > 0
    ? `<div class="row"><span class="k">${t(lang, "tax_vat")}</span><span class="n" id="mk-vatamt">${fmt(lang, init.vat)} ${country.cur}</span></div>`
    : "";
  let note = t(lang, "est_note");
  if (gp?.range) note += ` ${t(lang, "gp_range", { term, range: gpRangeLabel(c) })}`;
  if (gp && board) note += ` ${t(lang, "costs_source", { src: sourceDbName(lang) })}`;
  return `<section class="card" id="makingcalc" data-mk="${payload}"><h2>${t(lang, "lg_calc_title", { term })}</h2>
<div class="conv"><label for="mk-k">${t(lang, "calc_karat")}<select id="mk-k">${karats.map((k) => `<option value="${k}"${k === defK ? " selected" : ""}>${k}K</option>`).join("")}</select></label>
<label for="mk-w">${t(lang, "calc_weight")} (${t(lang, "u_gram")})<input id="mk-w" type="number" inputmode="decimal" value="10" min="0" step="any"></label>
<label for="mk-p">${t(lang, "lg_price", { cur: country.cur })}<input id="mk-p" type="number" inputmode="decimal" value="${num(defPrice)}" min="0" step="any" aria-describedby="mk-src"></label>
<label for="mk-m">${t(lang, "lg_making_g", { term, cur: country.cur })}<input id="mk-m" type="number" inputmode="decimal" value="${num(defMaking)}" min="0" step="any"></label>${slider}${vatRow}</div>
<div class="k small" id="mk-src">${board?.[String(defK)] != null && gp ? t(lang, "lg_price_board", { date: gp.date }) : t(lang, "lg_price_spot")}</div>
<div class="row"><span class="k">${t(lang, "lg_metal")}</span><span class="n" id="mk-metal">${fmt(lang, init.metal)} ${country.cur}</span></div>
<div class="row"><span class="k">${t(lang, "lg_making_total", { term })}</span><span class="n" id="mk-making">${fmt(lang, init.making)} ${country.cur}</span></div>${vatOut}
<div class="conv-out"><span class="k">${t(lang, "lg_total")}</span><div class="big n" id="mk-total" aria-live="polite">${fmt(lang, init.total)} ${country.cur}</div></div>
<div class="k small">${note}</div></section>`;
}

/** «قبل ما تشتري» / Before you buy — plain-language buying guide that
    replaces the removed melt-value bar ladder (owner order 2026-12-11):
    the buy/sell spread with this country's own figures (or the disclosed
    global medians), the making charge by karat with the pure-gold value,
    weight conversion, and the premium in simple words. Every number is
    computed from the page snapshot and the same estimate bases the shop
    table uses; the estimate and median disclosures ride along. */
export function renderBeforeYouBuy(c: Ctx) {
  const { lang, country, asset, retail } = c;
  if (asset.sym !== "GOLD") return "";
  const g = local(c, asset, "gram");
  if (g == null) return "";
  const k = retail?.defaultKarat ?? 21;
  const pure = g * (k / 24);
  const gold = retail?.gold;
  const makingPct = gold?.makingPct?.typical ?? (c.basis ?? { makingMedianPct: null, usedMedianPct: null, researchedCountries: 0 }).makingMedianPct;
  const usedDisc = gold?.usedGoldDiscountPct?.typical ?? (c.basis ?? { makingMedianPct: null, usedMedianPct: null, researchedCountries: 0 }).usedMedianPct;
  const vat = evidencedVat(gold?.vatJewelryPct);
  const vatOnMaking = gold?.vatJewelryOnMakingOnly === true;
  const lines: string[] = [];
  if (makingPct != null && usedDisc != null && vat != null) {
    const buy = vatOnMaking ? pure * (1 + makingPct / 100) + pure * (makingPct / 100) * (vat / 100) : pure * (1 + makingPct / 100) * (1 + vat / 100);
    const sell = pure * (1 - usedDisc / 100);
    lines.push(`<p>${t(lang, "byb_spread", { k, buy: fmt(lang, buy), sell: fmt(lang, sell), cur: country.cur })}</p>`);
  }
  lines.push(`<p>${t(lang, "byb_making", { k, pure: fmt(lang, (k / 24) * 100, 1), p: fmt(lang, pure), cur: country.cur })}</p>`);
  lines.push(`<p>${t(lang, "byb_weight")}</p>`);
  lines.push(`<p>${t(lang, "byb_premium")}</p>`);
  let note = t(lang, "est_note");
  if (gold?.makingPct == null && makingPct != null) note += ` ${t(lang, "est_median_making", { p: fmt(lang, makingPct, 1) })}`;
  if (gold?.usedGoldDiscountPct == null && usedDisc != null) note += ` ${t(lang, "est_median_used", { p: fmt(lang, usedDisc, 1) })}`;
  if ((gold?.makingPct != null || gold?.usedGoldDiscountPct != null) && retail) note += ` ${tp(lang, "retail_basis", retail.sources.length, { d: retail.verifiedAt })}`;
  return `<section class="card" id="beforebuy"><h2>${t(lang, "byb_title")}</h2>${lines.join("")}<div class="k small">${note}</div></section>`;
}

/** Other metals on the same publisher board as the gold board (e.g. IBJA
    silver 999 per kg): observed board figure beside the spot-derived price
    in the same unit, with the difference. Excludes GST/making charges. */
export function renderMetalBoard(c: Ctx) {
  const { lang, country, asset, gp } = c;
  const metal = asset.sym === "SILVER" ? "silver" : asset.sym === "PLATINUM" ? "platinum" : null;
  if (!metal || !gp?.metals?.[metal]) return "";
  const mb = gp.metals[metal];
  const unit = mb.unit === "kg" ? "kilo" : mb.unit === "10g" ? "g10" : "gram";
  const spot = local(c, asset, unit);
  if (spot == null) return "";
  const board = (mb.price / (c.data.rates[gp.cur] ?? NaN)) * rateOf(c);
  if (!Number.isFinite(board)) return "";
  const diff = board - spot, pctv = spot ? (diff / spot) * 100 : 0;
  const unitLbl = unitLabel(lang, unit);
  // Pages close-out: mb_note names GST in 87 languages — that is the
  // Indian board's own tax (IN quote: "without 3% GST"); the only other
  // metal board is PK, where GST wording is wrong. Show mb_note for IN
  // only; PK keeps the as-of/source line.
  const note = `${country.code === "IN" ? t(lang, "mb_note", { unit: unitLbl }) + " " : ""}${t(lang, "costs_asof", { date: mb.date ?? gp.date })}${ageLabel(lang, mb.date ?? gp.date, c.data.updated) ? ` (${ageLabel(lang, mb.date ?? gp.date, c.data.updated)})` : ""} · ${t(lang, "costs_source", { src: sourceDbName(lang) })}`;
  return `<section class="card"><h2>${t(lang, "mb_title", { metal: assetName(lang, asset), country: countryName(lang, country.code) })}</h2>${tblRegion(t(lang, "mb_title", { metal: assetName(lang, asset), country: countryName(lang, country.code) }))}<table class="ptbl"><thead><tr><th scope="col">${t(lang, "purity")} ${mb.purity}</th><th scope="col" class="n">${t(lang, "gp_board")} · ${country.cur}</th><th scope="col" class="n">${t(lang, "global_price")} · ${country.cur}</th><th scope="col" class="n">${t(lang, "gp_diff")} · ${country.cur}</th></tr></thead><tbody><tr><th scope="row">${unitLbl}</th><td class="n">${fmt(lang, board)}</td><td class="n">${fmt(lang, spot)}</td><td class="n">${diff >= 0 ? "+" : "−"}${fmt(lang, Math.abs(diff))} (${diff >= 0 ? "+" : "−"}${fmt(lang, Math.abs(pctv), 1)}%)</td></tr></tbody></table></div><div class="k small">${note}</div></section>`;
}

/** Parallel-market / P2P disclosure note (data/disclosures.json): where a
    parallel rate exists but publishing a live number is illegal, unsafe or
    unsourceable, the page says so plainly instead of implying the official
    rate is the only rate. No parallel figure is ever rendered here. */
export function renderDisclosure(c: Ctx) {
  const { lang, country, disclosure: d } = c;
  if (!d) return "";
  // Full-review 2026-12-22: disclosure bodies are English-only (bodyAr absent
  // in all 11); do not render English legal text on non-English pages.
  if (lang !== "en" && !(lang === "ar" && d.bodyAr)) return "";
  const body = lang === "ar" && d.bodyAr ? d.bodyAr : d.body;
  const figs = d.figures?.length ? `${tblRegion(t(lang, "disc_h", { country: countryName(lang, country.code) }))}<table><tbody>${d.figures.map((f) => `<tr><th scope="row">${f.label}</th><td class="n">${fmt(lang, f.value)} ${f.cur}</td></tr>`).join("")}</tbody></table></div>` : "";
  return `<section class="card"><h2>${t(lang, "disc_h", { country: countryName(lang, country.code) })}</h2><p>${body}</p>${figs}<div class="k small">${t(lang, "costs_asof", { date: d.date })} · ${t(lang, "costs_source", { src: sourceDbName(lang) })}</div></section>`;
}

/** Administered-price notice (data/admin-notices/<slug>-<CC>.json): the
    official floor/procurement/farmgate price for this asset in this
    country, in its local unit (quintal/ardeb/bag), dated and sourced. It
    sits beside — never inside — the benchmark hero: the hero figure stays
    the wholesale benchmark converted for reference, and the note says the
    administered figure is set by the authorities, not a market price. */
export function renderAdminNotice(c: Ctx) {
  const { lang, country, asset, notice: n } = c;
  if (!n) return "";
  // Pages close-out: label/season/note are English official/internal
  // text. en keeps them; ar uses labelAr where present; other languages
  // get the localized asset name, the season's year figures, no note.
  const label = lang === "en" ? n.label : lang === "ar" && n.labelAr ? n.labelAr : assetName(lang, asset);
  const season = lang === "en" ? n.season : (n.season.match(/\d{4}(?:[-/]\d{2,4})?/)?.[0] ?? n.date.slice(0, 4));
  const unit = n.unit.startsWith("bag") ? unitLabel(lang, n.unit) : n.unit === "litre" ? t(lang, "per_litre") : n.unit.startsWith("bushel") ? unitLabel(lang, "bushel") : unitLabel(lang, n.unit);
  const price = n.valueMax != null && n.valueMax !== n.value ? `${fmt(lang, n.value)}–${fmt(lang, n.valueMax)}` : fmt(lang, n.value);
  const line = t(lang, "an_line", { label, price, cur: n.cur, unit, season, src: sourceDbName(lang), date: n.date });
  // per-tonne equivalent in the page currency, exact kg conversion only
  let equiv = "";
  if (n.kgPerUnit) {
    const perTon = (n.value / n.kgPerUnit) * 1000;
    const conv = (perTon / (c.data.rates[n.cur] ?? NaN)) * rateOf(c);
    if (Number.isFinite(conv)) equiv = ` ≈ ${fmt(lang, conv)} ${country.cur} / ${t(lang, "u_ton")}`;
  }
  return `<section class="card"><h2>${t(lang, "an_title", { asset: assetName(lang, asset), country: countryName(lang, country.code) })}</h2><div class="big n">${price} <span class="k">${n.cur} / ${unit}${equiv}</span></div><p>${line}</p><div class="k small">${t(lang, "an_note", { country: countryName(lang, country.code) })}${lang === "en" && n.note ? ` ${n.note}` : ""}</div></section>`;
}

export function renderSide(c: Ctx) {
  const { lang, country, asset, retail } = c;
  const name = assetName(lang, asset);
  let out = "";
  const rule = usable(retail) && (asset.sym === "GOLD" ? retail.gold : asset.sym === "SILVER" ? retail.silver : null);
  // For gold, wherever the combined shop table renders it presents the
  // retail estimate per karat — the sidebar card steps aside there.
  if (rule && rule.makingPct && !(asset.sym === "GOLD" && shopBases(c) != null)) {
    const g = local(c, asset, "gram");
    if (g != null) {
      const karat = asset.sym === "GOLD" ? retail!.defaultKarat ?? 21 : 0;
      const purity = asset.sym === "GOLD" ? karat / 24 : 0.925;
      const vat = evidencedVat(rule.vatJewelryPct);
      const glob = g * purity, making = glob * (1 + rule.makingPct.typical / 100), est = vat == null ? null : rule.vatJewelryOnMakingOnly === true ? making + glob * (rule.makingPct.typical / 100) * (vat / 100) : making * (1 + vat / 100);
      out += `<div class="card"><div class="k">${t(lang, "global_vs_local")} · ${asset.sym === "GOLD" ? karat + "K" : "925"}</div>
<div class="kv"><div><span class="k">${t(lang, "global_price")}</span><b class="n">${fmt(lang, glob)}</b></div><div><span class="k">${t(lang, "local_estimate")}</span><b class="n">${fmt(lang, making)}</b></div></div>
${est != null ? `<div class="est"><span class="k">${t(lang, "est_retail")}</span><div><b class="n">${fmt(lang, est)} ${country.cur}</b></div></div>` : ""}<div class="k small">${t(lang, "est_note")} ${tp(lang, "retail_basis", retail!.sources.length, { d: retail!.verifiedAt })}</div></div>`;
    }
  }
  if (asset.karats || asset.purities) {
    // A real table with a headed price column (owner screenshot defect:
    // this card used to be a headerless flex pseudo-table whose title's
    // "· CUR/gram" suffix visually floated over the purity column). The
    // global thead band now applies, and the CUR/gram qualifier lives in
    // the price header where it belongs.
    const priceHead = `${t(lang, "price")} · ${country.cur}/${t(lang, "u_gram")}`;
    const gramPrice = local(c, asset, "gram") ?? NaN; // 0810: was ?? 0 — karat cells asserted 0.00 when no local price exists; fmt(NaN) dashes
    if (asset.karats) {
      const rows = asset.karats.map((k) => `<tr><th scope="row">${k}K</th><td class="n">${((k / 24) * 100).toFixed(1)}%</td><td class="n">${fmt(lang, gramPrice * (k / 24))}</td></tr>`).join("");
      out += `<div class="card"><div class="k">${t(lang, "karat_title", { a: name })}</div>${tblRegion(t(lang, "karat_title", { a: name }))}<table><thead><tr><th scope="col">${t(lang, "karat")}</th><th scope="col" class="n">${t(lang, "purity")}</th><th scope="col" class="n">${priceHead}</th></tr></thead><tbody>${rows}</tbody></table></div></div>`;
    } else {
      const rows = asset.purities!.map((k) => `<tr><th scope="row">${k}</th><td class="n">${fmt(lang, gramPrice * (k / 1000))}</td></tr>`).join("");
      out += `<div class="card"><div class="k">${name} · ${t(lang, "purity")}</div>${tblRegion(`${name} · ${t(lang, "purity")}`)}<table><thead><tr><th scope="col">${t(lang, "purity")}</th><th scope="col" class="n">${priceHead}</th></tr></thead><tbody>${rows}</tbody></table></div></div>`;
    }
  } else if (hasFx(asset)) {
    const units = unitsFor(asset, country);
    out += `<div class="card"><div class="k">${name} · ${country.cur}</div>${units.map((u) => `<div class="row"><span>${t(lang, "per", { u: unitLabel(lang, u) })}</span><b class="n">${fmt(lang, local(c, asset, u))}</b></div>`).join("")}</div>`;
  }
  return out;
}

export function renderCurrencies(c: Ctx) {
  const { lang, asset, data } = c;
  if (!hasFx(asset)) return "";
  const it = data.items[asset.sym];
  const usd = it?.price;
  const second = asset.kind === "precious" ? "gram" : null;
  const rows = TOP_CURRENCIES.slice(0, 12).map((cur) => {
    // 0800: a missing rate defaulted to 1, so the row repeated the USD
    // price under that currency's name (sanitizeRates drops a bad value
    // and getData only floors the table at 20 codes + USD, so one top
    // currency can be absent). No rate, no figure: the dash fmt() gives
    // a null — the fxstrip/allCurrencies/boot surfaces already skip a
    // missing code instead of inventing parity with the dollar.
    const r = data.rates[cur];
    const ok = typeof r === "number" && Number.isFinite(r) && r > 0;
    const a = usd != null && ok ? usd * r : null;
    const b = usd != null && second && ok ? perUnit(asset, usd, second) * r : null;
    return `<tr><th scope="row">${currencyName(lang, cur)} <span class="k">${cur}</span></th><td class="n">${fmt(lang, a)}</td>${second ? `<td class="n">${fmt(lang, b)}</td>` : ""}</tr>`;
  }).join("");
  const h1 = asset.kind === "precious" ? t(lang, "col_ounce") : `${t(lang, "price")} · ${t(lang, "per", { u: unitLabel(lang, defaultUnit(asset)) })}`;
  return `${tblRegion(t(lang, "currencies_title", { a: assetName(lang, asset) }))}<table><thead><tr><th scope="col"><span class="sr-only">${t(lang, "rates_title")}</span></th><th scope="col" class="n">${h1}</th>${second ? `<th scope="col" class="n">${t(lang, "col_gram")}</th>` : ""}</tr></thead><tbody>${rows}</tbody></table></div>`;
}

function marketCols(c: Ctx, list: Asset[]) {
  const { data } = c;
  return {
    change: list.some((a) => data.items[a.sym]?.changePct != null),
    spark: list.some((a) => (data.items[a.sym]?.spark?.length ?? 0) >= 2),
  };
}
function marketRows(c: Ctx, list: Asset[], cols = marketCols(c, list)) {
  const { lang, country, data } = c;
  return list.map((a) => {
    const it = data.items[a.sym];
    const up = (it?.changePct ?? 0) >= 0;
    const href = assetHref(lang, country, a, pricedCore(data), c.gasTier);
    const delayed = isDelayedItem(it, data);
    const day = isoDay(stampMsOf(it, data));
    const badge = delayed ? ` <small class="tu">${t(lang, "delayed")}${day ? ` · ${day}` : ""}</small>` : "";
    // A stale/no-change row shows unavailable-with-date, not 0.00%.
    const changeCell = !cols.change ? "" : delayed && (it?.changePct == null || it.changePct === 0)
      ? `<td class="n">—${badge}</td>`
      : `<td class="n ${cls(it?.changePct)}">${pct(lang, it?.changePct)}${badge}</td>`;
    return `<tr><th scope="row">${href ? `<a class="as" href="${href}">${iconHtml(a)}${assetName(lang, a)}</a>` : `<span class="as">${iconHtml(a)}${assetName(lang, a)}</span>`}</th><td class="n">${fmt(lang, local(c, a, defaultUnit(a)))} <small class="tu">${unitLabel(lang, defaultUnit(a))}</small></td>${changeCell}${cols.spark ? `<td class="n">${spark(it?.spark ?? [], up)}</td>` : ""}</tr>`;
  }).join("");
}
/** compact table of the most important assets (sidebar on asset pages) */
export function renderMarkets(c: Ctx) {
  const { lang, country, data } = c;
  const list = ASSETS.filter((a) => !a.tail && hasPrice(data, a)).slice(0, 12);
  if (!list.length) return "";
  const cols = marketCols(c, list);
  return `${tblRegion(t(lang, "nav_all"))}<table class="mk"><thead><tr><th scope="col"><span class="sr-only">${t(lang, "price")}</span></th><th scope="col" class="n">${country.cur}</th>${cols.change ? `<th scope="col" class="n">${t(lang, "col_24h")}</th>` : ""}${cols.spark ? `<th scope="col" class="n">${t(lang, "col_7d")}</th>` : ""}</tr></thead><tbody>${marketRows(c, list, cols)}</tbody></table></div>`;
}
/** full markets page: one table per category */
export function renderMarketsAll(c: Ctx, tailOnly = false) {
  const { lang, country, data } = c;
  const groups: [string, Asset[]][] = [...KINDS.map((k): [string, Asset[]] => [k, ASSETS.filter((a) => a.kind === k && a.tail === tailOnly && hasPrice(data, a))]), ...(tailOnly ? [] : [["construction", ASSETS.filter((a) => CONSTRUCTION.includes(a.slug) && hasPrice(data, a))] as [string, Asset[]]])];
  return groups.map(([k, list]) => {
    if (!list.length) return "";
    const cols = marketCols(c, list);
    return `<section class="card"><h2>${t(lang, "cat_" + k)}</h2>${tblRegion(t(lang, "cat_" + k))}<table class="mk"><thead><tr><th scope="col"><span class="sr-only">${t(lang, "cat_" + k)}</span></th><th scope="col" class="n">${list[0].kind === "forex" ? t(lang, "u_rate") : hasFx(list[0]) ? country.cur : t(lang, "u_point")}</th>${cols.change ? `<th scope="col" class="n">${t(lang, "col_24h")}</th>` : ""}${cols.spark ? `<th scope="col" class="n">${t(lang, "col_7d")}</th>` : ""}</tr></thead><tbody>${marketRows(c, list, cols)}</tbody></table></div></section>`;
  }).join("");
}

export function renderTicker(c: Ctx) {
  const { lang, country, data } = c;
  const keys = ["GOLD", "SILVER", "PLATINUM", "COPPER", "BRENT", "BTC", "ETH", "SP500"];
  // Value and unit label MUST come from the same unit (audit 2026-12-17,
  // lane C #1): the live site showed the per-ounce figure labelled
  // USD/gram. Both sides now derive from defaultUnit(a) — GOLD/SILVER/
  // PLATINUM gram (f=1/31.1035), COPPER ton, BRENT barrel, BTC/ETH coin,
  // SP500 point — and data-unit stamps the pairing for verification.
  // This renderer is shared build+live (live.ts paint re-renders it), so
  // the two can never diverge again; the fix is awaiting publish.
  const build = (dup: boolean) => ASSETS.filter((a) => keys.includes(a.sym) && hasPrice(data, a)).map((a) => {
    const it = data.items[a.sym];
    const href = assetHref(lang, country, a, pricedCore(data), c.gasTier);
    const du = defaultUnit(a);
    const inner = `${assetName(lang, a)} <b class="n">${fmt(lang, it?.price != null ? perUnit(a, it.price, du) : null)}</b> <small class="tu">${a.kind === "index" ? t(lang, "u_point") : `USD/${unitLabel(lang, du)}`}</small> <span class="n ${cls(it?.changePct)}">${it?.changePct != null && !(isDelayedItem(it, data) && it.changePct === 0) ? `${Math.abs(it.changePct) < 0.005 ? "" : `<span aria-hidden="true">${it.changePct > 0 ? "▲ " : "▼ "}</span>`}${pct(lang, it.changePct)}` : t(lang, "delayed")}</span>`;
    // The marquee loop duplicate is aria-hidden, so its links must also
    // leave the tab order — focusable content inside aria-hidden is an
    // a11y defect (check-a11y now gates it).
    return href ? `<a class="tk-i" data-unit="${du}" href="${href}"${dup ? ` tabindex="-1"` : ""}>${inner}</a>` : `<span class="tk-i" data-unit="${du}">${inner}</span>`;
  }).join("");
  return `<div class="tk-in">${build(false)}</div><div class="tk-in" aria-hidden="true">${build(true)}</div>`;
}

/** one homepage category tile; `rest` marks the past-8 tiles that used to ship
    hidden in the HTML and are now built client-side on first Show more click. */
const homeTile = (c: Ctx, x: Asset, rest: boolean) => {
  const { lang, country, data } = c;
  const it = data.items[x.sym];
  // Precious tiles price in the country's default unit, agreeing with the
  // asset page the tile links to; every other kind keeps its catalog unit.
  const du = x.kind === "precious" ? defaultUnitFor(country.code, x) : defaultUnit(x);
  const href = assetHref(lang, country, x, pricedCore(data), c.gasTier);
  const inner = `${iconHtml(x)}<span class="tn">${assetName(lang, x)}</span><b class="n tp">${fmt(lang, local(c, x, du))}${x.kind === "precious" || x.kind === "crypto" ? "" : ` <small class="tu">${unitLabel(lang, du)}</small>`}</b><span class="n tc ${cls(it?.changePct)}">${it?.changePct != null && !(isDelayedItem(it, data) && it.changePct === 0) ? pct(lang, it.changePct) : t(lang, "delayed")}</span>`;
  // No page for this asset in a lite country: a plain tile, never a
  // self-link to the country home wearing the asset's name (audit 2026-12-23).
  return href ? `<a class="tile htile${rest ? " hx" : ""}"${rest ? " hidden" : ""} href="${href}">${inner}</a>` : `<span class="tile htile${rest ? " hx" : ""}"${rest ? " hidden" : ""}>${inner}</span>`;
};

/** homepage discovery: one tile section per asset kind, first 8 rendered by the
    server (owner's homepage structure). The rest are NOT in the HTML any more:
    live.ts builds them on first Show more click (renderHomeCatRest) from data
    already on the device. Discovery is preserved — every asset keeps its own
    page in the sitemap, and the home sections themselves are the all-assets
    listing (each section carries id="cat-<kind>" so the header nav can anchor
    to it). Prices are the same locally converted figures the asset pages show. */
/** Daily-video audience gate (owner rule 2026-12-11): the episode is
    Arabic, so it shows ONLY when the page language is Arabic OR the
    selected country is an Arab country. The 22 Arab League member
    states, explicitly. ER (Eritrea) is deliberately absent: it is an
    Arab League observer, not a member; an Arabic-language ER page
    still shows the video via the lang rule. Shared by the SSR markup
    below and live.ts so first paint and the client gate cannot drift. */
const VIDEO_ARAB_CC = new Set(["EG", "SA", "AE", "KW", "QA", "BH", "OM", "JO", "IQ", "SY", "LB", "PS", "YE", "LY", "DZ", "MA", "TN", "SD", "MR", "SO", "DJ", "KM"]);
export const videoEligibleFor = (lang: string, cc: string) =>
  String(lang || "").toLowerCase().split("-")[0] === "ar" ||
  VIDEO_ARAB_CC.has(String(cc || "").toUpperCase());
/** Video slot markup: eligible pages ship the .vph placeholder
    server-side (CLS 2026-12-19) so the first paint already reserves
    the exact player box + date-chip row live.ts fills in — unhiding
    a ~640px card (and squeezing the .vidrow weights grid) when the
    script/API answered was a first-paint shift. Ineligible pages
    keep the empty hidden slot (no gap, nothing fetched). */
export const vslotHtml = (lang: string, cc: string) =>
  videoEligibleFor(lang, cc)
    ? `<div class="vslot"><div class="vph" aria-hidden="true"></div><p class="vdate" aria-hidden="true"><span class="vdate-ph">&nbsp;</span></p></div>`
    : `<div class="vslot" hidden></div>`;
/** Today's market brief (country home): the gold headline for this country
 * and the five biggest movers by |24h change| — computed from the same
 * overview data as everything else on the page. Server-rendered for the
 * first paint; live.ts re-renders it on every poll. The brief closes with
 * the absolute update stamp (owner decision, lane C #3), the same rule
 * the hero chip and byline follow. */
export function renderBrief(c: Ctx) {
  const { lang, country, data } = c;
  const gold = GOLD;
  const gi = data.items[gold.sym];
  const goldPrice = local(c, gold, "ounce");
  const movers = ASSETS.filter((a) => data.items[a.sym]?.price != null && data.items[a.sym]?.changePct != null)
    .sort((x, y) => Math.abs(data.items[y.sym]!.changePct!) - Math.abs(data.items[x.sym]!.changePct!))
    .slice(0, 5);
  if (goldPrice == null && !movers.length) return "";
  const row = (a: Asset) => {
    const it = data.items[a.sym]!;
    const lbl = curLabel(c, a);
    return `<div class="row"><span>${assetName(lang, a)}</span><span class="n">${fmt(lang, local(c, a, defaultUnit(a)))}${lbl ? " " + lbl : ""} / ${unitLabel(lang, defaultUnit(a))}</span><span class="n ${cls(it.changePct)}">${it.changePct != null ? `${arrow(it.changePct)}${pct(lang, it.changePct)}` : t(lang, "delayed")}</span></div>`;
  };
  return `<h2>${t(lang, "nw_brief_h")}</h2>`
    + (goldPrice != null ? `<div class="row"><span>${assetName(lang, gold)}</span><span class="n">${fmt(lang, goldPrice)} ${country.cur} / ${unitLabel(lang, "ounce")}</span><span class="n ${cls(gi?.changePct)}">${gi?.changePct != null ? `${arrow(gi.changePct)}${pct(lang, gi.changePct)}` : t(lang, "delayed")}</span></div>` : "")
    + (movers.length ? `<h3>${t(lang, "brief_movers")}</h3>` + movers.map(row).join("") : "")
    // Absolute stamp, never the bare label (lane C #3): "Updated" with no
    // time reads as "now" on baked HTML and after an unchanged poll.
    + (data.updated ? `<div class="k small">${t(lang, "updated", { t: absStamp(data.updated) })}</div>` : "")
    + vslotHtml(lang, country.code);
}

export function renderHomeCats(c: Ctx, kinds: readonly string[] = KINDS) {
  const { lang, country, data } = c;
  return KINDS.filter((k) => kinds.includes(k)).map((k) => {
    const list = ASSETS.filter((a) => a.kind === k && hasPrice(data, a));
    if (!list.length) return "";
    const shown = list.slice(0, 8).map((x) => homeTile(c, x, false)).join("");
    const more = list.length > 8 ? `<button class="btn ghost catmore" type="button" data-kind="${k}" aria-expanded="false" aria-controls="cat-${k}-tiles"><span class="cm-a">${t(lang, "cat_more")}</span><span class="cm-b" hidden>${t(lang, "cat_less")}</span></button>` : "";
    // Forex section only: a compact "USD today" strip (USD vs the top 12
    // currencies — the strip deliberately stays at 12) plus a clear button
    // to the ONE canonical all-currencies page (/{lang}/currencies/: every
    // currency vs USD + the converter). The country rates page keeps its
    // per-country local-currency table (nav_rates) and links onward to the
    // same canonical page; the home just had a weight diet and 160 rows
    // would hand much of it back.
    const strip = k === "crypto" ? `<a class="btn fxall" href="/${lang}/crypto/">${t(lang, "crypto_title")} →</a>` : k === "forex" ? `<div class="fxstrip"><span class="fxh">1 USD =</span>${TOP_CURRENCIES.filter((x) => x !== "USD" && data.rates[x]).slice(0, 12).map((cur) => `<span class="fxi"><b class="n">${fmt(lang, data.rates[cur])}</b> ${cur}</span>`).join("")}</div><a class="btn fxall" href="/${lang}/currencies/">${t(lang, "rates_title", { cur: "USD" })} →</a>` : "";
    return `<section class="card catsec" id="cat-${k}"><h2>${t(lang, "cat_" + k)}</h2><div class="tiles htiles" id="cat-${k}-tiles">${shown}</div>${more}${strip}</section>`;
  }).join("");
}

/** watchlist tiles for the home strip: the same tile markup as the category
    sections, for the symbols the visitor saved (localStorage rp_watch, read by
    live.ts — the server never knows the list). Symbols without a price in the
    current snapshot are skipped. */
export function renderWatchlist(c: Ctx, syms: string[]) {
  const { data } = c;
  return syms.map((s) => ASSETS.find((a) => a.sym === s)).filter((x): x is Asset => !!x && hasPrice(data, x)).map((x) => homeTile(c, x, false)).join("");
}

/** the past-8 tiles of one kind, for the client-side Show more build in live.ts.
    Same markup the server used to ship hidden; prices come from the caller's
    (live) data snapshot. */
export function renderHomeCatRest(c: Ctx, kind: string) {
  const { data } = c;
  return ASSETS.filter((a) => a.kind === kind && hasPrice(data, a)).slice(8).map((x) => homeTile(c, x, true)).join("");
}

/** every currency the backend holds rates for (~160): the familiar
    TOP_CURRENCIES first in their established order, the rest alphabetical.
    The backend has always served the full list — only the display was capped.
    Defunct codes the feed still carries (HRK/SLL/ZWL, replaced by
    EUR/SLE/ZWG) are dropped here so no display surface quotes them as
    live dealing currencies (audit 2026-12-17). */
export const allCurrencies = (data: Data) => {
  const top = TOP_CURRENCIES.filter((x) => data.rates[x] && !DEFUNCT_CURRENCIES.has(x));
  const rest = Object.keys(data.rates).filter((x) => !TOP_CURRENCIES.includes(x) && !DEFUNCT_CURRENCIES.has(x)).sort();
  return [...top, ...rest];
};

/** exchange rates against the page currency: "1 X = Y local" */
export function renderRates(c: Ctx) {
  const { lang, country, data } = c;
  // 0800: same missing-rate-as-1 defect on the page currency itself —
  // the table asserted "1 USD = 1.00 EGP" when EGP had no rate. A
  // missing/invalid local rate dashes every cross instead.
  const lr = data.rates[country.cur];
  const local1 = typeof lr === "number" && Number.isFinite(lr) && lr > 0 ? lr : null;
  const rows = allCurrencies(data).filter((x) => x !== country.cur).map((cur) => { const r = data.rates[cur]; const ok = local1 != null && typeof r === "number" && Number.isFinite(r) && r > 0; return `<tr><th scope="row">${currencyName(lang, cur)} <span class="k">${cur}</span></th><td class="n">1 ${cur} = ${fmt(lang, ok ? local1! / r : null)} ${country.cur}</td><td class="n">1 ${country.cur} = ${fmt(lang, ok ? r / local1! : null)} ${cur}</td></tr>`; }).join("");
  return `${tblRegion(t(lang, "rates_title", { cur: country.cur }))}<table><thead><tr><th scope="col"><span class="sr-only">${t(lang, "rates_title")}</span></th><th scope="col" class="n">${cur(country)}</th><th scope="col"><span class="sr-only">${t(lang, "price")}</span></th></tr></thead><tbody>${rows}</tbody></table></div>`;
}
const cur = (c: Country) => c.cur;

const rangeBar = (v: number, lo: number, hi: number) => `<div class="rbar"><i style="inset-inline-start:${Math.max(0, Math.min(100, ((v - lo) / (hi - lo || 1)) * 100)).toFixed(1)}%"></i></div>`;
/** performance over periods + 52-week range + highest/lowest in our data */
export function renderStats(c: Ctx) {
  const { lang, country, asset, data } = c;
  const it = data.items[asset.sym];
  if (!it?.perf && it?.hi52 == null) return "";
  const conv = (x: number | null | undefined) => (x == null ? null : hasFx(asset) ? (asset.nativeCur ? (data.rates[asset.nativeCur] ? (x / data.rates[asset.nativeCur]) * rateOf(c) : null) : perUnit(asset, x, c.unit) * rateOf(c)) : x);
  const p = it.perf;
  const perfVals = p ? [p.d7, p.d30, p.d90, p.ytd, p.y1, p.y5].filter((v) => v != null) : [];
  const perfNoData = perfVals.length > 0 && perfVals.every((v) => v === 0) && (it.changePct == null || isDelayedItem(it, data));
  const rows = p && !perfNoData ? ([["p_7d", p.d7], ["p_30d", p.d30], ["p_90d", p.d90], ["p_ytd", p.ytd], ["p_1y", p.y1], ["p_5y", p.y5]] as const).filter(([, v]) => v != null).map(([k, v]) => `<div class="row"><span>${t(lang, k)}</span><b class="n ${cls(v)}">${pct(lang, v)}</b></div>`).join("")
    : perfNoData ? `<div class="row"><span>${t(lang, "delayed")}${isoDay(stampMsOf(it, data)) ? ` · ${isoDay(stampMsOf(it, data))}` : ""}</span><b class="n">—</b></div>` : "";
  const price = local(c, asset, c.unit), lo = conv(it.lo52), hi = conv(it.hi52);
  const qual = hasFx(asset) ? ` · ${country.cur} ${t(lang, "per", { u: unitLabel(lang, c.unit) })}` : ` · ${t(lang, "u_point")}`;
  const range = price != null && lo != null && hi != null ? `<div class="k" style="margin-top:12px">${t(lang, "range52")}${qual}</div>${rangeBar(price, lo, hi)}<div class="row"><span class="n">${fmt(lang, lo)}</span><span class="n">${fmt(lang, hi)}</span></div>` : "";
  const ext = it.ath != null && it.atl != null && conv(it.ath) != null ? `<div class="row"><span>${t(lang, "ath")}${qual}${it.athDay ? ` · ${escHtml(it.athDay)}` : ""}</span><b class="n">${fmt(lang, conv(it.ath))}</b></div><div class="row"><span>${t(lang, "atl")}${qual}${it.atlDay ? ` · ${escHtml(it.atlDay)}` : ""}</span><b class="n">${fmt(lang, conv(it.atl))}</b></div>` : "";
  const since = it.since ? `<div class="k small">${t(lang, "since", { d: escHtml(it.since) })} ${t(lang, "history_note")}</div>` : "";
  if (!rows && !range && !ext) return "";
  return `<h2>${t(lang, "perf_title")}</h2>${rows}${range}${ext}${since}`;
}

/** Per-page computed facts (Phase 2 duplicate defence): local vs global
 *  price, observed local delta where a board exists, the currency layer,
 *  7d/30d/1y change, 52-week position and karat/purity values — rendered
 *  in every language from existing dictionary labels, so no two
 *  asset x country pages carry the same numeric block even where the
 *  long-form analysis is en/ar only. */
export function renderUniqueFacts(c: Ctx) {
  const { lang, country, asset, data } = c;
  const it = data.items[asset.sym];
  if (!it || it.price == null) return "";
  const lp = local(c, asset, c.unit);
  const rows: string[] = [];
  const row = (label: string, value: string, clsName = "") =>
    rows.push(`<div class="row"><span>${escHtml(label)}</span><b class="n ${clsName}">${escHtml(value)}</b></div>`);
  const cur = asset.kind === "forex" ? "" : hasFx(asset) ? country.cur : t(lang, "u_point");
  if (lp != null) row(`${t(lang, "local_price")} · ${countryName(lang, country.code)}`, `${fmt(lang, lp)} ${cur} / ${unitLabel(lang, c.unit)}`);
  row(t(lang, "global_price"), `${fmt(lang, it.price)} ${asset.nativeCur ?? "USD"}`);
  // Observed local board delta (gold): the one figure no other country
  // page can share. Board gram at its quoted karat vs global pure value.
  if (asset.sym === "GOLD" && c.gp) {
    const k = Math.max(...Object.keys(c.gp.grams).map(Number));
    const perGram = c.gp.quotedUnit === "tola" ? c.gp.grams[String(k)] / 11.6638 : c.gp.grams[String(k)];
    const board = (perGram / (data.rates[c.gp.cur] ?? NaN)) * rateOf(c);
    const gram = local(c, asset, "gram");
    const globalGram = gram != null ? gram * (k / 24) : null;
    if (Number.isFinite(board) && globalGram) {
      const delta = ((board - globalGram) / globalGram) * 100;
      row(`${t(lang, "local_price")} ${k}K · ${c.gp.date}`, `${fmt(lang, board)} ${country.cur} (${pct(lang, Math.round(delta * 10) / 10)})`, cls(delta));
    }
  } else if (country.cur !== "USD" && data.rates[country.cur]) {
    row(`USD/${country.cur}`, fmt(lang, data.rates[country.cur]));
  }
  if (it.changePct != null) row(t(lang, "hist_change"), pct(lang, it.changePct), cls(it.changePct));
  const p = it.perf;
  if (p?.d7 != null) row(t(lang, "p_7d"), pct(lang, p.d7), cls(p.d7));
  if (p?.d30 != null) row(t(lang, "p_30d"), pct(lang, p.d30), cls(p.d30));
  if (p?.y1 != null) row(t(lang, "p_1y"), pct(lang, p.y1), cls(p.y1));
  if (it.hi52 != null && it.lo52 != null && it.hi52 > it.lo52) {
    const pos = Math.max(0, Math.min(100, Math.round(((it.price - it.lo52) / (it.hi52 - it.lo52)) * 100)));
    row(t(lang, "range52"), `${fmt(lang, pos, 0)}% · ${fmt(lang, it.lo52)}–${fmt(lang, it.hi52)} ${asset.nativeCur ?? "USD"}`);
  }
  if (asset.sym === "GOLD" || asset.sym === "SILVER") {
    const gram = local(c, asset, "gram");
    if (gram != null) {
      const purities = asset.sym === "GOLD" ? [24, 21, 18, 14] : [999, 925, 900, 800];
      for (const k of purities) {
        const v = asset.sym === "GOLD" ? gram * (k / 24) : gram * (k / 1000);
        row(`${t(lang, "karat")} ${k}`, `${fmt(lang, v)} ${country.cur} / ${unitLabel(lang, "gram")}`);
      }
    }
  }
  const stamp = absStamp(stampMsOf(it, data));
  if (stamp) row(t(lang, "updated_label"), stamp);
  if (rows.length < 3) return "";
  return `<h2>${t(lang, "global_vs_local")} · ${escHtml(assetName(lang, asset))} · ${escHtml(countryName(lang, country.code))}</h2>${rows.join("")}`;
}

const TEMPLATE: Record<string, string> = { stock: "about_stock", forex: "about_forex", crypto: "about_crypto", index: "about_index" };
/** about / what moves the price / uses: real text for the core assets, kind templates for the long tail */
export function renderContent(c: Ctx) {
  const { lang, asset } = c;
  const name = assetName(lang, asset);
  const ct = contentOf(lang, asset.slug);
  let about = ct?.about ?? t(lang, TEMPLATE[asset.kind] ?? "about_commodity", { a: name, c: asset.nativeCur ?? "USD" });
  // Full-review 2026-12-22: about_commodity names weather as a price driver;
  // that is an agriculture claim. For non-agri kinds without own content
  // (industrial/energy/precious tail) drop the driver sentence (the middle
  // of the template's three sentences) instead of inventing a translation.
  // Languages whose template has no sentence punctuation keep the text
  // unchanged (documented remainder).
  if (!ct?.about && !TEMPLATE[asset.kind] && asset.kind !== "agri") {
    const parts = about.split(/(?<=[.!؟。।։።])\s+/).filter((x) => x.trim());
    if (parts.length === 3) about = `${parts[0]} ${parts[2]}`;
  }
  const list = (items?: string[]) => (items?.length ? `<ul>${items.map((x) => `<li>${x}</li>`).join("")}</ul>` : "");
  return `<h2>${t(lang, "about_title", { a: name })}</h2><p>${about}</p>${ct?.drivers ? `<h3>${t(lang, "drivers_title")}</h3>${list(ct.drivers)}` : ""}${ct?.uses ? `<h3>${t(lang, "uses_title")}</h3>${list(ct.uses)}` : ""}`;
}
