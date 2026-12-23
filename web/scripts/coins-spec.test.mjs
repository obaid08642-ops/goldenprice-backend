// Coin specification contract (audit 2026-12-24).
// The coins page prints weight and fineness as "standard published
// specifications" and derives pure content as grams x fine. The two
// 22-karat one-ounce bullion coins were stored as grams: OZ, fine: 1,
// so the page claimed a 31.104 g coin of 1000 permille purity. In fact
// both contain one troy ounce of fine gold inside a heavier alloy coin:
// American Gold Eagle 1 oz weighs 33.931 g at 0.9167 fine (31 U.S.C.
// 5112(a)(7); U.S. Mint alloy 91.67% Au), and the 1 oz Krugerrand weighs
// 33.930 g at Au 916.67 permille (South African Reserve Bank Act
// Schedule 2). Pure content (grams x fine) must stay one troy ounce so
// the melt value does not move.
// Run: node web/scripts/coins-spec.test.mjs [path]
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const file = process.argv[2] || join(here, "..", "src", "data", "coins.ts");
const src = readFileSync(file, "utf8");

let fails = 0;
const check = (name, ok) => {
  console.log(`${ok ? "OK  " : "FAIL"} ${name}`);
  if (!ok) fails++;
};

const coin = (name) => {
  const m = new RegExp(
    `\\{ name: "${name}", grams: ([0-9.]+), fine: ([0-9.]+) \\}`,
  ).exec(src);
  return m ? { grams: Number(m[1]), fine: Number(m[2]) } : null;
};

const OZ = 31.1035;
for (const [name, grams] of [
  ["American Gold Eagle 1 oz", 33.931],
  ["Krugerrand 1 oz", 33.93],
]) {
  const c = coin(name);
  check(`${name} is listed with numeric grams/fine`, !!c);
  if (!c) continue;
  check(`${name} gross weight is ${grams} g`, c.grams === grams);
  check(`${name} fineness is 0.9167 (22K)`, c.fine === 0.9167);
  check(
    `${name} pure content stays one troy ounce`,
    Math.abs(c.grams * c.fine - OZ) < 0.01,
  );
}
check("no coin claims fine: 1 (1000 permille)", !/fine: 1[ }],/.test(src) && !src.includes("fine: 1 }"));

if (fails) {
  console.error(`coins-spec: ${fails} FAIL`);
  process.exit(1);
}
console.log("coins-spec OK");
