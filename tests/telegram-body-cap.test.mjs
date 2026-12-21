// telegram-body-cap.test.mjs — response bodies telegram.js reads must be
// capped. Regression test for the defect where the daily-brief card was
// read with an unbounded r.arrayBuffer() (and Telegram API replies with an
// unbounded r.json()): a misrouted/redirected/huge body was buffered whole
// in memory — then copied again by Buffer.from and Blob — and an oversized
// "card" was even uploaded to sendPhoto, whose hard limit is 10 MB, before
// failing and falling back to the text brief. Bodies over the cap must be
// abandoned early (streaming, not after a full download) and the brief
// must fall back to its ONE combined text post, exactly as on a card 404.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { register } from "node:module";

// Stub node-fetch (telegram.js's only external import) before importing it,
// the same pattern test-telegram.mjs uses: zero network, recorded calls,
// and a card body served as counted 1 MiB chunks so the test can prove the
// reader stops early instead of draining an oversized body.
const stubSrc = [
  "export const calls = [];",
  "export const state = { cardChunks: 0, cardChunkBytes: 1024 * 1024, chunksYielded: 0, arrayBufferUsed: false };",
  "const jsonBody = (obj) => {",
  "  const bytes = Buffer.from(JSON.stringify(obj));",
  "  return { ok: true, status: 200, headers: { get: () => null },",
  "    body: (async function* () { yield bytes; })(),",
  "    json: async () => obj, arrayBuffer: async () => bytes.buffer };",
  "};",
  "export default async function fetch(url, opts = {}) {",
  "  const u = String(url);",
  "  if (u.includes('/api/card/brief/today.png')) {",
  "    const total = state.cardChunks * state.cardChunkBytes;",
  "    return { ok: true, status: 200, headers: { get: () => null },",
  "      body: (async function* () {",
  "        for (let i = 0; i < state.cardChunks; i++) { state.chunksYielded++; yield Buffer.alloc(state.cardChunkBytes, 0x89); }",
  "      })(),",
  "      json: async () => ({}),",
  "      arrayBuffer: async () => { state.arrayBufferUsed = true; return new ArrayBuffer(total); } };",
  "  }",
  "  calls.push({ url: u, payload: JSON.parse(opts.body || '{}') });",
  "  return jsonBody({ ok: true, result: { message_id: 1 } });",
  "}",
].join("\n");
const stubUrl = "data:text/javascript," + encodeURIComponent(stubSrc);
const stub = await import(stubUrl);
const hookSrc = "export async function resolve(specifier, context, next) {\n" +
  "  if (specifier === \"node-fetch\") return { url: " + JSON.stringify(stubUrl) + ", shortCircuit: true };\n" +
  "  return next(specifier, context);\n}\n";
register("data:text/javascript," + encodeURIComponent(hookSrc));

process.env.TELEGRAM_BOT_TOKEN = "123456:test-token";
process.env.TELEGRAM_CHANNEL_ID = "@testchan";
const tg = await import("../telegram.js?body-cap");

// tgSendPhoto uploads through the GLOBAL fetch; record it instead.
const photoCalls = [];
globalThis.fetch = async (url, opts = {}) => {
  photoCalls.push({ url: String(url), photoBytes: opts.body?.get?.("photo")?.size ?? null });
  const bytes = Buffer.from(JSON.stringify({ ok: true, result: { message_id: 2 } }));
  return { ok: true, status: 200, headers: { get: () => null },
    body: (async function* () { yield bytes; })(),
    json: async () => ({ ok: true, result: { message_id: 2 } }) };
};

const stateFile = new URL("../telegram-state.json", import.meta.url);
fs.rmSync(stateFile, { force: true });
const bot = tg.mountTelegram({
  app: { post: () => {} }, limited: () => false, clientIp: () => "127.0.0.1",
  getOverview: async () => ({ items: { GOLD: { price: 2654.3, changePct: 0.84 }, SILVER: { price: 31.25, changePct: -0.4 } } }),
  getRates: () => ({ rates: { EGP: 48, SAR: 3.75, AED: 3.67 } }), CATALOG: [],
});
const textPosts = () => stub.calls.filter((c) => c.url.includes("/sendMessage") && c.payload.chat_id === "@testchan");

test("brief card: oversized body is abandoned early, brief falls back to ONE text post", async () => {
  stub.state.cardChunks = 64; // 64 MiB "card" — far past sendPhoto's 10 MB limit
  stub.state.cardChunkBytes = 1024 * 1024;
  stub.state.chunksYielded = 0;
  stub.state.arrayBufferUsed = false;
  const posted = await bot.postDailyBrief();
  assert.equal(posted, true, "the brief itself is never lost");
  assert.equal(photoCalls.length, 0, "an oversized card must not be uploaded to sendPhoto");
  assert.equal(textPosts().length, 1, "exactly one combined text fallback post");
  assert.equal(stub.state.arrayBufferUsed, false, "card must not be buffered whole via arrayBuffer()");
  assert.ok(stub.state.chunksYielded <= 11,
    `reader must stop at the cap, not drain the body (yielded ${stub.state.chunksYielded}/64 chunks)`);
});

test("brief card: normal-sized card still posts as photo, no text fallback", async () => {
  stub.state.cardChunks = 3;
  stub.state.cardChunkBytes = 1000; // 3000 bytes > the existing 1000-byte floor
  stub.state.chunksYielded = 0;
  const before = textPosts().length;
  const beforePhoto = photoCalls.length;
  const posted = await bot.postDailyBrief();
  assert.equal(posted, true);
  assert.equal(photoCalls.length, beforePhoto + 1, "usable card goes out as the brief photo");
  assert.equal(photoCalls[beforePhoto].photoBytes, 3000, "photo bytes are the card body, unchanged");
  assert.equal(textPosts().length, before, "no text fallback when the photo posts");
  fs.rmSync(stateFile, { force: true });
});

test("readCappedBody: exact cap passes, cap+1 and declared-oversize are refused", async () => {
  assert.equal(typeof tg.readCappedBody, "function", "readCappedBody is exported");
  assert.ok(Number.isInteger(tg.MAX_BRIEF_CARD_BYTES) && tg.MAX_BRIEF_CARD_BYTES > 0);
  assert.ok(tg.MAX_BRIEF_CARD_BYTES <= 10 * 1024 * 1024, "card cap within Telegram's sendPhoto limit");
  const resp = (chunks, declared = null) => ({
    headers: { get: (h) => (h === "content-length" ? declared : null) },
    body: (async function* () { for (const c of chunks) yield c; })(),
  });
  const atCap = await tg.readCappedBody(resp([Buffer.alloc(600), Buffer.alloc(400)]), 1000);
  assert.equal(atCap.length, 1000, "body exactly at the cap is accepted whole");
  const overCap = await tg.readCappedBody(resp([Buffer.alloc(600), Buffer.alloc(401)]), 1000);
  assert.equal(overCap, null, "body one byte over the cap is refused");
  let yielded = 0;
  const declared = {
    headers: { get: () => "999999999" },
    body: (async function* () { yielded++; yield Buffer.alloc(10); })(),
  };
  assert.equal(await tg.readCappedBody(declared, 1000), null, "declared oversize is refused");
  assert.equal(yielded, 0, "declared oversize is refused without reading the body");
  // Web ReadableStream bodies (global fetch) work too.
  const web = { headers: { get: () => null },
    body: new ReadableStream({ start(c) { c.enqueue(new Uint8Array([1, 2, 3])); c.close(); } }) };
  assert.deepEqual([...(await tg.readCappedBody(web, 1000))], [1, 2, 3]);
  const empty = await tg.readCappedBody(resp([]), 1000);
  assert.equal(empty.length, 0, "empty body reads as an empty buffer, not an error");
});

test("readCappedJson: Telegram replies parse under the cap, oversize/malformed read as null", async () => {
  assert.equal(typeof tg.readCappedJson, "function", "readCappedJson is exported");
  assert.ok(Number.isInteger(tg.MAX_TELEGRAM_RESPONSE_BYTES) && tg.MAX_TELEGRAM_RESPONSE_BYTES > 0);
  const resp = (text) => ({ headers: { get: () => null },
    body: (async function* () { yield Buffer.from(text); })() });
  assert.deepEqual(await tg.readCappedJson(resp('{"ok":true,"result":1}')), { ok: true, result: 1 });
  assert.equal(await tg.readCappedJson(resp("not json")), null, "malformed JSON reads as null (existing error path)");
  const huge = resp(JSON.stringify({ ok: true, pad: "x".repeat(tg.MAX_TELEGRAM_RESPONSE_BYTES) }));
  assert.equal(await tg.readCappedJson(huge), null, "oversized Telegram reply is refused, not buffered whole");
});
