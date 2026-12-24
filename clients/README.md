# Radar Price API clients

Official zero-dependency clients for the Radar Price API
(docs + free key: https://radarprice.org/en/developers/ ,
spec: https://radarprice.org/openapi.json).

- `npm/` — JavaScript/TypeScript (`radarprice`, Node >=18 and browsers)
- `pypi/` — Python (`radarprice`, stdlib only)

Both cover every `/v1` path in the live OpenAPI spec: plans (no key),
symbols, overview, price, chart, rates, currencies, local,
local history (Local plan) and usage. Auth is the `x-api-key` header.
Publishing to npm/PyPI is an owner step; this directory is the source
of truth the published packages are built from.

The WordPress widget lives in `../wordpress/radar-price-widget/`
(shortcode `[radar_price]`, credit link opt-in and off by default —
site-wide setting, per-shortcode `credit="1"/"0"`, or per-widget
checkbox). Directory submission metadata for the API, clients and
plugin is prepared (not submitted) in
`../docs/api-directory-submission.json`; publishing/submitting
anywhere is an owner step.
