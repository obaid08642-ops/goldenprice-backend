// pg-sql-tag.js — drop-in replacement for the @neondatabase/serverless
// tagged-template `sql` used in db.js / clients.js, backed by node-postgres.
// Supports: sql`... ${value} ...`, nested sql fragments
// (clients.js: expires_at = ${days ? sql`now() + (${days}::int * ...)` : null}),
// JS arrays (TEXT[] columns, unnest(${days}::text[])), Date, null.
// Returns rows array, same as the Neon driver.
import pg from "pg";

const FRAGMENT = Symbol("sql-fragment");

function build(strings, values, params) {
  let text = strings[0];
  values.forEach((v, i) => {
    if (v && typeof v === "object" && v[FRAGMENT]) {
      text += build(v.strings, v.values, params);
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
        const params = [];
        const text = build(strings, values, params);
        promise = pool.query(text, params).then((r) => r.rows);
      }
      return promise;
    };
    fragment.then = (resolve, reject) => run().then(resolve, reject);
    fragment.catch = (onRejected) => run().catch(onRejected);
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
