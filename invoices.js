// Invoices + VAT (Phase 10 slice C). Config is owner-supplied via env —
// no seller identity, tax id, or VAT rate is invented in code. Until the
// owner sets INVOICE_SELLER_NAME the document is honestly labelled a
// payment receipt, not a tax invoice.
// Env: INVOICE_SELLER_NAME, INVOICE_SELLER_ADDRESS, INVOICE_TAX_ID,
// INVOICE_VAT_RATE_PCT (e.g. 15), INVOICE_VAT_MODE inclusive|exclusive|none
// (default none), INVOICE_PREFIX (default RP), INVOICE_FOOTER.
const num = (v) => { const n = Number(v); return Number.isFinite(n) ? n : null; };
const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;

export function invoiceConfig(env = process.env) {
  const mode = ["inclusive", "exclusive"].includes(env.INVOICE_VAT_MODE) ? env.INVOICE_VAT_MODE : "none";
  const ratePct = num(env.INVOICE_VAT_RATE_PCT);
  return {
    sellerName: String(env.INVOICE_SELLER_NAME || "").slice(0, 200),
    sellerAddress: String(env.INVOICE_SELLER_ADDRESS || "").slice(0, 400),
    taxId: String(env.INVOICE_TAX_ID || "").slice(0, 64),
    vatMode: mode === "none" || !(ratePct > 0 && ratePct <= 100) ? "none" : mode,
    vatRatePct: ratePct > 0 && ratePct <= 100 ? ratePct : 0,
    prefix: (String(env.INVOICE_PREFIX || "RP").replace(/[^A-Za-z0-9-]/g, "").slice(0, 12) || "RP"),
    footer: String(env.INVOICE_FOOTER || "").slice(0, 400),
  };
}

// Amount paid is what the provider captured (USD). inclusive: VAT is
// carved out of it; exclusive: VAT is added on top for display and the
// total due differs — callers must price checkout accordingly, so the
// invoice records both figures explicitly either way.
export function vatBreakdown(amount, cfg) {
  const gross = round2(Math.max(0, num(amount) || 0));
  if (cfg.vatMode === "none" || !cfg.vatRatePct)
    return { net: gross, vat: 0, gross, vatRatePct: 0, vatMode: "none" };
  if (cfg.vatMode === "inclusive") {
    const net = round2(gross / (1 + cfg.vatRatePct / 100));
    return { net, vat: round2(gross - net), gross, vatRatePct: cfg.vatRatePct, vatMode: "inclusive" };
  }
  const vat = round2(gross * cfg.vatRatePct / 100);
  return { net: gross, vat, gross: round2(gross + vat), vatRatePct: cfg.vatRatePct, vatMode: "exclusive" };
}

export const invoiceNumber = (cfg, id, date = new Date()) =>
  `${cfg.prefix}-${date.getUTCFullYear()}-${String(id).padStart(6, "0")}`;

let ready = null;
export function ensureInvoices(db) {
  return (ready ??= db`CREATE TABLE IF NOT EXISTS invoices (
    id SERIAL PRIMARY KEY, number TEXT UNIQUE, client_id INT, kind TEXT NOT NULL DEFAULT 'invoice',
    provider TEXT NOT NULL, event_ref TEXT NOT NULL, plan TEXT, period TEXT,
    email TEXT, amount NUMERIC NOT NULL, currency TEXT NOT NULL DEFAULT 'USD',
    net NUMERIC NOT NULL, vat NUMERIC NOT NULL DEFAULT 0, vat_rate_pct NUMERIC NOT NULL DEFAULT 0,
    vat_mode TEXT NOT NULL DEFAULT 'none', seller_name TEXT, tax_id TEXT,
    issued_at TIMESTAMPTZ NOT NULL DEFAULT now(), UNIQUE (provider, event_ref, kind))`
    .then(() => true, (e) => { ready = null; throw e; }));
}

// Idempotent: one invoice per provider event (webhook replays collide).
// kind 'credit_note' for refunds (amount stored negative by caller sign
// convention: pass the refunded amount, stored as negative net/vat/gross).
export async function issueInvoice(db, { provider, eventRef, clientId, email, plan, period, amount, currency = "USD", kind = "invoice" }, env = process.env) {
  if (!db || !provider || !eventRef || !(num(amount) > 0)) return null;
  const cfg = invoiceConfig(env);
  const sign = kind === "credit_note" ? -1 : 1;
  const b = vatBreakdown(amount, cfg);
  await ensureInvoices(db);
  const r = await db`INSERT INTO invoices (client_id, kind, provider, event_ref, plan, period, email, amount, currency, net, vat, vat_rate_pct, vat_mode, seller_name, tax_id)
    VALUES (${clientId ?? null}, ${kind}, ${provider}, ${eventRef}, ${plan ?? null}, ${period ?? null}, ${email ?? null},
      ${sign * b.gross}, ${currency}, ${sign * b.net}, ${sign * b.vat}, ${b.vatRatePct}, ${b.vatMode},
      ${cfg.sellerName || null}, ${cfg.taxId || null})
    ON CONFLICT (provider, event_ref, kind) DO NOTHING RETURNING id, issued_at`;
  if (!r.length) {
    const old = await db`SELECT id, number, issued_at FROM invoices WHERE provider = ${provider} AND event_ref = ${eventRef} AND kind = ${kind}`;
    return old[0] ? { ...old[0], duplicate: true } : null;
  }
  const number = invoiceNumber(cfg, r[0].id, new Date(r[0].issued_at || Date.now()));
  await db`UPDATE invoices SET number = ${number} WHERE id = ${r[0].id}`;
  return { id: r[0].id, number, issued_at: r[0].issued_at, ...b, kind };
}

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const money = (n, cur) => `${Number(n).toFixed(2)} ${esc(cur || "USD")}`;

export function renderInvoice(inv, cfg = invoiceConfig()) {
  const tax = !!(inv.seller_name || cfg.sellerName);
  const title = inv.kind === "credit_note" ? "Credit note" : tax ? "Tax invoice" : "Payment receipt";
  const rows = [
    ["Number", inv.number], ["Issued", new Date(inv.issued_at).toISOString().slice(0, 10)],
    ["Seller", inv.seller_name || cfg.sellerName || "Radar Price"],
    ...(cfg.sellerAddress ? [["Seller address", cfg.sellerAddress]] : []),
    ...((inv.tax_id || cfg.taxId) ? [["Tax ID", inv.tax_id || cfg.taxId]] : []),
    ["Billed to", inv.email || ""], ["Plan", `${inv.plan || ""}${inv.period ? ` (${inv.period})` : ""}`],
    ["Provider / reference", `${inv.provider} ${inv.event_ref}`],
    ["Net", money(inv.net, inv.currency)],
    ...(Number(inv.vat) ? [[`VAT ${Number(inv.vat_rate_pct)}% (${inv.vat_mode})`, money(inv.vat, inv.currency)]] : []),
    ["Total", money(inv.amount, inv.currency)],
  ];
  const text = `${title} ${inv.number}\n` + rows.map(([k, v]) => `${k}: ${v}`).join("\n") + (cfg.footer ? `\n${cfg.footer}` : "") + "\n";
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${esc(title)} ${esc(inv.number)}</title><style>body{font-family:system-ui,sans-serif;max-width:640px;margin:40px auto;padding:0 16px;color:#111}table{border-collapse:collapse;width:100%}td{padding:8px;border-bottom:1px solid #ddd}td:first-child{color:#555;width:40%}</style></head><body><h1>${esc(title)}</h1><table>${rows.map(([k, v]) => `<tr><td>${esc(k)}</td><td>${esc(v)}</td></tr>`).join("")}</table>${cfg.footer ? `<p>${esc(cfg.footer)}</p>` : ""}</body></html>`;
  return { title, text, html };
}
