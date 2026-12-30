// db-migrate.js — TEMPORARY, protected one-shot copy of every public table
// from the current DATABASE_URL (Neon) to PRISMA_DIRECT_URL (Prisma Postgres).
//
// Why this exists: the connection strings are secrets and must never travel
// through chat. Both already live (or will live) in the server environment,
// so the copy runs server-side and only table names + row counts come back.
//
// Safety contract:
// - Invoked only from POST /api/admin/db-migrate-prisma behind the existing
//   admin token/session gate, with an explicit confirm string.
// - Refuses pooled Prisma URLs (direct required), refuses source == target.
// - Default mode refuses a non-empty target. "replace" mode truncates the
//   target tables first (for re-running after a partial failure) and needs
//   its own confirm string. The SOURCE is never written to.
// - Legacy video BYTEA (video_posts.mp4/poster) is copied as NULL: the video
//   lives on Cloudflare KV / Telegram, and those bytes burned the Neon quota.
// - Delete this file + the endpoint after the switch is verified and Neon
//   has been kept for the rollback window.
import pg from "pg";
import { dbSslOptions } from "./pool-config.js";

export const MIGRATE_CONFIRM = "MIGRATE_TO_PRISMA";
export const REPLACE_CONFIRM = "REPLACE_PRISMA_TARGET";
// 0161: Map, not a plain object — table names come from the source DB, and
// a table literally named "constructor"/"toString" resolved through
// Object.prototype, so excluded.has crashed the whole copy mid-migration.
const EXCLUDED_DATA = new Map([["video_posts", new Set(["mp4", "poster"])]]);
const BATCH = 500;

export function quoteIdent(name) {
  return `"${String(name).replaceAll('"', '""')}"`;
}

export function checkUrls(sourceUrl, targetUrl) {
  if (!sourceUrl) return "DATABASE_URL is not set";
  if (!targetUrl) return "PRISMA_DIRECT_URL is not set";
  let s, t;
  try { s = new URL(sourceUrl); } catch { return "DATABASE_URL is not a valid URL"; }
  try { t = new URL(targetUrl); } catch { return "PRISMA_DIRECT_URL is not a valid URL"; }
  if (!/^postgres(ql)?:$/.test(s.protocol) || !/^postgres(ql)?:$/.test(t.protocol))
    return "both URLs must be postgres://";
  if (s.hostname === t.hostname) return "source and target host are the same — refusing";
  if (t.hostname.includes("pooled.")) return "PRISMA_DIRECT_URL is the pooled URL — use the direct one (db.prisma.io, without 'pooled')";
  return null;
}

// Keep date/timestamp values as the exact text Postgres sent, so a DATE
// never shifts a day through JS timezone conversion during the copy.
const rawTypes = {
  getTypeParser(oid, format) {
    if (oid === 1082 || oid === 1114 || oid === 1184) return (v) => v;
    return pg.types.getTypeParser(oid, format);
  },
};
function q(client, text, params) {
  return client.query({ text, values: params, types: rawTypes });
}

async function listTables(client) {
  const r = await q(client,
    `SELECT table_name FROM information_schema.tables
     WHERE table_schema = 'public' AND table_type = 'BASE TABLE' ORDER BY table_name`);
  return r.rows.map((x) => x.table_name);
}

async function tableColumns(client, table) {
  const r = await q(client,
    `SELECT a.attname AS name, format_type(a.atttypid, a.atttypmod) AS type,
            a.attnotnull AS not_null,
            pg_get_expr(d.adbin, d.adrelid) AS def,
            a.attidentity AS identity, a.attgenerated AS generated
     FROM pg_attribute a
     JOIN pg_class c ON c.oid = a.attrelid
     JOIN pg_namespace n ON n.oid = c.relnamespace
     LEFT JOIN pg_attrdef d ON d.adrelid = a.attrelid AND d.adnum = a.attnum
     WHERE n.nspname = 'public' AND c.relname = $1 AND a.attnum > 0 AND NOT a.attisdropped
     ORDER BY a.attnum`, [table]);
  return r.rows;
}

async function tableConstraints(client, table) {
  const r = await q(client,
    `SELECT conname AS name, contype AS type, pg_get_constraintdef(oid) AS def
     FROM pg_constraint
     WHERE conrelid = ('public.' || quote_ident($1))::regclass ORDER BY contype`, [table]);
  return r.rows;
}

async function listSequences(client) {
  const r = await q(client,
    `SELECT c.relname AS name FROM pg_class c
     JOIN pg_namespace n ON n.oid = c.relnamespace
     WHERE n.nspname = 'public' AND c.relkind = 'S' ORDER BY c.relname`);
  return r.rows.map((x) => x.name);
}

async function listIndexes(client) {
  // Non-constraint indexes only; PK/unique backing indexes come with the table.
  const r = await q(client,
    `SELECT i.indexname AS name, i.indexdef AS def FROM pg_indexes i
     WHERE i.schemaname = 'public'
       AND NOT EXISTS (SELECT 1 FROM pg_constraint c
                       JOIN pg_class ic ON ic.oid = c.conindid
                       WHERE ic.relname = i.indexname)
     ORDER BY i.indexname`);
  return r.rows;
}

async function countRows(client, table) {
  const r = await q(client, `SELECT count(*)::bigint AS n FROM public.${quoteIdent(table)}`);
  return Number(r.rows[0].n);
}

function createTableSql(table, columns, constraints) {
  const parts = columns.map((c) => {
    let s = `${quoteIdent(c.name)} ${c.type}`;
    if (c.identity === "a") s += " GENERATED ALWAYS AS IDENTITY";
    else if (c.identity === "d") s += " GENERATED BY DEFAULT AS IDENTITY";
    // 0161: a stored generated column's pg_get_expr is its generation
    // expression, not a default — emitting DEFAULT (a * 2) silently
    // downgraded it to a plain column with a bogus default on the target.
    else if (c.generated === "s" && c.def) s += ` GENERATED ALWAYS AS ${c.def} STORED`;
    else if (c.def) s += ` DEFAULT ${c.def}`;
    if (c.not_null) s += " NOT NULL";
    return s;
  });
  for (const con of constraints) {
    if (con.type === "f") continue; // foreign keys after data
    // PostgreSQL 17 records NOT NULL as pg_constraint rows (contype 'n',
    // def "NOT NULL"). Column NOT NULL is already emitted above; emitting
    // it again as a table constraint is a syntax error at NOT.
    if (con.type === "n") continue;
    parts.push(`CONSTRAINT ${quoteIdent(con.name)} ${con.def}`);
  }
  return `CREATE TABLE IF NOT EXISTS public.${quoteIdent(table)} (${parts.join(", ")})`;
}

async function copyTable(source, target, table, columns) {
  const names = columns.map((c) => c.name);
  const excluded = EXCLUDED_DATA.get(table) || new Set();
  const selectList = names.map((n) => excluded.has(n) ? `NULL AS ${quoteIdent(n)}` : quoteIdent(n)).join(", ");
  const colList = names.map(quoteIdent).join(", ");
  let copied = 0;
  await q(source, "BEGIN");
  try {
    await q(source, `DECLARE rp_migrate_cur CURSOR FOR SELECT ${selectList} FROM public.${quoteIdent(table)}`);
    for (;;) {
      const r = await q(source, `FETCH ${BATCH} FROM rp_migrate_cur`);
      if (!r.rows.length) break;
      const values = [];
      const tuples = r.rows.map((row) => {
        const ph = names.map((n) => { values.push(row[n] === undefined ? null : row[n]); return `$${values.length}`; });
        return `(${ph.join(", ")})`;
      });
      await q(target, `INSERT INTO public.${quoteIdent(table)} (${colList}) VALUES ${tuples.join(", ")}`, values);
      copied += r.rows.length;
      if (r.rows.length < BATCH) break;
    }
    await q(source, "COMMIT");
  } catch (e) {
    await q(source, "ROLLBACK").catch(() => {});
    throw e;
  }
  return copied;
}

let running = false;

// source/target: pg Client-like objects with .query(). Exported for tests.
export async function migrateDatabases({ source, target, replace = false }) {
  if (running) throw new Error("migration already running");
  running = true;
  const started = Date.now();
  try {
    const tables = await listTables(source);
    if (!tables.length) throw new Error("source has no public tables — refusing");
    const schema = new Map();
    for (const t of tables) {
      schema.set(t, { columns: await tableColumns(source, t), constraints: await tableConstraints(source, t) });
    }
    const sequences = await listSequences(source);
    const indexes = await listIndexes(source);

    // Target guard: never silently merge into a populated database.
    const existing = new Set(await listTables(target));
    const nonEmpty = [];
    for (const t of tables) if (existing.has(t) && (await countRows(target, t)) > 0) nonEmpty.push(t);
    if (nonEmpty.length && !replace)
      throw new Error(`target already has rows in: ${nonEmpty.join(", ")} — re-run with replace confirm to truncate the target first`);

    for (const seq of sequences)
      await q(target, `CREATE SEQUENCE IF NOT EXISTS public.${quoteIdent(seq)}`);
    for (const t of tables) {
      const { columns, constraints } = schema.get(t);
      await q(target, createTableSql(t, columns, constraints));
    }
    if (replace && nonEmpty.length) {
      const list = nonEmpty.map((t) => `public.${quoteIdent(t)}`).join(", ");
      await q(target, `TRUNCATE ${list} CASCADE`);
    }

    const report = [];
    for (const t of tables) {
      const before = await countRows(source, t);
      const copied = await copyTable(source, target, t, schema.get(t).columns);
      const after = await countRows(target, t);
      report.push({ table: t, source: before, copied, target: after, ok: after === before });
    }

    // Foreign keys + indexes after data, idempotently.
    for (const t of tables) {
      for (const con of schema.get(t).constraints) {
        if (con.type !== "f") continue;
        await q(target, `DO $$ BEGIN
          ALTER TABLE public.${quoteIdent(t)} ADD CONSTRAINT ${quoteIdent(con.name)} ${con.def};
        EXCEPTION WHEN duplicate_object THEN NULL; END $$`);
      }
    }
    for (const idx of indexes) {
      const def = idx.def.replace(/^CREATE (UNIQUE )?INDEX /i, "CREATE $1INDEX IF NOT EXISTS ");
      await q(target, def);
    }
    // Sequence positions, so SERIAL ids continue where Neon left off.
    for (const seq of sequences) {
      const r = await q(source, `SELECT last_value, is_called FROM public.${quoteIdent(seq)}`);
      if (r.rows.length)
        await q(target, `SELECT setval('public.${quoteIdent(seq)}'::regclass, $1, $2)`,
          [r.rows[0].last_value, r.rows[0].is_called]);
    }

    const ok = report.every((r) => r.ok);
    return {
      ok, tables: report,
      totalSource: report.reduce((a, r) => a + r.source, 0),
      totalTarget: report.reduce((a, r) => a + r.target, 0),
      excludedData: Object.fromEntries([...EXCLUDED_DATA].map(([t, s]) => [t, [...s]])),
      durationMs: Date.now() - started,
    };
  } finally {
    running = false;
  }
}

export async function runPrismaMigration({ replace = false } = {}) {
  const sourceUrl = process.env.DATABASE_URL || "";
  const targetUrl = process.env.PRISMA_DIRECT_URL || "";
  const problem = checkUrls(sourceUrl, targetUrl);
  if (problem) throw new Error(problem);
  const mk = (connectionString) => new pg.Client({
    connectionString, ssl: dbSslOptions(connectionString),
    connectionTimeoutMillis: 15000, query_timeout: 600000, statement_timeout: 600000,
  });
  const source = mk(sourceUrl), target = mk(targetUrl);
  await source.connect();
  try {
    await target.connect();
    try { return await migrateDatabases({ source, target, replace }); }
    finally { await target.end().catch(() => {}); }
  } finally {
    await source.end().catch(() => {});
  }
}
