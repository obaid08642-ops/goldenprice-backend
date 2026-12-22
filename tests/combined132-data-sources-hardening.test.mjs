import assert from "node:assert/strict";
import { assetSource, sourceRegistry, GLOBAL_METHOD, PROVIDERS } from "../data-sources.js";
import { CATALOG } from "../catalog.js";

let n = 0;
const t = (name, fn) => { fn(); n++; console.log("ok", name); };

t("normal catalog assets unchanged shape", () => {
  const reg = sourceRegistry();
  assert.equal(reg.assets.length, CATALOG.length);
  const gold = reg.assets.find((a) => a.assetId === "GOLD");
  assert.equal(gold.primarySource, "Radar Price");
  assert.equal(gold.backupSource, "Radar Price");
  assert.equal(gold.benchmark, null);
  const copper = assetSource(CATALOG.find((c) => c.sym === "COPPER"));
  assert.match(copper.transformation, /×2204\.62/);
});

t("invalid asset input returns null, never throws", () => {
  for (const bad of [null, undefined, 42, "GOLD", [], Object.create(null)])
    assert.equal(assetSource(bad), null);
});

t("non-string identity fields become null, not objects/functions", () => {
  const a = assetSource({ sym: "X", slug: ["x"], name: () => 1, kind: "crypto" });
  assert.equal(a.assetId, "X");
  assert.equal(a.slug, null);
  assert.equal(a.name, null);
  assert.equal(a.primarySource, "Radar Price");
});

t("poisoned factor never prints Infinity/NaN/negative/boolean factor", () => {
  for (const factor of [Infinity, NaN, -2, 0, true, "2204", {}]) {
    const a = assetSource({ sym: "X", slug: "x", name: "X", kind: "energy", factor });
    assert.doesNotMatch(a.transformation, /Infinity|NaN|×-|×true|×2204/);
  }
  const ok = assetSource({ sym: "X", slug: "x", name: "X", kind: "energy", factor: 2.5 });
  assert.match(ok.transformation, /×2\.5/);
});

t("monthly only when strictly true", () => {
  const a = assetSource({ sym: "X", slug: "x", name: "X", kind: "energy", monthly: "false" });
  assert.doesNotMatch(a.updateFrequency, /Monthly/);
  const m = assetSource({ sym: "X", slug: "x", name: "X", kind: "energy", monthly: true });
  assert.match(m.updateFrequency, /Monthly/);
});

t("registry method/providers cannot be poisoned by a caller", () => {
  const reg = sourceRegistry();
  reg.method.rounding = "POISONED";
  reg.assets[0].primarySource = "POISONED";
  const reg2 = sourceRegistry();
  assert.notEqual(reg2.method.rounding, "POISONED");
  assert.equal(reg2.assets[0].primarySource, "Radar Price");
  assert.equal(Object.isFrozen(GLOBAL_METHOD), true);
  assert.equal(Object.isFrozen(PROVIDERS), true);
  assert.equal(Object.isFrozen(PROVIDERS.yahoo), true);
});

console.log(`combined132: ${n}/6`);
