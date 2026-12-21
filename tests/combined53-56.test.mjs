// combined53-56: brief fan-out, video read cap, egress cache byte budget.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildBrief, buildWeeklyBrief } from "../brief.js";
import { fetchStoredVideoAsset, KV_MAX_VALUE_BYTES } from "../video-storage.js";
import { fetchTextCached, _validatorChars } from "../egress-fetch.js";

const rows = (a, b) => [{ date: "2026-12-19", value: a }, { date: "2026-12-20", value: b }];

test("brief: bounded concurrency, headline fetched once, order preserved", async () => {
  let inFlight = 0, peak = 0; const calls = [];
  const catalog = Array.from({ length: 40 }, (_, i) => ({ sym: i === 0 ? "GOLD" : `S${i}`, name: `N${i}`, kind: "x" }));
  const bySym = Object.fromEntries(catalog.map((c) => [c.sym, c]));
  const dailyHistory = async (sym, days) => {
    calls.push(`${sym}:${days}`); inFlight++; peak = Math.max(peak, inFlight);
    await new Promise((r) => setTimeout(r, 2)); inFlight--;
    return days === 370 ? rows(100, 90) : rows(100, 110);
  };
  const out = await buildBrief({ getOverview: async () => ({ updated: "t", items: {} }), dailyHistory, catalog, bySym });
  assert.ok(peak > 1 && peak <= 8, `peak ${peak}`);
  assert.equal(calls.filter((c) => c === "GOLD:10").length, 1, "headline/catalogue deduped");
  assert.equal(out.levels[0].sym, "GOLD");
  assert.equal(out.gainers.length, 5);
  const weekly = await buildWeeklyBrief({ getOverview: async () => ({ updated: "t", items: {} }), dailyHistory: async () => [{ date: "2026-12-13", value: 100 }, { date: "2026-12-20", value: 110 }], catalog, bySym });
  assert.equal(weekly.moverCount, 40);
});

test("video: oversized KV read cancelled at cap; small read intact", async () => {
  const cfg = { mode: "kv", accountId: "a", token: "t", namespaceId: "n" };
  let cancelled = false;
  const chunk = new Uint8Array(1024 * 1024);
  const big = { status: 200, ok: true, body: { getReader: () => { let i = 0; return { read: async () => i++ < 30 ? { done: false, value: chunk } : { done: true }, cancel: async () => { cancelled = true; } }; } } };
  await assert.rejects(fetchStoredVideoAsset(cfg, "mp4", "abcdef12", { fetchImpl: async () => big }), (e) => e.code === "video_storage_too_large");
  assert.equal(cancelled, true);
  assert.ok(KV_MAX_VALUE_BYTES === 25 * 1024 * 1024);
  const small = { status: 200, ok: true, body: { getReader: () => { let i = 0; return { read: async () => i++ === 0 ? { done: false, value: new TextEncoder().encode("mp4") } : { done: true }, cancel: async () => {} }; } } };
  assert.equal((await fetchStoredVideoAsset(cfg, "mp4", "abcdef12", { fetchImpl: async () => small })).toString(), "mp4");
});

test("egress: validator cache bounded by total chars, not only entries", async () => {
  const body = "x".repeat(1_400_000);
  for (let i = 0; i < 20; i++) {
    const fetchFn = async () => new Response(body, { headers: { etag: `"e${i}"` } });
    assert.equal((await fetchTextCached(`https://example.invalid/big${i}`, {}, 0, fetchFn)).length, body.length);
  }
  assert.ok(_validatorChars() <= 16 * 1024 * 1024, `retained ${_validatorChars()}`);
});

test("card: font buffers shared via cache, not decoded per language stack", () => {
  const src = readFileSync(new URL("../card.js", import.meta.url), "utf8");
  assert.match(src, /fontBufCache/);
  assert.doesNotMatch(src, /data: Buffer\.from\(b64, "base64"\)/);
});
