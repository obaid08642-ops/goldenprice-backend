// Static assertions that src/index.d.ts declares the full runtime surface of
// src/index.js (per-method { signal } options, constructor options incl.
// maxResponseBytes, and the ERR_RESPONSE_TOO_LARGE error shape), so the types
// cannot silently drift behind the implementation again.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const dts = readFileSync(new URL("../src/index.d.ts", import.meta.url), "utf8");
const js = readFileSync(new URL("../src/index.js", import.meta.url), "utf8");

function block(name) {
  const m = dts.match(new RegExp(`(?:interface|class) ${name}\\b[^{]*\\{([\\s\\S]*?)\\n\\}`));
  assert.ok(m, `index.d.ts declares ${name}`);
  return m[1];
}

test("RequestOptions declares an optional AbortSignal", () => {
  assert.match(block("RequestOptions"), /signal\?:\s*AbortSignal;/);
  assert.match(dts, /interface ChartOptions extends RequestOptions/);
  assert.match(dts, /interface LocalHistoryOptions extends RequestOptions/);
});

test("every public method in index.js is declared with signal-capable options", () => {
  const methods = [...js.matchAll(/^ {2}(?!#|constructor)([a-zA-Z]+)\(/gm)].map((m) => m[1]);
  assert.ok(methods.length >= 10, `parsed public methods: ${methods.join(",")}`);
  const cls = block("RadarPrice");
  for (const name of methods) {
    assert.match(
      cls,
      new RegExp(`\\b${name}\\([^)]*opts\\?:\\s*(?:RequestOptions|ChartOptions|LocalHistoryOptions)\\)`),
      `${name}() declares opts with a signal option`,
    );
    // The runtime method must actually destructure signal, matching the type.
    assert.match(js, new RegExp(`\\b${name}\\([^)]*\\{[^)]*\\bsignal\\b`), `${name}() accepts { signal } at runtime`);
  }
});

test("constructor options cover every destructured option in index.js", () => {
  const ctor = js.match(/constructor\(\{([\s\S]*?)\} = \{\}\)/);
  assert.ok(ctor, "parsed constructor destructuring");
  const keys = ctor[1].split(",").map((part) => part.split("=")[0].trim()).filter(Boolean);
  const opts = block("RadarPriceOptions");
  for (const key of keys) assert.match(opts, new RegExp(`\\b${key}\\?:`), `RadarPriceOptions.${key}`);
  assert.match(opts, /maxResponseBytes\?:\s*number;/);
  assert.match(opts, /timeoutMs\?:\s*number;/);
  assert.match(opts, /fetchImpl\?:\s*typeof fetch;/);
  // Validation contract is documented on the options.
  assert.match(opts, /RangeError/);
});

test("instance properties and error shapes are declared", () => {
  const cls = block("RadarPrice");
  for (const prop of ["apiKey", "baseUrl", "timeoutMs", "maxResponseBytes", "fetch"])
    assert.match(cls, new RegExp(`\\b${prop}:`), `RadarPrice.${prop}`);
  const err = block("RadarPriceError");
  assert.match(err, /status:\s*number;/);
  assert.match(err, /body:\s*unknown;/);
  assert.match(err, /constructor\(status:\s*number,\s*body:\s*unknown\);/);
  const tooLarge = block("RadarPriceResponseTooLargeError");
  assert.match(tooLarge, /code:\s*"ERR_RESPONSE_TOO_LARGE";/);
  assert.match(tooLarge, /maxResponseBytes:\s*number;/);
  assert.match(tooLarge, /status:\s*number;/);
  // The declared error code is the one the runtime actually sets.
  assert.match(js, /e\.code = "ERR_RESPONSE_TOO_LARGE"/);
});
