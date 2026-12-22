// Slice 108: payment-provider replies were read with response.json() —
// timeout bounded time, nothing bounded bytes. A chunked oversize
// reply from a compromised/malfunctioning provider was buffered whole
// on checkout and PayPal-webhook paths. readPaymentJson caps at 1 MiB
// while streaming; ordinary replies parse exactly as before.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readPaymentJson, MAX_PAYMENT_RESPONSE_BYTES } from "../clients.js";

const jsonResponse = (obj) => new Response(JSON.stringify(obj), { headers: { "content-type": "application/json" } });

test("ordinary provider replies parse unchanged", async () => {
  assert.deepEqual(await readPaymentJson(jsonResponse({ access_token: "x", expires_in: 3600 })), { access_token: "x", expires_in: 3600 });
  assert.deepEqual(await readPaymentJson(jsonResponse({ verification_status: "SUCCESS" })), { verification_status: "SUCCESS" });
  assert.deepEqual(await readPaymentJson(jsonResponse({ invoice_url: "https://example.invalid/i" })), { invoice_url: "https://example.invalid/i" });
});

test("oversize chunked reply is rejected at the cap, not buffered whole", async () => {
  const chunk = new Uint8Array(256 * 1024).fill(0x61);
  let pulled = 0;
  const body = new ReadableStream({
    pull(c) { pulled++; if (pulled > 64) { c.close(); return; } c.enqueue(chunk); },
  });
  await assert.rejects(() => readPaymentJson(new Response(body)), /too large/);
  // stopped shortly past the cap, nowhere near the full 16 MiB offered
  assert.ok(pulled * chunk.length <= MAX_PAYMENT_RESPONSE_BYTES + 2 * chunk.length, `pulled ${pulled} chunks`);
});

test("exactly-at-cap and malformed bodies keep json() semantics", async () => {
  const atCap = '"' + "a".repeat(MAX_PAYMENT_RESPONSE_BYTES - 2) + '"';
  assert.equal((await readPaymentJson(new Response(atCap))).length, MAX_PAYMENT_RESPONSE_BYTES - 2);
  await assert.rejects(() => readPaymentJson(new Response("not json")));
  await assert.rejects(() => readPaymentJson(new Response("")));
});
