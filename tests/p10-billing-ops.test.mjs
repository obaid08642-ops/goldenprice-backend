import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { invoiceConfig, vatBreakdown, invoiceNumber, renderInvoice, issueInvoice } from "../invoices.js";

const root = new URL("..", import.meta.url).pathname;
const read = (p) => fs.readFileSync(root + p, "utf8");

test("VAT: none by default, inclusive carves out, exclusive adds", () => {
  assert.deepEqual(vatBreakdown(115, invoiceConfig({})), { net: 115, vat: 0, gross: 115, vatRatePct: 0, vatMode: "none" });
  const inc = vatBreakdown(115, invoiceConfig({ INVOICE_VAT_MODE: "inclusive", INVOICE_VAT_RATE_PCT: "15" }));
  assert.equal(inc.net, 100); assert.equal(inc.vat, 15); assert.equal(inc.gross, 115);
  const exc = vatBreakdown(100, invoiceConfig({ INVOICE_VAT_MODE: "exclusive", INVOICE_VAT_RATE_PCT: "15" }));
  assert.equal(exc.vat, 15); assert.equal(exc.gross, 115);
  // bogus rate never invents VAT
  assert.equal(invoiceConfig({ INVOICE_VAT_MODE: "inclusive", INVOICE_VAT_RATE_PCT: "999" }).vatMode, "none");
});

test("invoice numbering + honest receipt label + escaping", () => {
  assert.equal(invoiceNumber(invoiceConfig({}), 42, new Date("2026-12-31")), "RP-2026-000042");
  const inv = { number: "RP-2026-000001", kind: "invoice", issued_at: "2026-12-31", email: "<script>x</script>@a.b", plan: "pro", period: "monthly", provider: "paypal", event_ref: "capture:1", net: 19, vat: 0, vat_rate_pct: 0, vat_mode: "none", amount: 19, currency: "USD", seller_name: null, tax_id: null };
  const { title, html, text } = renderInvoice(inv, invoiceConfig({}));
  assert.equal(title, "Payment receipt"); // no seller identity configured
  assert.ok(!html.includes("<script>x")); assert.ok(html.includes("&lt;script&gt;"));
  assert.ok(text.includes("Total: 19.00 USD"));
  assert.equal(renderInvoice({ ...inv, seller_name: "Owner Co" }, invoiceConfig({})).title, "Tax invoice");
});

test("issueInvoice idempotent per provider event (fake db)", async () => {
  const rows = [];
  const db = (strings, ...vals) => {
    const q = strings.join("?");
    if (q.includes("CREATE TABLE")) return Promise.resolve([]);
    if (q.includes("INSERT INTO invoices")) {
      if (rows.some((r) => r.provider === vals[2] && r.event_ref === vals[3] && r.kind === vals[1])) return Promise.resolve([]);
      const row = { id: rows.length + 1, kind: vals[1], provider: vals[2], event_ref: vals[3], issued_at: new Date().toISOString() };
      rows.push(row); return Promise.resolve([{ id: row.id, issued_at: row.issued_at }]);
    }
    if (q.includes("UPDATE invoices SET number")) { rows[vals[1] - 1].number = vals[0]; return Promise.resolve([]); }
    if (q.includes("SELECT id, number")) return Promise.resolve(rows.filter((r) => r.provider === vals[0] && r.event_ref === vals[1] && r.kind === vals[2]));
    return Promise.resolve([]);
  };
  const a = await issueInvoice(db, { provider: "paypal", eventRef: "capture:9", clientId: 1, email: "a@b.c", plan: "pro", period: "monthly", amount: 19 }, {});
  const b = await issueInvoice(db, { provider: "paypal", eventRef: "capture:9", clientId: 1, email: "a@b.c", plan: "pro", period: "monthly", amount: 19 }, {});
  assert.match(a.number, /^RP-\d{4}-000001$/);
  assert.equal(b.duplicate, true); assert.equal(rows.length, 1);
});

test("wiring: clients issues invoice + credit note, routes exist, db DDL", () => {
  const c = read("clients.js");
  assert.match(c, /issueInvoice\(db, \{ provider, eventRef/);
  assert.match(c, /kind: "credit_note"/);
  assert.match(c, /app\.get\("\/api\/billing\/invoices"/);
  assert.match(c, /app\.get\("\/api\/admin\/invoices"/);
  assert.match(read("db.js"), /CREATE TABLE IF NOT EXISTS invoices/);
});

test("local-intent decontaminated: no smeared/foreign phrases", () => {
  const corpus = JSON.parse(read("web/src/data/local-intent-corpus.json"));
  const rows = Object.entries(corpus.phrases).flatMap(([cc, slugs]) =>
    Object.values(slugs).flatMap((ps) => ps.map((p) => [p, cc])));
  assert.equal(rows.length, corpus._phrases);
  assert.ok(corpus._phrases <= 60, `honest count ${corpus._phrases} (was 257 smeared)`);
  const byPhrase = new Map();
  for (const [p, cc] of rows) byPhrase.set(p, [...(byPhrase.get(p) || []), cc]);
  for (const [p, ccs] of byPhrase) assert.ok(ccs.length <= 3, `${p} in ${ccs.length} countries`);
  for (const [p, cc] of rows) if (p.includes("مصر")) assert.equal(cc, "EG", p);
  assert.match(read("web/scripts/mine-local-intent.mjs"), /droppedSmeared/);
});

test("coverage report counts every harvested layer separately", () => {
  const r = read("web/scripts/keyword-coverage-report.mjs");
  for (const layer of ["keywords-top", "kw2/toplangs", "kw2/round2", "local-intent-corpus"]) assert.ok(r.includes(layer), layer);
});

test("RSS + news sitemap + robots", () => {
  assert.match(read("web/src/pages/rss.xml.ts"), /application\/rss\+xml/);
  assert.match(read("web/src/pages/news-sitemap.xml.ts"), /sitemap-news/);
  assert.match(read("web/src/pages/news-sitemap.xml.ts"), /48 \* 3600/); // freshness window, no stale claim
  assert.match(read("web/src/pages/robots.txt.ts"), /news-sitemap\.xml/);
});

test("backup cycle automation + codemagic/CI hardening", () => {
  const bc = read("scripts/backup-cycle.mjs");
  assert.match(bc, /backup\.mjs/); assert.match(bc, /restore-drill\.mjs/); assert.match(bc, /OPS_ALERT_WEBHOOK_URL/);
  const cm = read("codemagic.yaml");
  assert.ok((cm.match(/npm ci/g) || []).length >= 2);
  assert.ok(!/npm install/.test(cm));
  assert.match(cm, /Fail fast on missing signing inputs/);
  const patch = read("docs/ops/ci-hardening.patch");
  assert.match(patch, /npm test/); assert.match(patch, /check-duplicate-similarity/);
});
