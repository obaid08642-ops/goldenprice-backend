# KEYWORD RESEARCH DATABASE — Master Plan Phase 2, §2.11

The database itself is **not copied into this folder** — a copy would drift.
The single source of truth is the record set in the repository:

```
web/src/data/kw2/records/*.json     315 files · 323 records · 109,412 phrases
```

(323 records in 315 files: 8 currency paths — `usd-cad, usd-chf, usd-cny,
usd-egp, usd-inr, usd-jpy, usd-sar, usd-try` — carry the fuller B6 forex
record over the reduced B7 currency record at the same path, by programme
precedence, PR #383.)

## This folder

- `INDEX.csv` — one row per record file: phrase totals (admitted / DENIED /
  GAP), language and market counts, cited local forms, question stems,
  intent-family dispositions, and the record's own status text.
  **Generated** from the records on current main at Phase 2 sign-off
  (generator: `~/workspace/gp-growth/phase2-gen/gen-map-index.py`).
  Note: `status_*_as_recorded` columns are the records' build-time text;
  several predate the consolidated integration (#383). The live wiring proof
  is `check-kw2.mjs` §8/§9 green on main, not the status text.

## Totals at sign-off (2026-12-06)

| Metric | Count |
|---|---|
| Records | 323 (157 assets + 166 USD pairs) in 315 files |
| Phrases | 109,412 |
| Admitted (satisfiable) | 101,072 |
| DENIED (with reason) | 6,390 |
| GAP (with named reason) | 1,950 |
| Phrase languages | 97 |
| Cited local forms wired | 1,250 across 50 combos |
| Question-stem languages | 9 |

Schema: `../KEYWORD_DATA_MODEL.md`. Phrase → page registry:
`../KEYWORD_TO_URL_MAP.csv`. Quality gates: `../KEYWORD_QUALITY_RULES.md`.
