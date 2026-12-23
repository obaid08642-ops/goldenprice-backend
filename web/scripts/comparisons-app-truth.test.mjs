// Comparison app-availability contract (audit 2026-12-24).
// The Android app is live on Google Play (com.radarprice.app); iPhone
// uses the installable web app and there is no iOS app yet. The seven
// EN/AR comparison pages still claimed native store apps were only in
// preparation / did not exist. Pin the truthful wording in the shared
// mobile rows and every limitations list, and pin the copy-truth guard
// phrases so the stale claims cannot silently return. Competitor rows
// saying "No native app published" are about the other service and
// must stay untouched.
// Run: node web/scripts/comparisons-app-truth.test.mjs [comparisons] [guard]
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const comparisonsFile =
  process.argv[2] || join(here, "..", "src", "data", "comparisons.ts");
const guardFile = process.argv[3] || join(here, "check-copy-truth.mjs");
const src = readFileSync(comparisonsFile, "utf8");
const guard = readFileSync(guardFile, "utf8");

let fails = 0;
const check = (name, ok) => {
  console.log(`${ok ? "OK  " : "FAIL"} ${name}`);
  if (!ok) fails++;
};
const count = (text, needle) => text.split(needle).length - 1;

check(
  "EN mobile row names Android on Google Play, PWA, and no iOS app",
  src.includes(
    'mobile: "Android app on Google Play and an installable web app (PWA); no iOS app yet"',
  ),
);
check(
  "AR mobile row names Android on Google Play, PWA, and no iOS app",
  src.includes(
    'mobile: "تطبيق أندرويد على Google Play وتطبيق ويب قابل للتثبيت (PWA)؛ ولا تطبيق iOS بعد"',
  ),
);
check(
  "all three EN limitations lists carry the Android/no-iOS truth",
  count(src, '"Android app on Google Play, but no iOS app yet"') === 3,
);
check(
  "all three AR limitations lists carry the Android/no-iOS truth",
  count(src, '"تطبيق أندرويد على Google Play، لكن لا تطبيق iOS بعد"') === 3,
);
for (const stale of [
  "native store apps in preparation",
  "No native app-store apps yet",
  "No native store apps yet",
  "تطبيقات المتاجر الأصلية قيد الإعداد",
  "لا تطبيقات متاجر أصلية بعد",
  "Radar Price itself offers an installable web app",
  "ورادار الأسعار نفسه يقدم تطبيق ويب قابلًا للتثبيت",
])
  check(`stale own-app claim absent: ${stale}`, !src.includes(stale));
check(
  "competitor no-native-app rows preserved",
  count(src, '"No native app published"') === 2 &&
    count(src, '"لا تطبيق أصلي منشور"') === 2,
);
check(
  "comparison slug census unchanged (7)",
  (src.match(/^\s+slug: "[a-z0-9-]+",/gm) || []).length === 7,
);
for (const pin of [
  "/native store apps in preparation/i",
  "/no native (app-)?store apps yet/i",
  "/تطبيقات المتاجر الأصلية قيد الإعداد/",
  "/لا تطبيقات متاجر أصلية بعد/",
])
  check(`copy-truth guard pin present: ${pin}`, guard.includes(pin));

if (fails) {
  console.error(`comparisons-app-truth: ${fails} FAIL`);
  process.exit(1);
}
console.log("comparisons-app-truth OK");
