// combined125 — gateway key-directory hardening (auth.js + sync.js).
// recordUsable treated any falsy expiresAt as "never expires", so a
// corrupt 0/"" expiry kept an approved key usable forever (fail-open),
// while a numeric epoch-ms expiry parsed as NaN and denied a valid key.
// inScope threw on a null catalog item for kind/sym scopes. diffKeys
// emitted duplicate puts for duplicate ids, put id=undefined for a
// record with no id, never deleted manifest ids that collide with
// Object.prototype ("constructor" is `in` every object), and threw on
// a corrupt (null) KV manifest instead of re-putting the directory.
// Run: node tests/combined125-gateway-auth-sync.test.mjs
import { recordUsable, inScope } from "../gateway/src/auth.js";
import { diffKeys } from "../gateway/src/sync.js";

let pass = 0, fail = 0;
const is = (name, got, want) => {
  if (Object.is(got, want)) pass++;
  else { fail++; console.log(`FAIL ${name}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`); }
};
const now = Date.parse("2026-12-22T00:00:00Z");
const rec = (expiresAt) => ({ status: "approved", expiresAt });

// normal paths unchanged
is("null expiry usable", recordUsable(rec(null), now), true);
is("undefined expiry usable", recordUsable(rec(undefined), now), true);
is("future ISO usable", recordUsable(rec("2027-01-01T00:00:00Z"), now), true);
is("past ISO denied", recordUsable(rec("2020-01-01T00:00:00Z"), now), false);
is("pending denied", recordUsable({ status: "pending", expiresAt: null }, now), false);
is("null record denied", recordUsable(null, now), false);
// corrupt expiry must fail closed, never "never expires"
is("zero expiry denied", recordUsable(rec(0), now), false);
is("empty expiry denied", recordUsable(rec(""), now), false);
is("garbage expiry denied", recordUsable(rec("not-a-date"), now), false);
is("NaN expiry denied", recordUsable(rec(NaN), now), false);
// numeric epoch-ms expiry honoured as epoch ms
is("future epoch-ms usable", recordUsable(rec(now + 864e5), now), true);
is("past epoch-ms denied", recordUsable(rec(now - 864e5), now), false);

// inScope: normal + null item denies instead of throwing
is("all scope", inScope(["all"], { kind: "metal", sym: "GOLD" }), true);
is("kind scope", inScope(["kind:metal"], { kind: "metal", sym: "GOLD" }), true);
is("sym scope miss", inScope(["sym:SILVER"], { kind: "metal", sym: "GOLD" }), false);
is("null item denied", inScope(["kind:metal"], null), false);
is("null item all denied", inScope(["all"], null), false);
is("non-array scopes denied", inScope("all", { kind: "metal", sym: "GOLD" }), false);

// diffKeys normal path
const a = { id: "a", plan: "pro" }, b = { id: "b", plan: "free" };
const first = await diffKeys({}, [a, b]);
is("first puts", first.puts.length, 2);
is("first deletes", first.deletes.length, 0);
const second = await diffKeys(first.nextManifest, [a]);
is("revoke deletes", second.deletes.join(","), "b");
is("unchanged no put", second.puts.length, 0);
// duplicate id: one put, last record wins
const dup = await diffKeys({}, [{ id: "a", plan: "free" }, { id: "a", plan: "pro" }]);
is("dup one put", dup.puts.length, 1);
is("dup last wins", dup.puts[0].rec.plan, "pro");
// record without a usable id is skipped, never put as key:undefined
const noid = await diffKeys({}, [{ plan: "pro" }, { id: "", plan: "pro" }, { id: 7, plan: "pro" }, a]);
is("noid puts", noid.puts.length, 1);
is("noid put id", noid.puts[0].id, "a");
// manifest ids colliding with Object.prototype still delete when absent
const proto = await diffKeys({ constructor: "x", toString: "y", gone: "z" }, [a]);
is("proto deletes", proto.deletes.sort().join(","), "constructor,gone,toString");
// corrupt manifest re-puts the directory instead of throwing
const corrupt = await diffKeys(null, [a, b]);
is("null manifest puts", corrupt.puts.length, 2);
is("null manifest deletes", corrupt.deletes.length, 0);
const corrupt2 = await diffKeys("junk", [a]);
is("string manifest puts", corrupt2.puts.length, 1);
// non-array records still throw: sync must keep the old directory,
// never mass-revoke on a backend shape glitch
let threw = false;
try { await diffKeys(first.nextManifest, null); } catch { threw = true; }
is("non-array records throw", threw, true);

console.log(`${pass}/${pass + fail} passed`);
if (fail) process.exit(1);
