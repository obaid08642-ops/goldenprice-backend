// The single database statement behind one batch (slice 2).
//
// Operation accounting (official rule, README-AR.md §1): one SQL statement
// = one Prisma operation, and explicit BEGIN/COMMIT each count too. So the
// whole batch — idempotency ledger, tick history insert, latest-price
// upsert for up to 157 assets — is ONE statement executed in autocommit:
//   ledger : insert batch_key; on conflict it returns no row, and the
//            joins below then insert nothing => replaying a batch is a
//            no-op that still costs exactly 1 op (the duplicate check is
//            not free, and the model in tools/write-ops-model.mjs says so).
//   ticks  : multi-row insert from unnest() arrays, (symbol, ts) conflict
//            = first write wins, overlapping batches cannot double-insert.
//   latest : upsert guarded by ts, so an old batch arriving late can
//            never overwrite a newer price.
// Wrapping this in an explicit transaction would triple the cost
// (BEGIN + statement + COMMIT = 3 ops/batch = 129,600/month); a separate
// "SELECT to check the key first" would double it (86,400/month). Neither
// is needed: the statement is atomic on its own.
//
// This file only builds the statement + parameters. Executing it is the
// write endpoint's job (transport contract in WRITE-CONTRACT-AR.md);
// nothing here connects anywhere.
//
// Table names reconciled 2026-12-26 against the real schema (db.js
// initDb; there is no Prisma ORM schema — "Prisma" is the hosted
// Postgres): price_ticks(symbol, ts, price double, src) EXISTS.
// ingest_batches and latest_prices do NOT exist yet; SCHEMA_SQL below is
// the exact DDL to create them plus the unique index ON CONFLICT needs
// (today price_ticks has only a non-unique index; dedupe any existing
// (symbol, ts) duplicates before creating the unique index).

export const STATEMENTS_PER_BATCH = 1;

export const BATCH_SQL = `
WITH ledger AS (
  INSERT INTO ingest_batches (idempotency_key, window_start, row_count)
  VALUES ($1, $6, $7)
  ON CONFLICT (idempotency_key) DO NOTHING
  RETURNING idempotency_key
),
input AS (
  SELECT * FROM unnest($2::text[], $3::numeric[], $4::timestamptz[], $5::text[])
    AS t(symbol, price, ts, src)
),
ticks AS (
  INSERT INTO price_ticks (symbol, price, ts, src)
  SELECT i.symbol, i.price, i.ts, i.src
  FROM input i JOIN ledger ON true
  ON CONFLICT (symbol, ts) DO NOTHING
  RETURNING symbol
),
latest AS (
  INSERT INTO latest_prices (symbol, price, ts, src, batch_key)
  SELECT i.symbol, i.price, i.ts, i.src, $1
  FROM input i JOIN ledger ON true
  ON CONFLICT (symbol) DO UPDATE
    SET price = EXCLUDED.price, ts = EXCLUDED.ts,
        src = EXCLUDED.src, batch_key = EXCLUDED.batch_key
    WHERE EXCLUDED.ts > latest_prices.ts
  RETURNING symbol
)
SELECT
  (SELECT count(*) FROM ledger) AS ledger_inserted,
  (SELECT count(*) FROM ticks)  AS ticks_inserted,
  (SELECT count(*) FROM latest) AS latest_upserted
`.trim();

// Parameters as parallel arrays for unnest(). Price goes as a string so
// numeric precision is not lost through a float round-trip; ts as ISO.
export function buildBatchStatement(batch) {
  return {
    sql: BATCH_SQL,
    statementCount: STATEMENTS_PER_BATCH,
    params: [
      batch.batchKey,
      batch.rows.map((r) => r.symbol),
      batch.rows.map((r) => String(r.price)),
      batch.rows.map((r) => new Date(r.ts).toISOString()),
      batch.rows.map((r) => r.sourceSlot),
      new Date(batch.windowStartMs).toISOString(),
      batch.rowCount,
    ],
  };
}

// DDL for the endpoint side (reference, not executed by this code).
// price_ticks already exists (db.js): symbol text, ts timestamptz,
// price double precision, src text — do NOT recreate it. The unique
// index is what ON CONFLICT (symbol, ts) requires; create it only after
// deduping existing (symbol, ts) rows. ingest_batches is the single
// idempotency ledger shared with write-receiver (superset columns).
// price_ticks grows by up to 157 rows/minute = 6,782,400 rows/month;
// retention/downsampling (src/retention) is the required companion.
export const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS ingest_batches (
  idempotency_key text PRIMARY KEY,
  source          text,
  batch_id        text,
  fingerprint     text,
  window_start    timestamptz,
  row_count       int,
  received_at     timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS price_ticks_symbol_ts_uidx
  ON price_ticks (symbol, ts);
CREATE TABLE IF NOT EXISTS latest_prices (
  symbol    text PRIMARY KEY,
  price     double precision NOT NULL CHECK (price > 0),
  ts        timestamptz NOT NULL,
  src       text NOT NULL,
  batch_key text NOT NULL
);
CREATE TABLE IF NOT EXISTS price_ohlc_5m (
  symbol text NOT NULL, src text NOT NULL, bucket_start timestamptz NOT NULL,
  open double precision NOT NULL, high double precision NOT NULL,
  low double precision NOT NULL, close double precision NOT NULL,
  tick_count int NOT NULL, PRIMARY KEY (symbol, src, bucket_start)
);
CREATE TABLE IF NOT EXISTS price_ohlc_1h (
  symbol text NOT NULL, src text NOT NULL, bucket_start timestamptz NOT NULL,
  open double precision NOT NULL, high double precision NOT NULL,
  low double precision NOT NULL, close double precision NOT NULL,
  tick_count int NOT NULL, PRIMARY KEY (symbol, src, bucket_start)
);
`.trim();
