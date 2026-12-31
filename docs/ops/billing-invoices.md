# Invoices & VAT (Phase 10)

Every successful payment (PayPal capture/subscription sale, NOWPayments)
issues exactly one invoice, idempotent per provider event; refunds issue
a credit note. The customer is emailed the invoice number and can list /
download invoices with their request id + status token:
`GET /api/billing/invoices?id=&token=`,
`GET /api/billing/invoices/<number>?id=&token=` (`&format=text` for plain
text). Owner list: `GET /api/admin/invoices`.

## Owner configuration (no values invented in code)
Set on Render, names only here: `INVOICE_SELLER_NAME`,
`INVOICE_SELLER_ADDRESS`, `INVOICE_TAX_ID`, `INVOICE_VAT_RATE_PCT`,
`INVOICE_VAT_MODE` (`inclusive` = VAT carved out of the captured amount;
`exclusive` = VAT added on top — price checkout accordingly; `none` =
default), optional `INVOICE_PREFIX`, `INVOICE_FOOTER`.

Until seller name is set, documents are honestly labelled "Payment
receipt", not "Tax invoice". Which VAT rate/mode applies is a legal/
accounting decision for the owner's jurisdiction and customer mix —
confirm with an accountant before enabling; the code only does the
arithmetic and records the snapshot at issue time.

## CI / Codemagic hardening (Phase 10)
- `codemagic.yaml`: lockfile-exact `npm ci`, fail-fast signing-input
  checks, app-version validation, unit tests before build, asset
  generation, build caches. Still template until the owner's first run.
- `docs/ops/ci-hardening.patch`: adds root `npm test` + web guards to
  `validate.yml` and `npm ci` for the page-budget build. Workflow files
  cannot cross the GitHub App channel — owner applies:
  `git apply docs/ops/ci-hardening.patch` (plus `action-pinning.patch`).
