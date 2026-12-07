// My Gold — browser side. Holdings live ONLY in this browser's localStorage
// (key rp-mygold-v1); nothing is sent to any server except the anonymous
// price fetches every page already makes (/api/overview + /api/rates).
// All valuation maths is in ../lib/mygold-math.ts (unit-tested); a holding
// whose price or FX rate is missing renders "unavailable", never a number.
import { fmt, pct } from "../lib/format";
import { track } from "./analytics";
import { METALS, karatToPurity, purityToKarat, summarize, sanitizeHoldings, type Holding, type MetalSym } from "../lib/mygold-math";

interface Preset { label: string; sym: MetalSym; grams: number; fine: number }
interface Boot {
  lang: string; api: string; bcp: string;
  ui: Record<string, string>;
  countries: [string, string][]; // [country code, currency]
  presets: Preset[];
  metalNames: Record<string, string>;
}

const bootEl = document.getElementById("mg-page");
if (bootEl) {
  const boot = JSON.parse(bootEl.dataset.boot || "{}") as Boot;
  const lang = boot.lang as any;
  const ui = (k: string, v: Record<string, string | number> = {}) => (boot.ui[k] ?? k).replace(/\{(\w+)\}/g, (_, n) => String(v[n] ?? ""));
  const $ = (id: string) => document.getElementById(id);
  const LS_KEY = "rp-mygold-v1", LS_CUR = "rp-mygold-cur";

  let holdings: Holding[] = [];
  try { holdings = sanitizeHoldings(JSON.parse(localStorage.getItem(LS_KEY) || "[]")); } catch { holdings = []; }
  let displayCur = localStorage.getItem(LS_CUR) || "";
  let prices: Partial<Record<MetalSym, number | null>> = {};
  let rates: Record<string, number> = {};
  let editingId: string | null = null;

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
    if (localStorage.getItem(LS_CUR)) return;
    try {
      const txt = await fetch("/cdn-cgi/trace").then((r) => r.text());
      const loc = /loc=([A-Z]{2})/.exec(txt)?.[1];
      const hit = loc ? boot.countries.find(([c]) => c === loc) : null;
      if (hit && !localStorage.getItem(LS_CUR)) { displayCur = hit[1]; syncCurSelect(); render(); }
    } catch { /* not on Cloudflare: keep USD */ }
  }

  function syncCurSelect() {
    const sel = $("mg-cur") as HTMLSelectElement | null;
    if (sel && rates[displayCur]) sel.value = displayCur;
  }

  function buildCurrencySelects() {
    const codes = Object.keys(rates).filter((c) => rates[c] > 0).sort();
    const name = (c: string) => { try { return new Intl.DisplayNames([boot.bcp], { type: "currency" }).of(c) || c; } catch { return c; } };
    for (const id of ["mg-cur", "mg-buycur"]) {
      const sel = $(id) as HTMLSelectElement | null;
      if (!sel) continue;
      const keep = sel.value;
      sel.innerHTML = codes.map((c) => `<option value="${c}">${c} — ${esc(name(c))}</option>`).join("");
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
      if (s.partial) partial.textContent = ui("mg_partial", { n: s.pricedCount, m: holdings.length });
    }
    const empty = $("mg-empty"); if (empty) empty.style.display = holdings.length === 0 ? "" : "none";
    const list = $("mg-list");
    if (list) {
      list.innerHTML = holdings.map((h, i) => {
        const r = s.rows[i];
        const k = h.sym === "GOLD" ? purityToKarat(h.purity) : null;
        const spec = `${fmt(lang, h.qty)} ${h.unit === "oz" ? ui("mg_unit_oz") : ui("mg_unit_g")}${k ? ` · ${k}K` : h.purity < 0.9995 ? ` · ${fmt(lang, h.purity * 100)}%` : ""}`;
        const sub = [esc(h.label || ""), h.buyDate || ""].filter(Boolean).join(" · ");
        return `<div class="card mg-row" data-id="${h.id}">
  <div class="mg-row-main"><strong>${esc(boot.metalNames[h.sym] || h.sym)}</strong> <span class="k">${esc(spec)}</span>${sub ? `<div class="k">${sub}</div>` : ""}</div>
  <div class="mg-row-val"><strong>${money(r.value)}</strong><div class="k">${r.cost == null ? ui("mg_cost_unknown") : `${ui("mg_total_cost")}: ${money(r.cost)}`}</div>${r.gain != null ? `<div class="${r.gain >= 0 ? "up" : "dn"}">${money(r.gain)} (${pct(lang, r.gainPct)})</div>` : ""}</div>
  <div class="mg-row-act"><button type="button" class="btn mg-edit" data-id="${h.id}">${ui("mg_edit")}</button><button type="button" class="btn mg-del" data-id="${h.id}">${ui("mg_delete")}</button></div>
</div>`;
      }).join("");
    }
  }

  async function load() {
    try {
      const [o, r] = await Promise.all([
        fetch(`${boot.api}/api/overview`).then((x) => x.json()),
        fetch(`${boot.api}/api/rates`).then((x) => x.json()),
      ]);
      if (o?.items && r?.rates) {
        rates = r.rates;
        prices = Object.fromEntries(METALS.map((m) => [m, o.items[m]?.price ?? null])) as typeof prices;
        if (!displayCur || !rates[displayCur]) displayCur = rates[displayCur] ? displayCur : detectCurrency();
        buildCurrencySelects();
        render();
      }
    } catch { /* keep last render; holdings stay visible with unavailable values */ }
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
    (f("mg-price") as HTMLInputElement).value = h.buyPrice != null ? String(h.buyPrice) : "";
    if (h.buyCur) (f("mg-buycur") as HTMLSelectElement).value = h.buyCur;
    (f("mg-date") as HTMLInputElement).value = h.buyDate || "";
    (f("mg-label") as HTMLInputElement).value = h.label || "";
  }
  function resetForm() {
    editingId = null;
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
    const h: Holding = {
      id: editingId || Math.random().toString(36).slice(2, 10),
      sym, qty, unit,
      purity: currentPurity(),
      buyPrice: Number.isFinite(priceRaw) && priceRaw >= 0 ? priceRaw : null,
      buyCur: (f("mg-buycur") as HTMLSelectElement).value || displayCur,
      buyDate: (f("mg-date") as HTMLInputElement).value || null,
      label: (f("mg-label") as HTMLInputElement).value.trim().slice(0, 80),
    };
    if (preset) h.label = h.label || preset.label;
    if (editingId) holdings = holdings.map((x) => (x.id === editingId ? h : x));
    else holdings.push(h);
    save(); resetForm(); render();
    track(editingId ? "holding_edit" : "holding_add", { asset: sym });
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
    if (b.classList.contains("mg-del")) { holdings = holdings.filter((h) => h.id !== id); if (editingId === id) resetForm(); save(); render(); }
    if (b.classList.contains("mg-edit")) { const h = holdings.find((x) => x.id === id); if (h) { editingId = id; fillForm(h); const add = $("mg-add-title"); if (add) add.textContent = ui("mg_edit"); window.scrollTo({ top: 0, behavior: "smooth" }); } }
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
      const j = JSON.parse(await file.text());
      const list = sanitizeHoldings(Array.isArray(j) ? j : j?.holdings);
      if (!list.length && !(Array.isArray(j) ? j : j?.holdings)?.length) throw new Error("empty");
      holdings = list; save(); resetForm(); render();
    } catch {
      const err = $("mg-import-err"); if (err) { err.style.display = ""; err.textContent = ui("mg_import_err"); }
    }
    input.value = "";
  });

  if (!displayCur) displayCur = detectCurrency();
  syncFormMode();
  render();
  load().then(detectFromTrace);
  setInterval(load, 60_000);
}
