// admin-video-fetch-cap.test.mjs — the admin telegram-video URL fetch must
// bound both its wait and the bytes it loads. Before: fetch(u.href) with no
// signal, a Content-Length check (absent on chunked responses), then
// arrayBuffer() of the ENTIRE body before the 50 MB comparison — measured
// locally: an 80 MiB chunked video/mp4 was fully loaded before the 413,
// and a hung upstream waited past 3 s with nothing to stop it.
// Run: node --test tests/admin-video-fetch-cap.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { readResponseBodyCapped, discardResponseBody } from "../api-limits.js";

const MiB = 1024 * 1024;

test("body under and exactly at the cap passes byte-identical", async () => {
  const data = Buffer.alloc(3 * MiB, 7);
  const under = await readResponseBodyCapped(new Response(data), 50 * MiB);
  assert.deepEqual(under, data);
  const exact = await readResponseBodyCapped(new Response(data), data.length);
  assert.deepEqual(exact, data);
  assert.deepEqual(await readResponseBodyCapped(new Response(null), 10), Buffer.alloc(0));
  assert.deepEqual(await readResponseBodyCapped({ body: null }, 10), Buffer.alloc(0));
});

test("chunked oversize body (no Content-Length) is cut at the cap, not loaded whole", async () => {
  // Endless-ish producer: 200 MiB available, cap 50 MiB. The reader must
  // stop pulling shortly after the cap and cancel the stream.
  let produced = 0, cancelled = false;
  const chunk = new Uint8Array(MiB).fill(7);
  const stream = new ReadableStream({
    pull(controller) {
      produced += chunk.length;
      if (produced > 200 * MiB) controller.close();
      else controller.enqueue(chunk);
    },
    cancel() { cancelled = true; },
  });
  await assert.rejects(
    readResponseBodyCapped(new Response(stream), 50 * MiB),
    (e) => e.status === 413 && e.message === "file too large",
  );
  assert.equal(cancelled, true, "upstream body must be cancelled on cap breach");
  // At most cap + a couple of in-flight chunks were ever produced/pulled,
  // never the 200 MiB the old arrayBuffer() path would have loaded.
  assert.ok(produced <= 54 * MiB, `produced ${produced / MiB} MiB, expected <= 54 MiB`);
});

test("one byte over the cap rejects 413; node-stream bodies are destroyed on breach", async () => {
  await assert.rejects(
    readResponseBodyCapped(new Response(Buffer.alloc(11, 1)), 10),
    (e) => e.status === 413,
  );
  // node-fetch shape: async-iterable body. Throwing out of for-await must
  // run the iterator's return() (which destroys the underlying stream).
  let returned = false, yielded = 0;
  const body = {
    [Symbol.asyncIterator]() {
      return {
        async next() { yielded += 1; return { done: false, value: Buffer.alloc(MiB, 3) }; },
        async return() { returned = true; return { done: true }; },
      };
    },
  };
  await assert.rejects(readResponseBodyCapped({ body }, 2 * MiB), (e) => e.status === 413);
  assert.equal(returned, true);
  assert.equal(yielded, 3, "stops on the chunk that crosses the cap");
  const okBody = { async *[Symbol.asyncIterator]() { yield Buffer.from("ab"); yield Buffer.from("cd"); } };
  assert.deepEqual(await readResponseBodyCapped({ body: okBody }, 4), Buffer.from("abcd"));
});

test("discardResponseBody cancels web streams and destroys node streams, never throws", async () => {
  let cancelled = false;
  const web = new Response(new ReadableStream({ cancel() { cancelled = true; } }));
  discardResponseBody(web);
  await new Promise((r) => setImmediate(r));
  assert.equal(cancelled, true);
  let destroyed = false;
  discardResponseBody({ body: { destroy() { destroyed = true; } } });
  assert.equal(destroyed, true);
  discardResponseBody(null);
  discardResponseBody({ body: null });
  discardResponseBody({ body: { cancel() { throw new Error("boom"); } } });
});

test("server.js wires the timeout, capped reader and discards into the video URL fetch", () => {
  const src = fs.readFileSync(new URL("../server.js", import.meta.url), "utf8");
  const start = src.indexOf('app.post("/api/admin/telegram-video"');
  const end = src.indexOf("// Latest-video pointer", start);
  assert.ok(start >= 0 && end > start, "route segment found");
  const seg = src.slice(start, end);
  assert.match(seg, /fetch\(u\.href, \{ signal: AbortSignal\.timeout\(120000\) \}\)/);
  assert.match(seg, /buf = await readResponseBodyCapped\(r, MAX_VIDEO\);/);
  assert.ok(!seg.includes("r.arrayBuffer()"), "whole-body arrayBuffer() must be gone from this route");
  assert.equal((seg.match(/discardResponseBody\(r\)/g) || []).length, 3,
    "all three early exits (!ok, wrong type, declared oversize) discard the body");
});

test("real chunked HTTP body: capped reader cuts the transfer, under-cap passes intact", async () => {
  const { createServer } = await import("node:http");
  let sent = 0;
  const chunk = Buffer.alloc(MiB, 9);
  const srv = createServer((req, res) => {
    res.writeHead(200, { "content-type": "video/mp4" }); // chunked: no Content-Length
    if (req.url === "/small") { res.end(Buffer.alloc(2 * MiB, 5)); return; }
    const iv = setInterval(() => {
      sent += MiB;
      if (sent > 20 * MiB) { clearInterval(iv); res.end(); }
      else res.write(chunk);
    }, 25);
    req.on("close", () => clearInterval(iv));
    res.on("error", () => clearInterval(iv));
  });
  await new Promise((r) => srv.listen(0, "127.0.0.1", r));
  try {
    const base = `http://127.0.0.1:${srv.address().port}`;
    const small = await fetch(`${base}/small`);
    assert.equal(small.headers.get("content-length"), null);
    assert.deepEqual(await readResponseBodyCapped(small, 5 * MiB), Buffer.alloc(2 * MiB, 5));
    const big = await fetch(`${base}/big`, { signal: AbortSignal.timeout(10000) });
    assert.equal(big.headers.get("content-length"), null, "declared-length check cannot see this body");
    await assert.rejects(readResponseBodyCapped(big, 5 * MiB), (e) => e.status === 413);
    await new Promise((r) => setTimeout(r, 60));
    assert.ok(sent <= 10 * MiB, `upstream sent ${sent / MiB} MiB of 20 MiB offered; transfer must be cut near the cap`);
  } finally {
    srv.closeAllConnections?.();
    await new Promise((r) => srv.close(r));
  }
});
