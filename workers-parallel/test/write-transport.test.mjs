import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  createHttpTransport, transportFromEnv, writeConfigStatus, TransportError,
} from "../src/write-transport.js";
import { buildBatch } from "../src/write-batch.js";

const NOW = 1_798_208_533_000;
const batch = () => buildBatch(
  [{ symbol: "BTC", price: 90000, ts: NOW, sourceSlot: "slot-a" }], { nowMs: NOW },
);
const jsonRes = (status, body, headers = {}) => new Response(
  body === null ? "" : JSON.stringify(body),
  { status, headers: { "content-type": "application/json", ...headers } },
);

test("http transport posts batch with idempotency key + bearer from env value", async () => {
  const seen = [];
  const fetchFn = async (url, init) => {
    seen.push({ url, init });
    return jsonRes(200, { status: "applied", applied: ["BTC"], duplicates: [] });
  };
  const t = createHttpTransport({ url: "https://write.example/batch", token: "test-token", fetchFn });
  const b = await batch();
  const res = await t.send(b);
  assert.equal(res.status, "applied");
  assert.equal(seen[0].init.method, "POST");
  assert.equal(seen[0].init.headers["idempotency-key"], b.batchKey);
  assert.equal(seen[0].init.headers.authorization, "Bearer test-token");
  assert.deepEqual(JSON.parse(seen[0].init.body), b);
});

test("response classification: 409 duplicate, 207 partial, 429/5xx retryable, 4xx fatal", async () => {
  const mk = (res) => createHttpTransport({ url: "https://w.example/b", fetchFn: async () => res });
  const b = await batch();
  assert.equal((await mk(jsonRes(409, null)).send(b)).status, "duplicate");
  const partial = await mk(jsonRes(207, {
    status: "partial", applied: [], failed: [{ symbol: "BTC", reason: "x" }],
  })).send(b);
  assert.equal(partial.status, "partial");
  await assert.rejects(
    mk(jsonRes(429, null, { "retry-after": "30" })).send(b),
    (e) => e instanceof TransportError && e.retryable && e.retryAfterMs === 30_000,
  );
  await assert.rejects(
    mk(jsonRes(503, null)).send(b),
    (e) => e.retryable === true && e.status === 503,
  );
  await assert.rejects(
    mk(jsonRes(401, null)).send(b),
    (e) => e.retryable === false && e.status === 401,
  );
  // 2xx without contract body must not be guessed as applied
  await assert.rejects(mk(jsonRes(200, { ok: true })).send(b), (e) => e.retryable === true);
  // network failure is retryable
  const down = createHttpTransport({
    url: "https://w.example/b", fetchFn: async () => { throw new Error("ECONNRESET"); },
  });
  await assert.rejects(down.send(b), (e) => e.retryable === true);
});

test("transportFromEnv: off by default, fail-closed misconfiguration", async () => {
  assert.equal(transportFromEnv({}), null);
  assert.equal(transportFromEnv({ WRITE_TRANSPORT: "off" }), null);
  assert.throws(() => transportFromEnv({ WRITE_TRANSPORT: "http" }), /WRITE_URL/);
  assert.throws(
    () => transportFromEnv({ WRITE_TRANSPORT: "http", WRITE_URL: "http://write.example/b", WRITE_TOKEN: "t" }),
    /https/,
  );
  assert.throws(
    () => transportFromEnv({ WRITE_TRANSPORT: "http", WRITE_URL: "https://write.example/b" }),
    /WRITE_TOKEN/,
  );
  assert.throws(() => transportFromEnv({ WRITE_TRANSPORT: "service-binding" }), /WRITE_SERVICE/);
  assert.throws(() => transportFromEnv({ WRITE_TRANSPORT: "carrier-pigeon" }), /unknown/);
  // localhost http without token is the dev-only exception
  const local = transportFromEnv(
    { WRITE_TRANSPORT: "http", WRITE_URL: "http://127.0.0.1:8788/batch" },
    { fetch: async () => jsonRes(200, { status: "applied", applied: ["BTC"] }) },
  );
  assert.equal((await local.send(await batch())).status, "applied");
});

test("service-binding transport posts through the binding, no public URL", async () => {
  const seen = [];
  const binding = {
    fetch: async (url, init) => {
      seen.push(url);
      return jsonRes(200, { status: "applied", applied: ["BTC"] });
    },
  };
  const t = transportFromEnv({ WRITE_TRANSPORT: "service-binding", WRITE_SERVICE: binding });
  assert.equal(t.kind, "service-binding");
  assert.equal((await t.send(await batch())).status, "applied");
  assert.equal(seen[0], "https://write.invalid/batch");
});

test("dry-run acknowledges without network and says so", async () => {
  const t = transportFromEnv({ WRITE_TRANSPORT: "dry-run" });
  const res = await t.send(await batch());
  assert.equal(res.status, "applied");
  assert.equal(res.dryRun, true);
  assert.deepEqual(res.applied, ["BTC"]);
});

test("writeConfigStatus never leaks the token; no secret in source or wrangler", () => {
  const status = writeConfigStatus({
    WRITE_TRANSPORT: "http", WRITE_URL: "https://write.example/batch", WRITE_TOKEN: "super-secret-value",
  });
  assert.equal(status.host, "write.example");
  assert.equal(status.tokenPresent, true);
  assert.ok(!JSON.stringify(status).includes("super-secret-value"));
  for (const f of ["../src/write-transport.js", "../src/write-batch.js", "../wrangler.toml"]) {
    const text = readFileSync(new URL(f, import.meta.url), "utf8");
    assert.ok(!/WRITE_TOKEN\s*=\s*"[^"]+"/.test(text), `${f} contains a token value`);
    assert.ok(!/["'`]Bearer [A-Za-z0-9._~+/=-]{12,}["'`]/.test(text), `${f} contains a bearer secret`);
  }
  const toml = readFileSync(new URL("../wrangler.toml", import.meta.url), "utf8");
  assert.ok(!/^\s*routes\s*=/m.test(toml), "production route present");
  assert.ok(toml.includes('WRITE_TRANSPORT = "off"'), "write layer must default off");
});
