import test from "node:test";
import assert from "node:assert/strict";
import { singleFlight } from "../single-flight.js";

test("non-promise build does not wedge the slot", async () => {
  let n = 0;
  const f = singleFlight(() => ++n);
  assert.equal(await f(), 1);
  assert.equal(await f(), 2); // rebuilt, not stuck on first value
});
test("synchronous throw rejects and next caller retries", async () => {
  let n = 0;
  const f = singleFlight(() => { if (++n === 1) throw new Error("boom"); return Promise.resolve(n); });
  await assert.rejects(f(), /boom/);
  assert.equal(await f(), 2);
});
test("concurrent callers still share one build", async () => {
  let n = 0, release;
  const gate = new Promise((r) => { release = r; });
  const f = singleFlight(async () => { n++; await gate; return n; });
  const a = f(), b = f(); release();
  assert.equal(await a, 1); assert.equal(await b, 1); assert.equal(n, 1);
});
