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
// write endpoint's job (transport contract in WRITE-CONTRACT-AR.md); the
// endpoint itself is NOT built in this slice and nothing here connects
// anywhere. Table names are the proposed schema, to be reconciled with
// the real schema before any cutover — see README-AR.md §8.

export const STATEMENTS_PER_BATCH = 1;

export const BATCH_SQL = `
WITH ledger AS (
  INSERT INTO write_batches (batch_key, window_start, row_count)
  VALUES ($1, $6, $7)
  ON CONFLICT (batch_key) DO NOTHING
  RETURNING batch_key
),
input AS (
  SELECT * FROM unnest($2::text[], $3::numeric[], $4::timestamptz[], $5::text[])
    AS t(symbol, price, ts, source_slot)
),
ticks AS (
  INSERT INTO price_ticks (symbol, price, ts, source_slot, batch_key)
  SELECT i.symbol, i.price, i.ts, i.source_slot, $1
  FROM input i JOIN ledger ON true
  ON CONFLICT (symbol, ts) DO NOTHING
  RETURNING symbol
),
latest AS (
  INSERT INTO latest_prices (symbol, price, ts, source_slot, batch_key)
  SELECT i.symbol, i.price, i.ts, i.source_slot, $1
  FROM input i JOIN ledger ON true
  ON CONFLICT (symbol) DO UPDATE
    SET price = EXCLUDED.price, ts = EXCLUDED.ts,
        source_slot = EXCLUDED.source_slot, batch_key = EXCLUDED.batch_key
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

// Proposed schema for the endpoint side (reference DDL, not executed).
// price_ticks grows by up to 157 rows/minute = 6,782,400 rows/month, so a
// retention/downsampling policy is a required companion slice before this
// writes to a 2GB database — the arithmetic is in the ops model.
export const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS write_batches (
  batch_key    text PRIMARY KEY,
  window_start timestamptz NOT NULL,
  row_count    int NOT NULL,
  applied_at   timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS price_ticks (
  symbol      text NOT NULL,
  price       numeric NOT NULL CHECK (price > 0),
  ts          timestamptz NOT NULL,
  source_slot text NOT NULL,
  batch_key   text NOT NULL,
  PRIMARY KEY (symbol, ts)
);
CREATE TABLE IF NOT EXISTS latest_prices (
  symbol      text PRIMARY KEY,
  price       numeric NOT NULL CHECK (price > 0),
  ts          timestamptz NOT NULL,
  source_slot text NOT NULL,
  batch_key   text NOT NULL
);
`.trim();
