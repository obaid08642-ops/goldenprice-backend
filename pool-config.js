// Bounded database-pool settings (scale hardening, 2026-12-21).
// Pure + dependency-free so tests/scale-backend.test.mjs can pin the
// invariants without a live database or the driver installed.
//
// Why: the pool previously had no query timeout and no 'error' listener.
// A single stuck query could pin one of the few pooled connections
// forever while every later query queued behind it, and an error on an
// idle pooled client is emitted as an unhandled 'error' event, which
// terminates the whole process — one dropped idle connection would take
// the entire backend down instead of just recycling that connection.
//
// query_timeout is enforced client-side by the driver, so it bounds how
// long a caller waits without sending any server startup parameter
// (a pooled endpoint may reject or ignore those). It does not prove the
// server stopped executing the statement; a server-side statement
// timeout still needs pooler-compatibility verification before enabling.

export const POOL_MAX = 5; // unchanged: small pool protects the op budget
export const POOL_QUERY_TIMEOUT_MS = 60_000;
export const POOL_CONNECTION_TIMEOUT_MS = 10_000;
export const POOL_IDLE_TIMEOUT_MS = 30_000;
export const POOL_MAX_USES = 10_000; // recycle long-lived connections

// TLS certificate verification is ON by default (Phase 1 H3): the
// Render->Postgres hop crosses the public internet, and
// rejectUnauthorized:false let any routing/DNS redirect MITM the full
// DB protocol. Managed endpoints (Neon/Prisma) present publicly
// trusted certs, so verification needs no extra config. Overrides:
// - DATABASE_CA_CERT: PEM of a private CA (literal \n escapes are
//   unescaped), for providers with a non-public chain.
// - DATABASE_SSL_REJECT_UNAUTHORIZED=false: explicit escape hatch if
//   a provider change breaks verification in production — restores
//   the old unverified behaviour, loudly, by owner decision only.
// - sslmode=disable in the connection string (local dev) turns TLS
//   off entirely, as pg itself would.
export function dbSslOptions(connectionString, env = process.env) {
  let mode = "";
  try { mode = new URL(connectionString).searchParams.get("sslmode") || ""; } catch {}
  if (mode === "disable") return false;
  const ca = env.DATABASE_CA_CERT ? String(env.DATABASE_CA_CERT).replace(/\\n/g, "\n") : undefined;
  const rejectUnauthorized = env.DATABASE_SSL_REJECT_UNAUTHORIZED !== "false";
  return ca ? { rejectUnauthorized, ca } : { rejectUnauthorized };
}

export function poolOptions(connectionString, env = process.env) {
  return {
    connectionString,
    ssl: dbSslOptions(connectionString, env),
    max: POOL_MAX,
    idleTimeoutMillis: POOL_IDLE_TIMEOUT_MS,
    connectionTimeoutMillis: POOL_CONNECTION_TIMEOUT_MS,
    query_timeout: POOL_QUERY_TIMEOUT_MS,
    maxUses: POOL_MAX_USES,
    keepAlive: true,
    keepAliveInitialDelayMillis: 10_000,
  };
}

/** An idle-client error must recycle that connection, never crash the
 *  process. Log only the error code: messages can carry host details. */
export function attachPoolErrorHandler(pool, log = console.error) {
  pool.on("error", (err) => {
    log("db pool idle client error", (err && err.code) || "");
  });
  return pool;
}
