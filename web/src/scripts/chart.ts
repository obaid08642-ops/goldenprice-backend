// TradingView-grade chart renderer built on Lightweight Charts (TradingView's
// own Apache-2.0 library, bundled by Vite — no CDN, no iframe widget, so it
// runs on OUR data: local currencies, karat prices, ratio charts).
//
// Replaces the old hand-rolled SVG renderer in live.ts, whose candles turned
// into scattered dashes on sparse ranges, whose axis labels overlapped, and
// which had no crosshair readout, zoom, pan or fullscreen.
//
// What this module owns:
//  - candlestick + area series with the page's existing خط/شموع toggle; the
//    chosen type persists across range switches and polls
//  - full-history series with a per-range visible window: zoom/pan travel
//    beyond the selected range into the rest of the loaded data
//  - crosshair readout (O/H/L/C or price, with date AND time, localized)
//  - mouse-wheel zoom + drag pan (library built-ins, deliberately enabled)
//  - last-price dashed line + a pulsing dot on the latest point
//  - live updates: a 60 s poll that only moves the last point goes through
//    series.update(); a range/mode switch refits; a unit switch re-sets the
//    data but preserves the visitor's zoom
//  - an expand button toggling fullscreen on the chart card (with a
//    fixed-overlay fallback where the Fullscreen API is unavailable)
//  - theme-aware colours read from the site's CSS variables (light + dark,
//    re-applied when the theme toggle flips data-theme)
//  - RTL: the price axis mirrors to the left on RTL pages
import {
  createChart,
  CandlestickSeries,
  AreaSeries,
  ColorType,
  LineStyle,
  TickMarkType,
  type IChartApi,
  type ISeriesApi,
  type UTCTimestamp,
} from "lightweight-charts";
import { track } from "./analytics";

export interface ChartPoint { x: number; v: number; o?: number; h?: number; l?: number }
export interface ChartView {
  points: ChartPoint[];
  mode: "area" | "candles";
  // Legacy hint, no longer a gate: the visitor's chosen mode is honoured
  // whenever the data can honestly draw it (>=2 real OHLC candles covering
  // at least half the series). A close-only series has no candles to draw
  // and falls back to the area series — never invented candle bodies.
  forceMode?: boolean;
  plain: boolean;      // ratio chart (compare view): no currency label
  intraday: boolean;   // 1D tick view: axis + readout show times
  lang: string;
  unitLabel: string;   // e.g. "EGP", "" when plain
  format: (v: number) => string;
  // Dataset identity: when it changes (range switch, compare pair switch)
  // the series is re-set and the visible window re-applied; while it stays
  // the same, polls take the tail-update path and the visitor's zoom/pan —
  // which may travel anywhere in the loaded history — is preserved.
  viewKey: string;
  // The range button's window in days. The series itself carries the FULL
  // loaded history, so zooming/panning out of the window reveals the rest
  // of the data (TradingView behaviour) instead of empty space. Undefined
  // (or a window wider than the data) fits the whole series.
  visibleDays?: number;
  // 1D mixed series (live.ts): the timestamp the visible window opens
  // at — the first intraday tick. The series also carries the daily
  // history before it, which zoom-out escalates into; the window still
  // opens on the day itself. The bar-count math behind visibleDays
  // assumes a uniform series, which a tick+daily mix is not, so this
  // window is anchored by time instead. Undefined for the daily ranges.
  windowStartMs?: number;
}

type LinePt = { time: UTCTimestamp; value: number };
type CandlePt = { time: UTCTimestamp; open: number; high: number; low: number; close: number };

const $css = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
const rgba = (hex: string, a: number): string => {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex || "");
  if (!m) return hex;
  let h = m[1];
  if (h.length === 3) h = h.split("").map((c) => c + c).join("");
  const n = parseInt(h, 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
};
const palette = () => ({
  fg: $css("--fg"), mut: $css("--mut"), line: $css("--line"),
  up: $css("--up"), dn: $css("--dn"), ln: $css("--chartln"),
});

let chart: IChartApi | null = null;
let series: ISeriesApi<"Candlestick" | "Area"> | null = null;
let container: HTMLElement | null = null;
let effMode: "area" | "candles" = "area";
let cur: ChartView | null = null;
let curLine: LinePt[] = [];
let curCandles: CandlePt[] = [];
let dotEl: HTMLElement | null = null;
let readoutEl: HTMLElement | null = null;
let readoutDateEl: HTMLElement | null = null; // 0315: persistent readout nodes (see wireCrosshair)
let readoutValEl: HTMLElement | null = null;
let boxRO: ResizeObserver | null = null; // 0315: disconnected when the container swaps
let curKey = "";
let fsWired = false;
let themeWired = false;
let crossChart: IChartApi | null = null;

// ---- data shaping: LW Charts needs ascending, unique, second-resolution times
function shape(points: ChartPoint[]): { line: LinePt[]; candles: CandlePt[] } {
  const byTime = new Map<number, ChartPoint>();
  // 0143: a non-finite x (NaN timestamp from a malformed feed row) keys the
  // map by NaN and reaches setData as time:NaN; a NaN/Infinity OHLC leg
  // passes `!= null` below the same way. Both are dropped like a bad close.
  for (const p of points) if (Number.isFinite(p.v) && Number.isFinite(p.x)) byTime.set(Math.floor(p.x / 1000), p);
  const sorted = [...byTime.entries()].sort((a, b) => a[0] - b[0]);
  const line: LinePt[] = sorted.map(([t, p]) => ({ time: t as UTCTimestamp, value: p.v }));
  const candles: CandlePt[] = sorted
    // 0715: finite legs are not enough — a corrupt/adjusted row whose
    // close (or open) sits outside [low, high], or whose high is below
    // its low, drew an impossible candle and readout (close 110 over a
    // high of 105). Such a row keeps its honest line point above and
    // loses only the candle; consistent candles are unchanged, and if
    // too few survive the caller's half-series gate falls back to area.
    .filter(([, p]) => Number.isFinite(p.o) && Number.isFinite(p.h) && Number.isFinite(p.l) &&
      p.l! <= Math.min(p.o!, p.v) && Math.max(p.o!, p.v) <= p.h!)
    .map(([t, p]) => ({ time: t as UTCTimestamp, open: p.o!, high: p.h!, low: p.l!, close: p.v }));
  return { line, candles };
}

// 0143: Intl.DateTimeFormat construction is the expensive part and the tick
// formatter runs per axis label per frame; cache one formatter per
// (lang, options) instead of rebuilding it on every call.
const fmtCache = new Map<string, Intl.DateTimeFormat>();
const cachedFmt = (lang: string, opts: Intl.DateTimeFormatOptions) => {
  const k = lang + "|" + JSON.stringify(opts);
  let f = fmtCache.get(k);
  if (!f) { f = new Intl.DateTimeFormat(lang, opts); fmtCache.set(k, f); }
  return f;
};
const dateFmt = (lang: string, intraday: boolean) =>
  cachedFmt(lang, intraday
    ? { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }
    : { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

function tickFormatter(time: number, type: TickMarkType): string {
  const lang = cur?.lang ?? "en";
  const d = new Date(time * 1000);
  switch (type) {
    case TickMarkType.Time:
    case TickMarkType.TimeWithSeconds:
      return cachedFmt(lang, { hour: "2-digit", minute: "2-digit" }).format(d);
    case TickMarkType.DayOfMonth:
      return cachedFmt(lang, { day: "numeric", month: "short", timeZone: "UTC" }).format(d);
    case TickMarkType.Month:
      return cachedFmt(lang, { month: "short", year: "numeric", timeZone: "UTC" }).format(d);
    case TickMarkType.Year:
      return cachedFmt(lang, { year: "numeric", timeZone: "UTC" }).format(d);
    default:
      return cachedFmt(lang, { day: "numeric", month: "short", timeZone: "UTC" }).format(d);
  }
}

// ---- pulsing dot on the latest point --------------------------------------
function placeDot() {
  if (!chart || !series || !dotEl || !container) return;
  const data = effMode === "candles" ? curCandles : curLine;
  const last = data[data.length - 1] as (LinePt & CandlePt) | undefined;
  if (!last) { dotEl.style.display = "none"; return; }
  const x = chart.timeScale().timeToCoordinate(last.time);
  const y = series.priceToCoordinate(effMode === "candles" ? last.close : last.value);
  if (x == null || y == null) { dotEl.style.display = "none"; return; }
  const prev = data[data.length - 2] as (LinePt & CandlePt) | undefined;
  const lastV = effMode === "candles" ? last.close : last.value;
  const prevV = prev ? (effMode === "candles" ? prev.close : prev.value) : (effMode === "candles" ? last.open : lastV);
  const col = lastV > prevV ? "var(--up)" : lastV < prevV ? "var(--dn)" : "var(--chartln)";
  dotEl.style.display = "";
  dotEl.style.left = `${x}px`;
  dotEl.style.top = `${y}px`;
  dotEl.style.background = col;
  dotEl.style.color = col;
}
// 0315: coalesce — visible-range changes fire many times per pan/zoom
// frame, and each queued its own rAF + style writes for the same dot.
let dotQueued = false;
const placeDotSoon = () => {
  if (dotQueued) return;
  dotQueued = true;
  requestAnimationFrame(() => { dotQueued = false; placeDot(); });
};

// ---- crosshair readout ------------------------------------------------------
function wireCrosshair() {
  if (!chart || crossChart === chart) return;
  crossChart = chart;
  chart.subscribeCrosshairMove((param) => {
    if (!readoutEl || !series || !cur || !param.time || !param.point) { if (readoutEl) readoutEl.style.display = "none"; return; }
    const d: any = param.seriesData.get(series as any);
    if (!d) { readoutEl.style.display = "none"; return; }
    const f = cur.format;
    const when = dateFmt(cur.lang, cur.intraday).format(new Date((param.time as number) * 1000));
    let values: string;
    if (effMode === "candles" && typeof d.open === "number") {
      values = `O ${f(d.open)} · H ${f(d.high)} · L ${f(d.low)} · C ${f(d.close)}${cur.unitLabel ? ` ${cur.unitLabel}` : ""}`;
    } else {
      const v = typeof d.value === "number" ? d.value : d.close;
      if (typeof v !== "number") { readoutEl.style.display = "none"; return; }
      values = `${f(v)}${cur.unitLabel ? ` ${cur.unitLabel}` : ""}`;
    }
    // 0315: persistent nodes, text written only on change — the readout
    // used to be emptied and rebuilt (2 node creations + append) on every
    // crosshair move, then measured, forcing sync layout per pointermove.
    if (readoutDateEl && readoutDateEl.textContent !== when) readoutDateEl.textContent = when;
    if (readoutValEl && readoutValEl.textContent !== values) readoutValEl.textContent = values;
    readoutEl.style.display = "block";
    const rw = readoutEl.offsetWidth, rh = readoutEl.offsetHeight;
    const cw = container?.clientWidth ?? 0, ch = container?.clientHeight ?? 0;
    readoutEl.style.left = `${Math.max(4, Math.min(param.point.x, Math.max(4, cw - rw - 16)))}px`;
    readoutEl.style.top = `${Math.max(rh / 2 + 4, Math.min(param.point.y, Math.max(rh / 2 + 4, ch - rh / 2 - 4)))}px`;
    readoutEl.classList.remove("flip");
  });
}

// ---- theme ------------------------------------------------------------------
function applyTheme() {
  if (!chart || !series) return;
  const p = palette();
  chart.applyOptions({
    layout: { textColor: p.mut },
    grid: { vertLines: { color: p.line }, horzLines: { color: p.line } },
    rightPriceScale: { borderColor: p.line },
    leftPriceScale: { borderColor: p.line },
    crosshair: {
      vertLine: { color: p.mut, labelBackgroundColor: "#141d33" /* navy both themes: --mut is pale cream in dark, white label text was ~1.7:1 */ },
      horzLine: { color: p.mut, labelBackgroundColor: "#141d33" /* navy both themes: --mut is pale cream in dark, white label text was ~1.7:1 */ },
    },
  });
  if (effMode === "candles") {
    series.applyOptions({ upColor: p.up, downColor: p.dn, wickUpColor: p.up, wickDownColor: p.dn });
  } else {
    series.applyOptions({ lineColor: p.ln, topColor: rgba(p.ln, 0.22), bottomColor: rgba(p.ln, 0), priceLineColor: p.ln });
  }
  placeDotSoon();
}
function wireTheme() {
  if (themeWired) return;
  themeWired = true;
  new MutationObserver(applyTheme).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  try { matchMedia("(prefers-color-scheme: dark)").addEventListener("change", applyTheme); } catch { /* older browser */ }
}

// ---- fullscreen ---------------------------------------------------------------
export function wireChartFullscreen() {
  if (fsWired) return;
  const btn = document.getElementById("chart-expand");
  const target = document.getElementById("chartbox");
  if (!btn || !target) return;
  fsWired = true;
  btn.dataset.rpFsWired = "1";
  const sync = () => {
    const fs = document.fullscreenElement === target || target.classList.contains("fsx");
    const label = fs ? btn.dataset.close || "" : btn.dataset.expand || "";
    if (label) { btn.setAttribute("aria-label", label); btn.title = label; }
    btn.classList.toggle("on", fs);
    placeDotSoon();
  };
  btn.addEventListener("click", async () => {
    if (document.fullscreenElement) { try { await document.exitFullscreen(); } catch { /* noop */ } }
    else if (target.classList.contains("fsx")) target.classList.remove("fsx");
    else {
      try { await target.requestFullscreen(); }
      catch { target.classList.add("fsx"); } // Fullscreen API unavailable (iframe/embed): fixed overlay
    }
    sync();
    track("chart_fullscreen");
  });
  document.addEventListener("fullscreenchange", sync);
  // The .fsx fixed-overlay fallback has no browser Escape handling
  // (unlike native fullscreen): without this the only exit was
  // finding the expand button again under the overlay.
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && target.classList.contains("fsx")) { target.classList.remove("fsx"); sync(); btn.focus(); }
  });
}

// ---- series lifecycle -----------------------------------------------------------
function buildSeries(mode: "area" | "candles") {
  if (!chart) return;
  if (series) { chart.removeSeries(series); series = null; }
  const p = palette();
  const rtl = document.documentElement.dir === "rtl";
  const common = {
    priceScaleId: rtl ? "left" : "right",
    lastValueVisible: true,
    priceLineVisible: true,
    priceLineWidth: 1 as const,
    priceLineStyle: LineStyle.Dashed,
  };
  series = mode === "candles"
    ? chart.addSeries(CandlestickSeries, { ...common, upColor: p.up, downColor: p.dn, wickUpColor: p.up, wickDownColor: p.dn, borderVisible: false, priceLineColor: p.mut })
    : chart.addSeries(AreaSeries, { ...common, lineColor: p.ln, topColor: rgba(p.ln, 0.22), bottomColor: rgba(p.ln, 0), lineWidth: 2, priceLineColor: p.ln });
  wireCrosshair();
}

function ensureChart(box: HTMLElement) {
  if (chart && container === box) return;
  if (chart) { try { chart.remove(); } catch { /* noop */ } chart = null; series = null; crossChart = null; }
  container = box;
  box.innerHTML = "";
  dotEl = document.createElement("span");
  dotEl.className = "c-dot";
  dotEl.setAttribute("aria-hidden", "true"); // 0143: visual pulse only
  dotEl.style.display = "none";
  readoutEl = document.createElement("div");
  readoutEl.className = "c-readout";
  readoutEl.setAttribute("aria-hidden", "true"); // 0143: pointer readout; the chart's text alternative is the page data
  readoutEl.style.display = "none";
  readoutDateEl = document.createElement("div");
  readoutDateEl.className = "cr-d";
  readoutValEl = document.createElement("div");
  readoutEl.append(readoutDateEl, readoutValEl); // 0315: built once, text updated in place
  const p = palette();
  const rtl = document.documentElement.dir === "rtl";
  chart = createChart(box, {
    autoSize: true,
    layout: {
      background: { type: ColorType.Solid, color: "transparent" },
      textColor: p.mut,
      fontSize: 12,
      fontFamily: getComputedStyle(box).fontFamily,
      // The licence's linking requirement is met by the visible footer link
      // under the chart ("Chart by TradingView Lightweight Charts™"), which
      // the typings for this official option explicitly allow as the
      // alternative to the on-pane logo.
      attributionLogo: false,
    },
    grid: { vertLines: { color: p.line }, horzLines: { color: p.line } },
    rightPriceScale: { visible: !rtl, borderColor: p.line, entireTextOnly: true },
    leftPriceScale: { visible: rtl, borderColor: p.line, entireTextOnly: true },
    timeScale: { borderColor: p.line, timeVisible: false, secondsVisible: false, tickMarkFormatter: tickFormatter, tickMarkMaxCharacterLength: 12 },
    crosshair: {
      vertLine: { color: p.mut, labelBackgroundColor: "#141d33" /* navy both themes: --mut is pale cream in dark, white label text was ~1.7:1 */ },
      horzLine: { color: p.mut, labelBackgroundColor: "#141d33" /* navy both themes: --mut is pale cream in dark, white label text was ~1.7:1 */ },
    },
    // Wheel trap fix (browser audit): plain wheel over the chart must
    // scroll the PAGE, not zoom/pan the chart and strand the reader.
    // Ctrl/Cmd+wheel (and trackpad pinch, which reports as ctrl+wheel)
    // still zooms via handleScale; the capture listener below stops
    // plain wheel before the library canvas sees it. Drag pan, pinch
    // and axis-drag scale stay enabled; vertical touch drag scrolls
    // the page instead of panning the chart.
    handleScroll: { mouseWheel: false, pressedMouseMove: true, horzTouchDrag: true, vertTouchDrag: false },
    handleScale: { mouseWheel: true, pinch: true, axisPressedMouseMove: true },
    localization: { locale: "en", priceFormatter: (v: number) => (cur ? cur.format(v) : String(v)) },
  });
  box.addEventListener("wheel", (e) => { if (!e.ctrlKey && !e.metaKey) e.stopPropagation(); }, { capture: true, passive: true });
  box.append(dotEl, readoutEl);
  chart.timeScale().subscribeVisibleLogicalRangeChange(placeDotSoon);
  boxRO?.disconnect(); // 0315: a swapped container left its observer (and box) alive forever
  boxRO = new ResizeObserver(placeDotSoon);
  boxRO.observe(box);
  wireTheme();
  wireChartFullscreen();
}

// sameTimesPrefix: every previous timestamp reappears, in order, at the head
// of the next series — the poll case, where only the tail can have moved.
function firstDiffIndex<T extends { time: UTCTimestamp }>(prev: T[], next: T[]): number {
  // 0315: field compare, not JSON.stringify — the poll path serialised
  // both series (up to ~1,500 points each) on every draw just to find
  // that only the tail had moved.
  const n = Math.min(prev.length, next.length);
  for (let i = 0; i < n; i++) {
    const a = prev[i] as Record<string, unknown>, b = next[i] as Record<string, unknown>;
    if (a.time !== b.time || a.value !== b.value || a.open !== b.open ||
        a.high !== b.high || a.low !== b.low || a.close !== b.close) return i;
  }
  return prev.length === next.length ? -1 : n;
}

// Position the visible window on the last `visibleDays` of the series. The
// series holds the full loaded history, so this is a window, not a wall:
// the visitor can zoom/pan out of it into everything else that is loaded.
function applyWindow(next: { time: UTCTimestamp }[], visibleDays?: number, windowStartMs?: number) {
  if (!chart) return;
  const ts = chart.timeScale();
  if (windowStartMs != null && next.length >= 2) {
    // Time-anchored window (the 1D mixed tick+daily series): find the
    // first point at or after the anchor by time. An anchor landing on
    // the very first point means the window IS the whole series (no
    // daily history was available) — fall through to the normal fit.
    let lo = 0, hi = next.length - 1, ans = next.length - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if ((next[mid].time as number) * 1000 >= windowStartMs) { ans = mid; hi = mid - 1; } else lo = mid + 1;
    }
    if (ans > 0) { ts.setVisibleLogicalRange({ from: ans, to: next.length + 2 }); return; }
  }
  if (!visibleDays || next.length < 2) { ts.fitContent(); return; }
  // Anchor by TIME, not average bar spacing: histories are non-uniform
  // (sparse early, daily recent), so spacing math made "1Y" show the
  // wrong span. First point at/after last-visibleDays opens the window.
  const last = next[next.length - 1].time as number;
  const anchor = last - visibleDays * 86_400;
  let lo = 0, hi = next.length - 1, ans = next.length - 1;
  while (lo <= hi) { const mid = (lo + hi) >> 1; if ((next[mid].time as number) >= anchor) { ans = mid; hi = mid - 1; } else lo = mid + 1; }
  if (ans <= 0) { ts.fitContent(); return; }
  ts.setVisibleLogicalRange({ from: ans, to: next.length + 2 });
}

let sizeRetries = 0;
// 0162: generation token for the size-wait deferral below. The deferred
// rAF closure captured its view unconditionally, so a call made while
// the box was unsized fired AFTER a newer showChart (range/unit switch)
// had already drawn — repainting the stale series over the fresh one —
// and likewise after hideChart (failed/empty fetch), resurrecting a
// chart the caller had just withdrawn. Every show/hide bumps the
// generation; a deferred retry draws only while it is still the latest.
let showGen = 0;
export function showChart(box: HTMLElement, view: ChartView) {
  drawChart(box, view, ++showGen);
}
function drawChart(box: HTMLElement, view: ChartView, gen: number) {
  box.style.display = "";
  // Mobile first paint can reach here before the container has a layout
  // size (slow CSS/fonts on a phone): creating or fitting a chart at zero
  // width leaves a blank pane. Wait for a real size, with a hard cap so a
  // genuinely hidden box still draws (autoSize resizes it when shown).
  if (box.clientWidth < 10 && sizeRetries < 60) {
    sizeRetries++;
    requestAnimationFrame(() => { if (gen === showGen) drawChart(box, view, gen); });
    return;
  }
  sizeRetries = 0;
  ensureChart(box);
  if (!chart) return;
  cur = view;
  chart.applyOptions({ localization: { locale: view.lang }, timeScale: { timeVisible: view.intraday } });
  const { line, candles } = shape(view.points);
  // The visitor's chosen type persists across range switches and polls: it
  // is honoured whenever the series carries real OHLC for at least half
  // its points. Close-only series (no real candles exist) stay area.
  const want: "area" | "candles" =
    view.mode === "candles" && candles.length >= 2 && candles.length >= line.length / 2
      ? "candles"
      : "area";
  const next = want === "candles" ? candles : line;
  if (!series || view.viewKey !== curKey) {
    // New dataset (first draw, range switch, compare switch): re-set the
    // data and place the visible window on the selected range — the rest
    // of the loaded history stays one zoom/pan away.
    if (!series || want !== effMode) { effMode = want; buildSeries(want); }
    (series as any).setData(next);
    applyWindow(next, view.visibleDays, view.windowStartMs);
    curKey = view.viewKey;
  } else if (want !== effMode) {
    // Type toggle on the same data: rebuild the series, keep the exact
    // visible range the visitor is looking at.
    const vr = chart.timeScale().getVisibleLogicalRange();
    effMode = want;
    buildSeries(want);
    (series as any).setData(next);
    if (vr) chart.timeScale().setVisibleLogicalRange(vr);
  } else {
    const prev = effMode === "candles" ? curCandles : curLine;
    const diff = firstDiffIndex(prev as any, next as any);
    if (!prev.length) { (series as any).setData(next); applyWindow(next, view.visibleDays, view.windowStartMs); }
    else if (diff === -1) { /* identical: nothing to do */ }
    else if (diff >= prev.length - 1 && next.length >= prev.length) {
      // Poll path: only the last point moved (or new points appended) — move
      // the live point instead of redrawing the whole series.
      // 1100: a series that SHRANK by exactly one tail point (a corrected
      // feed dropping its last row, a tail candle turned inconsistent and
      // filtered by shape()) also lands here — firstDiffIndex returns
      // next.length, which is prev.length - 1 — but the update loop below
      // then runs zero times and update() cannot delete, so the removed
      // point stayed drawn (and crosshair-readable) while curLine/
      // curCandles and the dot already followed the shorter series.
      // Shrinking by two or more already fell through to setData. A
      // shrink now does too (zoom preserved by the branch below, or a
      // re-window when nothing is left); tail moves and appends are
      // unchanged.
      for (let i = diff; i < next.length; i++) (series as any).update(next[i]);
    } else if (prev.length && prev[0].time === (next[0] as any)?.time) {
      // Same window, values changed throughout (unit switch): re-set the data
      // but keep the visitor's zoom/pan exactly where it was.
      const vr = chart.timeScale().getVisibleLogicalRange();
      (series as any).setData(next);
      if (vr) chart.timeScale().setVisibleLogicalRange(vr);
    } else {
      // Poll with a changed series head (sliding history window /
      // re-thinning): keep the visitor's visible TIME range instead
      // of snapping back to the range window every refresh.
      const vr = chart.timeScale().getVisibleRange();
      (series as any).setData(next);
      if (vr) { try { chart.timeScale().setVisibleRange(vr); } catch { applyWindow(next, view.visibleDays, view.windowStartMs); } }
      else applyWindow(next, view.visibleDays, view.windowStartMs);
    }
  }
  curLine = line;
  curCandles = candles;
  // The dashed last-price line follows the direction of the latest move.
  if (series && next.length) {
    const p = palette();
    const last: any = next[next.length - 1];
    const prevP: any = next[next.length - 2];
    const lv = effMode === "candles" ? last.close : last.value;
    const pv = prevP ? (effMode === "candles" ? prevP.close : prevP.value) : lv;
    series.applyOptions({ priceLineColor: lv > pv ? p.up : lv < pv ? p.dn : p.mut });
  }
  placeDotSoon();
}

export function hideChart(box: HTMLElement) {
  showGen++; // 0162: withdraw any pending size-wait draw (see showGen)
  // The box deliberately keeps its reserved geometry: #chart's height is
  // fixed at first paint, and collapsing the box when a series cannot be
  // drawn (failed/empty chart fetch) pulled everything below it up by the
  // full box height — a measured CLS source in the Phase 1 §1.9 traces.
  // An undrawn chart leaves the empty reserved pane, which is exactly the
  // state a no-JS visitor already sees; the plan's rule is to reserve
  // dimensions for charts, not to withdraw them after the fact.
  if (readoutEl) readoutEl.style.display = "none";
  if (dotEl) dotEl.style.display = "none";
}
