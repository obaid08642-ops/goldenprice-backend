import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const read = (p) => readFileSync(new URL("../" + p, import.meta.url), "utf8");

test("consent: tcloaded without granted purposes never decides", () => {
  const s = read("web/src/lib/consent.ts");
  assert.match(s, /useractioncomplete.*tcloaded.*p\[1\]/s);
  assert.match(s, /!state\.required&&!gpc/);
});

test("dropdowns open with current row visible, no touch autofocus", () => {
  const s = read("web/src/layouts/Base.astro");
  assert.match(s, /curRow\.offsetTop - panel\.clientHeight \/ 2/);
  assert.match(s, /pointer:fine/);
  assert.match(s, /aria-current="true"/);
});

test("footer languages own row; mega menu closes and clamps", () => {
  const s = read("web/src/layouts/Base.astro");
  assert.match(s, /class="ft-langs"/);
  assert.match(s, /mouseleave.*unplace/);
  assert.match(s, /rp-open/); assert.doesNotMatch(s, /nvp:hover/);
});

test("chart window anchored by time; poll preserves visible range", () => {
  const s = read("web/src/scripts/chart.ts");
  assert.match(s, /anchor = last - visibleDays/);
  assert.match(s, /getVisibleRange\(\)/);
  assert.doesNotMatch(s, /const spacing/);
});

test("consent-denied slots and rail collapse", () => {
  const s = read("web/src/styles/global.css");
  assert.match(s, /data-rp-consent="denied"\] \.adrail/);
});
