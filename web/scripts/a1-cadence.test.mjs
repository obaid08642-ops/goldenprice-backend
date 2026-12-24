// a1 cadence contract (audit 2026-12-24).
// The a1_fast dictionary sentence bakes in "every 30 seconds", but the
// poller in live.ts (POLL_MS) checks BTC/ETH every 15s and
// precious/energy/crypto-alt every 20s; only indices poll at 30s. The
// live Bitcoin/Ethereum pages therefore claimed 30s in the answer and
// FAQ while the same page's update FAQ and poller said 15s.
// AssetPage must rewrite the baked number to the page's real cadence,
// in both the server-rendered answer (a1For) and the live template
// (a1Tpl), without touching a price that itself contains 30.
// Run: node web/scripts/a1-cadence.test.mjs [path]
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const file =
  process.argv[2] || join(here, "..", "src", "components", "AssetPage.astro");
const src = readFileSync(file, "utf8");

let fails = 0;
const check = (name, ok) => {
  console.log(`${ok ? "OK  " : "FAIL"} ${name}`);
  if (!ok) fails++;
};

check(
  "BTC/ETH cadence is 15s",
  /a\.slug === "bitcoin" \|\| a\.slug === "ethereum" \? 15/.test(src),
);
check(
  "precious/energy/crypto cadence is 20s",
  /\["precious", "energy", "crypto"\]\.includes\(a\.kind\) \? 20 : 30/.test(src),
);
check(
  "cadence rewrite targets the last standalone 30 only",
  src.includes(String.raw`s.replace(/\b30\b(?![\s\S]*\b30\b)/, String(pollSecs))`),
);
check(
  "rewrite is a no-op outside a1_fast and at 30s",
  src.includes('a1Key !== "a1_fast" || pollSecs === 30 ? s :'),
);
check(
  "server answer a1For applies the rewrite",
  /const answer = withCadence\(t\(lang, a1Key,/.test(src),
);
check(
  "live template a1Tpl applies the rewrite",
  /a1Tpl:[^}]*withCadence\(dedupeSentences\(t\(lang, a1Key,/.test(src),
);

// Functional check of the rewrite itself, extracted verbatim.
const m = /s\.replace\((\/.*?\/), String\(pollSecs\)\)/.exec(src);
check("rewrite regex extractable", !!m);
if (m) {
  const re = eval(m[1]);
  const rw = (s, secs) => s.replace(re, String(secs));
  check(
    "BTC answer 30 -> 15",
    rw("price is 46,815.00 USD. This page checks every 30 seconds.", 15) ===
      "price is 46,815.00 USD. This page checks every 15 seconds.",
  );
  check(
    "price containing 30 is untouched, cadence still rewritten",
    rw("price is 30.50 USD. This page checks every 30 seconds.", 20) ===
      "price is 30.50 USD. This page checks every 20 seconds.",
  );
  check(
    "Arabic answer 30 -> 15",
    rw("تتحقق هذه الصفحة من أحدث سعر كل 30 ثانية.", 15) ===
      "تتحقق هذه الصفحة من أحدث سعر كل 15 ثانية.",
  );
}

if (fails) {
  console.error(`a1-cadence: ${fails} FAIL`);
  process.exit(1);
}
console.log("a1-cadence OK");
