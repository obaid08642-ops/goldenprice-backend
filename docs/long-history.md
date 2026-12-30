# Long history (Phase 7 slice D)

- `GET /api/history/:symbol/long?years=1|5|10|max` (or `?from=YYYY-MM-DD&to=YYYY-MM-DD`, max 10y window)
  `&interval=daily|weekly|monthly` (last real close per bucket) `&format=json|csv`.
  JSON carries `coverage`: actual first/last day, span years, points, gaps >14d listed,
  largest gap, flat-candle share. Gaps are stated, never interpolated.
- `GET /api/history/:symbol/on/:date` — exact close if recorded, else last close before
  the date with `daysBefore` stated; `found:false` before the first recorded day.
- Page: `/en/history/` + `/ar/history/` (date lookup, coverage, CSV download).
- Admin: `GET /api/admin/data-quality` (admin auth) — per-symbol depth/freshness/gaps/
  flat share, graded excellent-10y/good/fair/poor/missing with reasons, counts with 10y/5y.
