import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
const guard = fs.readFileSync(new URL("../web/scripts/check-copy-truth.mjs", import.meta.url), "utf8");
test("llms cadence truth is 20s fast / 15s BTC-ETH, not stale 30s", () => {
  assert.match(guard, /"20 seconds", "15 seconds"/);
  assert.doesNotMatch(guard, /"30 seconds", "15 seconds"/);
  for (const f of ["llms.txt.ts", "llms-full.txt.ts"]) {
    const t = fs.readFileSync(new URL(`../web/src/pages/${f}`, import.meta.url), "utf8");
    assert.match(t, /every 20 seconds/);
    assert.match(t, /every 15 seconds/);
  }
});
