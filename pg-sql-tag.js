// pg-sql-tag.js — drop-in replacement for the @neondatabase/serverless
// tagged-template `sql` used in db.js / clients.js, backed by node-postgres.
// Supports: sql`... ${value} ...`, nested sql fragments
// (clients.js: expires_at = ${days ? sql`now() + (${days}::int * ...)` : null}),
// JS arrays (TEXT[] columns, unnest(${days}::text[])), Date, null.
// Returns rows array, same as the Neon driver.
import pg from "pg";

const FRAGMENT = Symbol("sql-fragment");

function build(strings, values, params, seen = new Set()) {
  // A plain-string call (sql("SELECT 1")) is not a tagged template: without
  // this guard strings[0] is "S" and garbled SQL reaches the database.
  if (!Array.isArray(strings) || strings.length !== values.length + 1 ||
      strings.some((s) => typeof s !== "string")) {
    throw new TypeError("sql must be used as a tagged template: sql`... ${value} ...`");
  }
  let text = strings[0];
  values.forEach((v, i) => {
    if (v && typeof v === "object" && v[FRAGMENT]) {
      if (seen.has(v)) throw new TypeError("cyclic sql fragment");
      seen.add(v);
      text += build(v.strings, v.values, params, seen);
      seen.delete(v);
    } else {
      params.push(v === undefined ? null : v);
      text += `$${params.length}`;
    }
    text += strings[i + 1];
  });
  return text;
}

export function makeSql(pool) {
  const sql = (strings, ...values) => {
    // A sql`` call used as a value inside another sql`` must stay a fragment
    // until the outer query runs. We detect that by returning a thenable
    // fragment: awaiting it executes, embedding it inlines.
    const fragment = { [FRAGMENT]: true, strings, values };
    let promise = null;
    const run = () => {
      if (!promise) {
        // Deferred so a sync throw (bad template, cyclic fragment, pool
        // throwing synchronously) rejects like a real promise instead of
        // escaping .catch()/await callers as a synchronous exception.
        promise = Promise.resolve().then(() => {
          const params = [];
          const text = build(strings, values, params);
          return pool.query(text, params);
        }).then((r) => r.rows);
        // A transient failure must not poison the fragment forever:
        // concurrent awaits share this run, a later re-await retries.
        promise.catch(() => { promise = null; });
      }
      return promise;
    };
    fragment.then = (resolve, reject) => run().then(resolve, reject);
    fragment.catch = (onRejected) => run().catch(onRejected);
    fragment.finally = (onFinally) => run().finally(onFinally);
    return fragment;
  };
  return sql;
}

export function createPool(connectionString) {
  return new pg.Pool({
    connectionString,
    // Prisma pooled endpoint (pooled.db.prisma.io) for the app.
    ssl: { rejectUnauthorized: false },
    max: 5, // app is batched every 15 min; small pool protects op budget
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
  });
}
