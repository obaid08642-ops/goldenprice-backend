// The /v1 edge proxy must bound its upstream wait (15 s, like the
// embed/widget/card proxies and both API clients' default): a hung
// backend previously held the request open indefinitely.
import test from "node:test";
import assert from "node:assert/strict";
import { onRequest } from "../web/functions/v1/[[path]].js";

const req = () => ({ request: new Request("https://radarprice.org/v1/overview", { headers: { "x-api-key": "k" } }) });

test("upstream fetch carries an AbortSignal", async () => {
  let seen;
  const orig = globalThis.fetch;
  globalThis.fetch = async (url, init) => { seen = init; return new Response("{}", { status: 200, headers: { "content-type": "application/json" } }); };
  try {
    const r = await onRequest(req());
    assert.equal(r.status, 200);
    assert.ok(seen.signal instanceof AbortSignal, "init.signal must be an AbortSignal");
    assert.equal(seen.signal.aborted, false);
  } finally { globalThis.fetch = orig; }
});

test("negative: an aborted upstream answers the JSON 502, not a hang/throw", async () => {
  const orig = globalThis.fetch;
  globalThis.fetch = async () => { const e = new Error("timed out"); e.name = "TimeoutError"; throw e; };
  try {
    const r = await onRequest(req());
    assert.equal(r.status, 502);
    assert.deepEqual(await r.json(), { error: "upstream_unavailable" });
    assert.equal(r.headers.get("cache-control"), "no-store");
  } finally { globalThis.fetch = orig; }
});
