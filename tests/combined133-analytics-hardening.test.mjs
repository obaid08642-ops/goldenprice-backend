// 133: GA4 analytics helper hardening — invalid event names/params must
// never reach gtag, string values are capped, and trackOnce state is
// bounded. Normal call sites (snake_case events, asset/unit/currency
// params, search_term) must pass through unchanged.
let calls = [];
globalThis.window = { gtag: (...args) => calls.push(args) };
const { track, trackOnce } = await import("../web/src/scripts/analytics.ts");

let pass = 0, fail = 0;
const is = (name, got, want) => { if (JSON.stringify(got) === JSON.stringify(want)) pass++; else { fail++; console.log(`FAIL ${name}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`); } };
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log(`FAIL ${name}`); } };
const last = () => calls[calls.length - 1];

// normal call sites unchanged
calls = [];
track("chart_range", { range_days: 30, asset: "GOLD" });
is("normal event", last(), ["event", "chart_range", { range_days: 30, asset: "GOLD" }]);
track("search", { search_term: "gold egypt" });
is("search_term kept", last(), ["event", "search", { search_term: "gold egypt" }]);
track("share", { method: "clipboard", ok: true });
is("boolean kept", last(), ["event", "share", { method: "clipboard", ok: true }]);

// invalid event names dropped (GA4: letter first, [A-Za-z0-9_], <=40)
for (const bad of ["", "9lives", "_lead", "has space", "has-dash", "x".repeat(41), null, 42, undefined, {}]) {
  const before = calls.length;
  track(bad, { asset: "GOLD" });
  is(`bad event ${String(bad)} dropped`, calls.length, before);
}

// poisoned params sanitized, never forwarded raw
track("unit_switch", { unit: "g", asset: "GOLD", range_days: NaN, inf: Infinity, neg: -Infinity, obj: { a: 1 }, arr: [1], nul: null, fn: () => 1, "bad key": "x", "9key": "y", ["k".repeat(41)]: "z" });
is("poisoned params cleaned", last(), ["event", "unit_switch", { unit: "g", asset: "GOLD" }]);
track("search", { search_term: "q".repeat(500) });
is("string value capped 100", last()[2].search_term.length, 100);
track("compare_use", null);
is("null params -> {}", last(), ["event", "compare_use", {}]);
track("compare_use", [1, 2]);
is("array params -> {}", last(), ["event", "compare_use", {}]);
track("compare_use", "nope");
is("string params -> {}", last(), ["event", "compare_use", {}]);

// param count capped at GA4's 25
const many = {};
for (let i = 0; i < 40; i++) many["p" + i] = i;
track("compare_use", many);
is("params capped 25", Object.keys(last()[2]).length, 25);

// __proto__ key never forwarded
track("compare_use", JSON.parse('{"__proto__":{"polluted":1},"asset":"GOLD"}'));
is("proto key dropped", last(), ["event", "compare_use", { asset: "GOLD" }]);
ok("no pollution", {}.polluted === undefined);

// trackOnce: fires once per key, invalid event does not consume the key
calls = [];
trackOnce("converter", "converter_use", { asset: "GOLD" });
trackOnce("converter", "converter_use", { asset: "GOLD" });
is("once only", calls.length, 1);
trackOnce("calc:x", "bad event!", {});
trackOnce("calc:x", "calculator_use", { calculator: "x" });
is("invalid event does not consume key", calls.length, 2);
for (const badKey of ["", null, 42, "k".repeat(129)]) {
  const before = calls.length;
  trackOnce(badKey, "calculator_use", {});
  is(`bad key ${String(badKey)} dropped`, calls.length, before);
}

// trackOnce state bounded: after 300 distinct keys the oldest is evicted
// (and may fire again), the newest still dedupes.
calls = [];
for (let i = 0; i < 300; i++) trackOnce("k" + i, "calculator_use", {});
is("300 distinct fired", calls.length, 300);
trackOnce("k299", "calculator_use", {});
is("newest still deduped", calls.length, 300);
trackOnce("k0", "calculator_use", {});
is("oldest evicted, refires", calls.length, 301);

// no gtag / throwing gtag never breaks the page
globalThis.window = {};
track("share", { method: "clipboard" });
globalThis.window = { gtag: () => { throw new Error("boom"); } };
track("share", { method: "clipboard" });
ok("missing/throwing gtag safe", true);

console.log(`combined133: ${pass}/${pass + fail}`);
if (fail) process.exit(1);
