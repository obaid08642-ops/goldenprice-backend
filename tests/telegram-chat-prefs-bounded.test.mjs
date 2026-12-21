// telegram-chat-prefs-bounded.test.mjs — per-chat prefs (state.chats) must
// stay bounded. Regression test for the defect where every distinct chat
// that ever messaged the bot added a permanent entry to state.chats: the
// map, the persisted telegram-state.json and every debounced
// JSON.stringify(state) rewrite grew without limit and never shrank.
import test from "node:test";
import assert from "node:assert/strict";
import { MAX_CHAT_PREFS, loadChatPrefs, pruneChatPrefs, touchChatPrefs } from "../telegram.js";

test("chat prefs: spray of distinct chats is capped, recent chats survive", () => {
  const chats = new Map();
  const max = 100;
  for (let i = 0; i < 5000; i++) {
    const prefs = touchChatPrefs(chats, 1000000000 + i, 1000 + i, max);
    if (!prefs.lang) prefs.lang = "ar";
    assert.ok(chats.size <= max, `size ${chats.size} exceeds cap ${max}`);
  }
  // The most recent chat keeps its prefs; the oldest spray is evicted.
  assert.equal(chats.get(String(1000000000 + 4999)).lang, "ar");
  assert.equal(chats.get("1000000000"), undefined);
});

test("chat prefs: touching an existing chat refreshes recency, keeps prefs", () => {
  const chats = new Map();
  const max = 10;
  for (let i = 0; i < max; i++) touchChatPrefs(chats, i + 1, 1000 + i, max).lang = "en";
  chats.get("1").cc = "EG";
  // Chat 1 is active again long after the others, then new chats arrive.
  touchChatPrefs(chats, 1, 999999, max);
  for (let i = 0; i < 5; i++) touchChatPrefs(chats, 100 + i, 1000000 + i, max);
  assert.equal(chats.get("1").cc, "EG", "recently-active chat must not be evicted");
  assert.equal(chats.get("2"), undefined, "least-recently-seen chat is evicted first");
  assert.ok(chats.size <= max);
});

test("chat prefs: numeric and string chat ids address the same entry", () => {
  const chats = loadChatPrefs({ "12345": { lang: "ar", cc: "EG" } });
  const prefs = touchChatPrefs(chats, 12345, 5000);
  assert.equal(prefs.lang, "ar", "persisted prefs survive the number/string key change");
  assert.equal(prefs.cc, "EG");
  assert.equal(chats.size, 1, "no duplicate entry for the same chat");
});

test("chat prefs: prune trims an oversized loaded state, legacy entries first", () => {
  const persisted = {};
  // Legacy persisted entries have no `seen` stamp.
  for (let i = 0; i < 50; i++) persisted[i + 1] = { lang: "en" };
  for (let i = 0; i < 50; i++) persisted[1000 + i] = { lang: "ar", seen: 5000 + i };
  const chats = loadChatPrefs(persisted);
  const evicted = pruneChatPrefs(chats, 60);
  assert.equal(chats.size, 60);
  assert.equal(evicted, 40);
  assert.equal(chats.get("1"), undefined, "unstamped legacy entries evict before stamped ones");
  assert.equal(chats.get("1049").lang, "ar", "most recently seen entry survives");
  assert.equal(pruneChatPrefs(chats, 60), 0, "prune at/under cap is a no-op");
  assert.equal(loadChatPrefs(null).size, 0);
  assert.equal(loadChatPrefs("junk").size, 0);
});

test("chat prefs: default cap bounds the persisted state size", () => {
  assert.ok(Number.isInteger(MAX_CHAT_PREFS) && MAX_CHAT_PREFS > 0);
  const chats = new Map();
  for (let i = 0; i < MAX_CHAT_PREFS + 5000; i++) {
    touchChatPrefs(chats, 2000000000 + i, 1000 + i).lang = "ar";
  }
  assert.ok(chats.size <= MAX_CHAT_PREFS);
  // Whole-state rewrite (saveState) stays a few MB at the cap, not unbounded.
  const bytes = JSON.stringify({ chats: Object.fromEntries(chats), lastBriefDay: "", lastWeeklyDay: "" }).length;
  assert.ok(bytes < 4 * 1024 * 1024, `state JSON ${bytes} bytes at cap`);
});
