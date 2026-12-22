// 119: snapshot TTL / ETag numeric honesty. A non-finite ttlMs used to
// pin an entry forever (Infinity) or emit max-age=NaN; If-None-Match: *
// never matched (RFC 9110: matches any current representation); a
// BoundedLruCache phantom undefined entry counted against the caps
// while get() could never return it.
import test from "node:test";
import assert from "node:assert/strict";
import { SnapshotCache, BoundedLruCache, sendSnapshot, serveSnapshot } from "../snapshot-cache.js";

const mockRes = () => {
  const r = { headers: {}, code: 200, body: null,
    set(h) { Object.assign(this.headers, h); return this; },
    status(c) { this.code = c; return this; },
    json(o) { this.body = o; return this; },
    end(b) { this.body = b ?? null; return this; } };
  return r;
};
const req = (headers = {}) => ({ headers, onApiBytes() {} });

test("Infinity/NaN ttl never pins a stale entry", async () => {
  let now = 1_000_000, builds = 0;
  const c = new SnapshotCache({ now: () => now });
  const build = async () => ({ n: ++builds });
  await c.get("k", Infinity, build);
  now += 60_000;
  const again = await c.get("k", Infinity, build);
  assert.equal(again.hit, false); assert.equal(builds, 2);
  await c.get("k2", NaN, build);
  const nanAgain = await c.get("k2", NaN, build);
  assert.equal(nanAgain.hit, false);
  // A real ttl still caches inside its window.
  await c.get("k3", 30_000, build);
  const hit = await c.get("k3", 30_000, build);
  assert.equal(hit.hit, true);
});

test("serveSnapshot max-age is a finite non-negative integer", async () => {
  const c = new SnapshotCache();
  for (const ttl of [Infinity, NaN, -5]) {
    const res = mockRes();
    await serveSnapshot(c, req(), res, `k${ttl}`, ttl, async () => ({ ok: 1 }));
    assert.match(res.headers["Cache-Control"], /^private, max-age=\d+$/);
  }
  const res = mockRes();
  const entry = { json: Buffer.from("{}"), gz: Buffer.from("{}"), etag: '"x"' };
  sendSnapshot(req(), res, { entry, hit: false }, NaN);
  assert.equal(res.headers["Cache-Control"], "private, max-age=0");
});

test("If-None-Match: * and weak validators answer 304", async () => {
  const c = new SnapshotCache();
  const got = await c.get("k", 30_000, async () => ({ ok: 1 }));
  for (const inm of ["*", `W/${got.entry.etag}`, `"other", ${got.entry.etag}`]) {
    const res = mockRes();
    sendSnapshot(req({ "if-none-match": inm }), res, got, 30);
    assert.equal(res.code, 304, inm);
  }
  const res = mockRes();
  sendSnapshot(req({ "if-none-match": '"nope"' }), res, got, 30);
  assert.equal(res.code, 200);
});

test("BoundedLruCache refuses phantom undefined entries", () => {
  const lru = new BoundedLruCache({ maxEntries: 2, maxBytes: 1024 });
  assert.equal(lru.set("a", undefined), false);
  assert.equal(lru.size, 0);
  assert.equal(lru.set("b", Buffer.from("x")), true);
  assert.equal(lru.get("b").length, 1);
});
