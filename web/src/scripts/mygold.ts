// My Gold — browser side. Holdings live ONLY in this browser's localStorage
// (key rp-mygold-v1); nothing is sent to any server except the anonymous
// price fetches every page already makes (/api/overview + /api/rates).
// All valuation maths is in ../lib/mygold-math.ts (unit-tested); a holding
// whose price or FX rate is missing renders "unavailable", never a number.
import { fmt, pct } from "../lib/format";
import { tpForm } from "../lib/plural";
import { track } from "./analytics";
import { METALS, karatToPurity, purityToKarat, summarize, sanitizeHoldings, type Holding, type MetalSym } from "../lib/mygold-math";
import { createSnapshotFetcher } from "../lib/snapshot-client"; // Phase 4: snapshot CDN switch, origin fallback

interface Preset { label: string; sym: MetalSym; grams: number; fine: number }
interface Boot {
  lang: string; api: string; snapshot?: string; bcp: string;
  ui: Record<string, string>;
  countries: [string, string][]; // [country code, currency]
  presets: Preset[];
  metalNames: Record<string, string>;
}

const bootEl = document.getElementById("main");
if (bootEl) {
  const boot = JSON.parse(bootEl.dataset.boot || "{}") as Boot;
  const lang = boot.lang as any;
  const ui = (k: string, v: Record<string, string | number> = {}) => (boot.ui[k] ?? k).replace(/\{(\w+)\}/g, (_, n) => String(v[n] ?? ""));
  const $ = (id: string) => document.getElementById(id);
  const LS_KEY = "rp-mygold-v1", LS_CUR = "rp-mygold-cur";

  // 0245: every other storage read on the site is guarded (0134 class) —
  // these three were not. Where storage access itself throws (blocked
  // cookies/site data), the displayCur read killed the whole script
  // before first render, and the detectFromTrace reads rejected
  // unhandled. Blocked storage must degrade to session-only, like save().
  const lsGet = (k: string): string | null => { try { return localStorage.getItem(k); } catch { return null; } };
  let holdings: Holding[] = [];
  try { holdings = sanitizeHoldings(JSON.parse(lsGet(LS_KEY) || "[]")); } catch { holdings = []; }
  let displayCur = lsGet(LS_CUR) || "";
  let prices: Partial<Record<MetalSym, number | null>> = {};
  let rates: Record<string, number> = {};
  let editingId: string | null = null;
  // 0710: the edited holding's own purity/sym/karat-select value, captured
  // in fillForm() — see the keepPurity guard on submit.
  let editingPurity: number | null = null;
  let editingSym: MetalSym | null = null;
  let editingKarat: string | null = null;

  const save = () => { try { localStorage.setItem(LS_KEY, JSON.stringify(holdings)); } catch { /* private mode: session-only */ } };
  const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
  const money = (v: number | null) => (v == null ? ui("mg_unavailable") : `${fmt(lang, v)} ${displayCur}`);

  function detectCurrency(): string {
    try {
      const pref = JSON.parse(localStorage.getItem("pref") || "null");
      const seg = typeof pref?.path === "string" ? pref.path.split("/").filter(Boolean)[1] : null;
      const hit = seg ? boot.countries.find(([c]) => c === seg.toUpperCase()) : null;
      if (hit) return hit[1];
    } catch { /* fall through */ }
    return "USD";
  }

  async function detectFromTrace() {
    if (lsGet(LS_CUR)) return;
    try {
      // Consumption round 2: reuse consent's session-cached region /
      // shared trace promise before firing another /cdn-cgi/trace.
      let cachedLoc = ""; try { const r = sessionStorage.getItem("rp_region"); if (r && /^[A-Z]{2}$/.test(r)) cachedLoc = r; } catch { /* blocked */ }
      const shared = (window as any).__rpGeoTrace as Promise<string> | undefined;
      const ctl = new AbortController(); const tm = setTimeout(() => ctl.abort(), 1500); const txt = cachedLoc ? `loc=${cachedLoc}` : shared ? await Promise.race([shared, new Promise<never>((_, rej) => setTimeout(() => rej(new Error("geo trace timeout")), 1500))]).finally(() => clearTimeout(tm)) : await fetch("/cdn-cgi/trace", { signal: ctl.signal }).then((r) => r.text()).finally(() => clearTimeout(tm)); // 0300: same 1.5 s trace budget as root/geo
      const loc = /loc=([A-Z]{2})/.exec(txt)?.[1];
      const hit = loc ? boot.countries.find(([c]) => c === loc) : null;
      if (hit && !lsGet(LS_CUR)) { displayCur = hit[1]; syncCurSelect(); render(); }
    } catch { /* not on Cloudflare: keep USD */ }
  }

  function syncCurSelect() {
    const sel = $("mg-cur") as HTMLSelectElement | null;
    if (sel && rates[displayCur]) sel.value = displayCur;
  }

  let curCodesSig = ""; // 0315: last built currency-code set
  function buildCurrencySelects() {
    const codes = Object.keys(rates).filter((c) => rates[c] > 0).sort();
    // 0315: the 60 s poll rebuilt both selects (~160 options each, plus a
    // fresh Intl.DisplayNames) even when the code set had not moved —
    // wiping focus / an open dropdown mid-interaction. Rebuild only when
    // the set changes; the value sync below still runs every poll.
    const sig = codes.join(",");
    if (sig === curCodesSig) { syncCurSelect(); return; }
    curCodesSig = sig;
    const dn = (() => { try { return new Intl.DisplayNames([boot.bcp], { type: "currency" }); } catch { return null; } })(); // 0147: one instance for every currency code, not one per code
    const name = (c: string) => { try { return dn?.of(c) || c; } catch { return c; } };
    for (const id of ["mg-cur", "mg-buycur"]) {
      const sel = $(id) as HTMLSelectElement | null;
      if (!sel) continue;
      const keep = sel.value;
      sel.innerHTML = codes.map((c) => `<option value="${esc(c)}">${esc(c)} — ${esc(name(c))}</option>`).join(""); // 0355: esc(c) defence in depth
      if (id === "mg-cur") sel.value = rates[displayCur] ? displayCur : "USD";
      else if (keep && rates[keep]) sel.value = keep;
    }
  }

  function render() {
    const s = summarize(holdings, prices, rates, displayCur);
    const total = $("mg-total"); if (total) total.textContent = holdings.length === 0 ? "—" : money(s.totalValue);
    const cost = $("mg-cost"); if (cost) cost.textContent = s.totalCost == null ? "—" : money(s.totalCost);
    const gain = $("mg-gain");
    if (gain) {
      gain.textContent = s.gain == null ? "—" : `${money(s.gain)} (${pct(lang, s.gainPct)})`;
      gain.className = s.gain == null ? "" : s.gain >= 0 ? "up" : "dn";
    }
    const ratio = $("mg-ratio-row");
    if (ratio) {
      ratio.style.display = s.ratio != null ? "" : "none";
      const rv = $("mg-ratio"); if (rv && s.ratio != null) rv.textContent = fmt(lang, s.ratio);
    }
    const partial = $("mg-partial");
    if (partial) {
      partial.style.display = s.partial ? "" : "none";
      if (s.partial) partial.textContent = tpForm(lang, "mg_partial", s.pricedCount, { m: holdings.length }, boot.ui["mg_partial"] ?? "mg_partial");
    }
    const empty = $("mg-empty"); if (empty) empty.style.display = holdings.length === 0 ? "" : "none";
    const list = $("mg-list");
    if (list) {
      // 0351: esc(h.id) at every data-id below is defence in depth —
      // sanitizeHolding already regenerates any id outside
      // [A-Za-z0-9_-]{1,64}, so an imported id can never break out
      // of the attribute into this innerHTML.
      const listHtml = holdings.map((h, i) => {
        const r = s.rows[i];
        const k = h.sym === "GOLD" ? purityToKarat(h.purity) : null;
        const spec = `${fmt(lang, h.qty)} ${h.unit === "oz" ? ui("mg_unit_oz") : ui("mg_unit_g")}${k ? ` · ${k}K` : h.purity < 0.9995 ? ` · ${fmt(lang, h.purity * 100)}%` : ""}`;
        const sub = [esc(h.label || ""), h.buyDate || ""].filter(Boolean).join(" · ");
        return `<div class="card mg-row" data-id="${esc(h.id)}">
  <div class="mg-row-main"><strong>${esc(boot.metalNames[h.sym] || h.sym)}</strong> <span class="k">${esc(spec)}</span>${sub ? `<div class="k">${sub}</div>` : ""}</div>
  <div class="mg-row-val"><strong>${money(r.value)}</strong><div class="k">${r.cost == null ? ui("mg_cost_unknown") : `${ui("mg_total_cost")}: ${money(r.cost)}`}</div>${r.gain != null ? `<div class="${r.gain >= 0 ? "up" : "dn"}">${money(r.gain)} (${pct(lang, r.gainPct)})</div>` : ""}</div>
  <div class="mg-row-act"><button type="button" class="btn mg-edit" data-id="${esc(h.id)}" aria-label="${esc(ui("mg_edit"))}: ${esc(boot.metalNames[h.sym] || h.sym)} ${esc(spec)}">${ui("mg_edit")}</button><button type="button" class="btn mg-del" data-id="${esc(h.id)}" aria-label="${esc(ui("mg_delete"))}: ${esc(boot.metalNames[h.sym] || h.sym)} ${esc(spec)}">${ui("mg_delete")}</button></div>
</div>`;
      }).join("");
      // 0315: unchanged holdings HTML is not re-parsed on the 60 s poll
      // (focus on an edit/delete button survived only between polls).
      if (list.innerHTML !== listHtml) list.innerHTML = listHtml;
    }
  }

  const snapshot = createSnapshotFetcher({ url: boot.snapshot });
  let loadBusy = false; // 0153: interval + visibilitychange could overlap a slow fetch (older response overwriting newer)
  async function load(): Promise<boolean> {
    if (loadBusy) return true; // a poll is already in flight: not a failure, no backoff
    loadBusy = true;
    const ctl = new AbortController();
    const tm = setTimeout(() => ctl.abort(), 15_000);
    try {
      let o: any, r: any;
      if (snapshot.enabled) {
        try { const snap = await snapshot.fetchSnapshot(ctl.signal); o = snap.overview; r = snap.rates; if (!o?.items || !r?.rates) throw new Error("snapshot incomplete"); }
        catch { [o, r] = await Promise.all([
          fetch(`${boot.api}/api/overview`, { signal: ctl.signal }).then((x) => x.json()),
          fetch(`${boot.api}/api/rates`, { signal: ctl.signal }).then((x) => x.json()),
        ]); }
      } else {
        [o, r] = await Promise.all([
          fetch(`${boot.api}/api/overview`, { signal: ctl.signal }).then((x) => x.json()),
          fetch(`${boot.api}/api/rates`, { signal: ctl.signal }).then((x) => x.json()),
        ]);
      }
      if (o?.items && r?.rates) {
        // 0153: a NaN/Infinity price or rate rendered money as NaN/Infinity
        // over the last good render; keep only finite positives.
        // 0355: keys too, not only values — a malformed rate key was
        // interpolated raw into the currency <option> innerHTML below.
        rates = Object.fromEntries(Object.entries(r.rates as Record<string, number>).filter(([c, v]) => /^[A-Z]{3}$/.test(c) && Number.isFinite(v) && v > 0));
        prices = Object.fromEntries(METALS.map((m) => { const p = o.items[m]?.price; return [m, Number.isFinite(p) && p > 0 ? p : null]; })) as typeof prices;
        if (!displayCur || !rates[displayCur]) displayCur = rates[displayCur] ? displayCur : detectCurrency();
        buildCurrencySelects();
        render();
        return true;
      }
      return false;
    } catch { return false; /* keep last render; holdings stay visible with unavailable values */ } finally { clearTimeout(tm); loadBusy = false; }
  }

  // ---- form ----
  const f = (id: string) => $(id) as HTMLInputElement | HTMLSelectElement | null;
  function currentPurity(): number {
    const sym = (f("mg-sym") as HTMLSelectElement).value as MetalSym;
    const presetSel = f("mg-preset") as HTMLSelectElement;
    if (presetSel.value) return boot.presets[+presetSel.value].fine;
    if (sym === "GOLD") return karatToPurity(parseFloat((f("mg-karat") as HTMLSelectElement).value) || 24);
    return 1;
  }
  function syncFormMode() {
    const sym = (f("mg-sym") as HTMLSelectElement).value as MetalSym;
    const presetSel = f("mg-preset") as HTMLSelectElement;
    presetSel.innerHTML = `<option value="">${ui("mg_preset_custom")}</option>` + boot.presets.map((p, i) => p.sym === sym ? `<option value="${i}">${esc(p.label)}</option>` : "").join("");
    const karatRow = $("mg-karat-row"); if (karatRow) karatRow.style.display = sym === "GOLD" && !presetSel.value ? "" : "none";
  }
  function fillForm(h: Holding) {
    (f("mg-sym") as HTMLSelectElement).value = h.sym;
    syncFormMode();
    (f("mg-qty") as HTMLInputElement).value = String(h.qty);
    (f("mg-unit") as HTMLSelectElement).value = h.unit;
    const k = purityToKarat(h.purity);
    if (h.sym === "GOLD" && k) (f("mg-karat") as HTMLSelectElement).value = String(k);
    // 0710: a non-standard purity (coin preset 0.9167, silver bar 0.999,
    // imported 22K) has no karat option to restore into, and non-gold has
    // no purity control at all — capture the holding's own purity so an
    // unrelated edit cannot silently rewrite it to 1 on submit.
    editingPurity = h.purity; editingSym = h.sym;
    editingKarat = (f("mg-karat") as HTMLSelectElement).value;
    (f("mg-price") as HTMLInputElement).value = h.buyPrice != null ? String(h.buyPrice) : "";
    if (h.buyCur) (f("mg-buycur") as HTMLSelectElement).value = h.buyCur;
    (f("mg-date") as HTMLInputElement).value = h.buyDate || "";
    (f("mg-label") as HTMLInputElement).value = h.label || "";
  }
  function resetForm() {
    editingId = null; editingPurity = null; editingSym = null; editingKarat = null;
    (f("mg-qty") as HTMLInputElement).value = "";
    (f("mg-price") as HTMLInputElement).value = "";
    (f("mg-date") as HTMLInputElement).value = "";
    (f("mg-label") as HTMLInputElement).value = "";
    (f("mg-preset") as HTMLSelectElement).value = "";
    const add = $("mg-add-title"); if (add) add.textContent = ui("mg_add");
    syncFormMode();
  }

  $("mg-form")?.addEventListener("submit", (e) => {
    e.preventDefault();
    const sym = (f("mg-sym") as HTMLSelectElement).value as MetalSym;
    const presetSel = f("mg-preset") as HTMLSelectElement;
    const preset = presetSel.value ? boot.presets[+presetSel.value] : null;
    let qty = parseFloat((f("mg-qty") as HTMLInputElement).value);
    let unit = (f("mg-unit") as HTMLSelectElement).value as "g" | "oz";
    if (preset) { qty = preset.grams; unit = "g"; }
    if (!Number.isFinite(qty) || qty <= 0) { (f("mg-qty") as HTMLInputElement).focus(); return; }
    const priceRaw = parseFloat((f("mg-price") as HTMLInputElement).value);
    // 0710: untouched purity controls (same sym, same karat value, no
    // preset chosen) keep the edited holding's original purity; an
    // explicit karat/preset/sym change still wins via currentPurity().
    const keepPurity = !preset && editingPurity != null && sym === editingSym &&
      (f("mg-karat") as HTMLSelectElement).value === editingKarat;
    const h: Holding = {
      id: editingId || Math.random().toString(36).slice(2, 10),
      sym, qty, unit,
      purity: keepPurity ? editingPurity! : currentPurity(),
      buyPrice: Number.isFinite(priceRaw) && priceRaw >= 0 ? priceRaw : null,
      buyCur: (f("mg-buycur") as HTMLSelectElement).value || displayCur,
      buyDate: (f("mg-date") as HTMLInputElement).value || null,
      label: (f("mg-label") as HTMLInputElement).value.trim().slice(0, 80),
    };
    if (preset) h.label = h.label || preset.label;
    // 0450: capture edit-vs-add BEFORE resetForm() — it clears
    // editingId, so track() reading it afterwards always reported
    // holding_add and holding_edit never fired.
    const wasEditing = !!editingId; // mirrors the map/push branch below
    if (editingId) holdings = holdings.map((x) => (x.id === editingId ? h : x));
    else holdings.push(h);
    save(); resetForm(); render();
    track(wasEditing ? "holding_edit" : "holding_add", { asset: sym });
  });
  $("mg-cancel")?.addEventListener("click", resetForm);
  $("mg-sym")?.addEventListener("change", syncFormMode);
  $("mg-preset")?.addEventListener("change", () => {
    const presetSel = f("mg-preset") as HTMLSelectElement;
    const preset = presetSel.value ? boot.presets[+presetSel.value] : null;
    if (preset) (f("mg-qty") as HTMLInputElement).value = String(preset.grams);
    syncFormMode();
  });
  $("mg-list")?.addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest("button") as HTMLButtonElement | null;
    if (!b) return;
    const id = b.dataset.id!;
    if (b.classList.contains("mg-del")) { const idx = holdings.findIndex((h) => h.id === id); holdings = holdings.filter((h) => h.id !== id); if (editingId === id) resetForm(); save(); render(); const next = document.querySelectorAll<HTMLButtonElement>("#mg-list .mg-del")[Math.min(Math.max(idx, 0), holdings.length - 1)]; (next || $("mg-holdings-title"))?.focus(); }
    if (b.classList.contains("mg-edit")) { const h = holdings.find((x) => x.id === id); if (h) { editingId = id; fillForm(h); const add = $("mg-add-title"); if (add) { add.textContent = ui("mg_edit"); add.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" }); add.focus({ preventScroll: true }); } } } // 0134: reduced-motion + focus follows the edit form (0710: braces before the comment — inside it they never closed and the staged file did not parse)
  });
  $("mg-cur")?.addEventListener("change", () => {
    displayCur = (f("mg-cur") as HTMLSelectElement).value;
    try { localStorage.setItem(LS_CUR, displayCur); } catch { /* ignore */ }
    render();
    track("currency_switch", { currency: displayCur, context: "my_gold" });
  });

  // ---- export / import ----
  $("mg-export")?.addEventListener("click", () => {
    const blob = new Blob([JSON.stringify({ app: "radar-price-mygold", version: 1, holdings }, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "my-gold.json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  });
  $("mg-import-file")?.addEventListener("change", async () => {
    const input = $("mg-import-file") as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    try {
      // 0305: bound the import before reading it — file.text() +
      // JSON.parse of an arbitrarily large file (a wrong pick, a
      // multi-hundred-MB JSON) blocked the main thread / OOMed the
      // tab. A real export holds at most 500 sanitized holdings
      // (sanitizeHoldings cap), a few tens of KB; 1 MB is generous
      // headroom and lands in the existing import-error message.
      if (file.size > 1_000_000) throw new Error("too large");
      const j = JSON.parse(await file.text());
      const list = sanitizeHoldings(Array.isArray(j) ? j : j?.holdings);
      // 1110: zero surviving holdings is an import error however the
      // source looked — the old condition threw only when the source
      // array was itself empty/absent, so a wrong file whose holdings
      // were all invalid (unknown sym, non-positive qty, junk rows)
      // sanitized to [] and then replaced AND SAVED over the visitor's
      // real holdings, silently wiping them with no error shown. An
      // empty export already landed in the error below; an
      // all-invalid one now does too, and existing holdings stay.
      if (!list.length) throw new Error("empty");
      holdings = list; save(); resetForm(); render();
    } catch {
      const err = $("mg-import-err"); if (err) { err.style.display = ""; err.textContent = ui("mg_import_err"); }
    }
    input.value = "";
  });

  if (!displayCur) displayCur = detectCurrency();
  syncFormMode();
  render();
  // Scale (2026-12-21): was a fixed setInterval — no jitter (every
  // open tab that landed together polled in lockstep) and no failure
  // backoff (during an API outage every tab kept hitting it at full
  // cadence forever). Timeout chain like live.ts: +-15% jitter (cap
  // +-30 s) around the nominal delay, x2 backoff to 5 min on failure,
  // reset on success; hidden tabs do not poll or reschedule and
  // catch up immediately on return (0130 behaviour preserved).
  let pollDelay = 60_000;
  let pollTimer: ReturnType<typeof setTimeout> | undefined;
  const schedule = () => { clearTimeout(pollTimer); const j = Math.min(pollDelay * 0.15, 30_000); pollTimer = setTimeout(tick, pollDelay + (Math.random() * 2 - 1) * j); };
  const run = async () => { const ok = await load(); pollDelay = ok ? 60_000 : Math.min(pollDelay * 2, 300_000); schedule(); return ok; };
  const tick = () => { if (!document.hidden) void run(); };
  run().then(detectFromTrace);
    document.addEventListener("visibilitychange", () => { if (!document.hidden) { pollDelay = 60_000; tick(); } });
}
