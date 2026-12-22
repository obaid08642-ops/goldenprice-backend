// Mock-client tests for db-migrate.js — no real database, no secrets.
// Run: node tests/db-migrate.test.mjs
import assert from "node:assert";
import { migrateDatabases, checkUrls, quoteIdent } from "../db-migrate.js";

assert.equal(quoteIdent('a"b'), '"a""b"');
assert.match(checkUrls("", "postgres://u:p@db.prisma.io/db"), /DATABASE_URL/);
assert.match(checkUrls("postgres://u:p@ep-x.neon.tech/db", ""), /PRISMA_DIRECT_URL/);
assert.match(checkUrls("postgres://u:p@ep-x.neon.tech/db", "postgres://u:p@pooled.db.prisma.io/db"), /pooled/);
assert.match(checkUrls("postgres://u:p@same.host/db", "postgres://u:p@same.host/db"), /same/);
assert.equal(checkUrls("postgres://u:p@ep-x.neon.tech/db", "postgres://u:p@db.prisma.io/db"), null);

function mockDb({ tables, columns, constraints = {}, sequences = [], indexes = [], data }) {
  const state = { data: structuredClone(data), log: [] };
  return {
    state,
    async query(arg) {
      const text = typeof arg === "string" ? arg : arg.text;
      const params = (typeof arg === "string" ? [] : arg.values) || [];
      state.log.push(text);
      if (text.includes("information_schema.tables"))
        return { rows: Object.keys(state.data).map((t) => ({ table_name: t })) };
      if (text.includes("pg_attribute")) return { rows: columns[params[0]] || [] };
      if (text.includes("pg_constraint") && text.includes("pg_get_constraintdef"))
        return { rows: constraints[params[0]] || [] };
      if (text.includes("relkind = 'S'")) return { rows: sequences.map((name) => ({ name })) };
      if (text.includes("pg_indexes")) return { rows: indexes };
      if (text.startsWith("SELECT count(*)")) {
        const t = text.match(/public\."([^"]+)"/)[1];
        return { rows: [{ n: String((state.data[t] || []).length) }] };
      }
      if (text === "BEGIN" || text === "COMMIT" || text === "ROLLBACK") return { rows: [] };
      if (text.startsWith("DECLARE")) { state.cursor = text; state.offset = 0; return { rows: [] }; }
      if (text.startsWith("FETCH")) {
        const t = state.cursor.match(/FROM public\."([^"]+)"/)[1];
        const rows = (state.data[t] || []).slice(state.offset, state.offset + 500);
        state.offset += rows.length;
        // honour the NULL AS exclusion for video BYTEA columns
        return { rows: rows.map((r) => ({ ...r, ...(t === "video_posts" ? { mp4: null, poster: null } : {}) })) };
      }
      if (text.startsWith("CREATE SEQUENCE") || text.startsWith("CREATE TABLE") ||
          text.startsWith("CREATE INDEX") || text.startsWith("DO $$")) return { rows: [] };
      if (text.startsWith("TRUNCATE")) {
        for (const m of text.matchAll(/public\."([^"]+)"/g)) state.data[m[1]] = [];
        return { rows: [] };
      }
      if (text.startsWith("INSERT INTO")) {
        const t = text.match(/public\."([^"]+)"/)[1];
        const cols = text.match(/\(([^)]+)\) VALUES/)[1].split(", ").map((c) => c.replaceAll('"', ""));
        if (!Object.hasOwn(state.data, t)) state.data[t] = [];
        for (let i = 0; i < params.length; i += cols.length) {
          const row = {};
          cols.forEach((c, j) => { row[c] = params[i + j]; });
          state.data[t].push(row);
        }
        return { rows: [] };
      }
      if (text.includes("last_value")) return { rows: [{ last_value: "42", is_called: true }] };
      if (text.includes("setval")) { state.setval = params; return { rows: [] }; }
      throw new Error("unmocked query: " + text.slice(0, 120));
    },
  };
}

const columns = {
  price_daily: [
    { name: "symbol", type: "text", not_null: true, def: null, identity: "", generated: "" },
    { name: "day", type: "date", not_null: true, def: null, identity: "", generated: "" },
    { name: "close", type: "double precision", not_null: false, def: null, identity: "", generated: "" },
  ],
  video_posts: [
    { name: "channel", type: "text", not_null: false, def: null, identity: "", generated: "" },
    { name: "mp4", type: "bytea", not_null: false, def: null, identity: "", generated: "" },
    { name: "poster", type: "bytea", not_null: false, def: null, identity: "", generated: "" },
  ],
};
const data = {
  price_daily: [
    { symbol: "GOLD", day: "2026-12-14", close: 3707.14 },
    { symbol: "SILVER", day: "2026-12-14", close: 52.1 },
  ],
  video_posts: [{ channel: "tg", mp4: Buffer.from("secret-bytes"), poster: Buffer.from("img") }],
};

// 1) fresh copy: counts match, video BYTEA nulled, sequence restored.
// PG17 NOT NULL constraint rows (contype 'n') must not be re-emitted as
// table constraints (live failure 2026-12-15: syntax error at or near "NOT").
{
  const constraints = { price_daily: [
    { name: "price_daily_pkey", type: "p", def: "PRIMARY KEY (symbol, day)" },
    { name: "price_daily_symbol_not_null", type: "n", def: "NOT NULL" },
  ] };
  const source = mockDb({ columns, data, constraints, sequences: ["alerts_id_seq"] });
  const target = mockDb({ columns, data: {} });
  const r = await migrateDatabases({ source, target });
  assert.equal(r.ok, true);
  assert.equal(r.totalSource, 3); assert.equal(r.totalTarget, 3);
  assert.equal(target.state.data.video_posts[0].mp4, null);
  assert.equal(target.state.data.price_daily[0].day, "2026-12-14");
  assert.deepEqual(target.state.setval, ["42", true]);
  const createSql = target.state.log.find((t) => t.includes('"price_daily"') && t.startsWith("CREATE TABLE"));
  assert.match(createSql, /"symbol" text NOT NULL/);
  assert.match(createSql, /CONSTRAINT "price_daily_pkey" PRIMARY KEY/);
  assert.doesNotMatch(createSql, /CONSTRAINT "[^"]+" NOT NULL/);
  console.log("fresh copy OK");
}
// 2) non-empty target refused without replace
{
  const source = mockDb({ columns, data });
  const target = mockDb({ columns, data: { price_daily: [{ symbol: "X", day: "2026-01-01", close: 1 }] } });
  await assert.rejects(() => migrateDatabases({ source, target }), /already has rows/);
  console.log("non-empty refusal OK");
}
// 3) replace truncates target then copies
{
  const source = mockDb({ columns, data });
  const target = mockDb({ columns, data: { price_daily: [{ symbol: "X", day: "2026-01-01", close: 1 }] } });
  const r = await migrateDatabases({ source, target, replace: true });
  assert.equal(r.ok, true);
  assert.equal(target.state.data.price_daily.length, 2);
  console.log("replace OK");
}
// 4) 0161: prototype-named tables copy; stored generated column stays generated
{
  const cols = {
    constructor: [{ name: "id", type: "integer", not_null: true, def: null, identity: "", generated: "" }],
    gen: [
      { name: "a", type: "integer", not_null: false, def: null, identity: "", generated: "" },
      { name: "b", type: "integer", not_null: false, def: "(a * 2)", identity: "", generated: "s" },
    ],
  };
  const cons = { constructor: [], gen: [] };
  const source = mockDb({ columns: cols, constraints: cons, data: { constructor: [{ id: 1 }], gen: [{ a: 2, b: 4 }] } });
  const target = mockDb({ columns: cols, constraints: cons, data: {} });
  const r = await migrateDatabases({ source, target });
  assert.equal(r.ok, true);
  assert.equal(target.state.data.constructor.length, 1);
  const genSql = target.state.log.find((t) => t.startsWith("CREATE TABLE") && t.includes('"gen"'));
  assert.match(genSql, /"b" integer GENERATED ALWAYS AS \(a \* 2\) STORED/);
  assert.doesNotMatch(genSql, /DEFAULT \(a \* 2\)/);
  assert.deepEqual(r.excludedData, { video_posts: ["mp4", "poster"] });
  console.log("prototype-table + generated-column OK");
}
console.log("ALL TESTS PASSED");
