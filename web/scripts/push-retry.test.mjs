// Push registration retry/dedupe guard (audit 2026-12-24).
// push.ts promises the same token payload is posted once and a failed
// POST leaves the door open for a later retry. The old guard checked
// only sentKey, which is set after a 2xx response, so a repeated
// registration event during the first POST duplicated it; and a failed
// POST left the completed flow in place, so later initPush() calls
// returned without ever registering again in that session.
// Run: node web/scripts/push-retry.test.mjs [path-to-push.ts]
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const file = process.argv[2] || join(here, "..", "src", "scripts", "push.ts");
const src = readFileSync(file, "utf8");

let fails = 0;
const check = (name, ok) => {
  console.log(`${ok ? "OK  " : "FAIL"} ${name}`);
  if (!ok) fails++;
};

check("in-flight payload key is tracked separately from accepted key",
  /let pendingKey = "";/.test(src));
check("repeat events are deduped against accepted and in-flight payloads",
  src.includes("if (key === sentKey || key === pendingKey) return;"));
check("pending key is set before fetch starts",
  src.indexOf("pendingKey = key;") > -1 &&
  src.indexOf("pendingKey = key;") < src.indexOf("fetch(ctx.url"));
check("accepted payload is remembered on 2xx",
  /if \(r\.ok\) \{ sentKey = key;/.test(src));
check("non-2xx POST clears flow for a later retry",
  /else if \(sentKey !== key\) flow = null;/.test(src));
check("network/timeout POST failure clears flow for a later retry",
  /\.catch\(\(\) => \{\s*if \(sentKey !== key\) flow = null;/.test(src));
check("pending key clears only for its own completed POST",
  src.includes("if (pendingKey === key) pendingKey = \"\";"));
check("registration listener is still attached once per session",
  src.includes("if (!listening)") && src.includes("listening = true;"));

if (fails) {
  console.error(`push-retry: ${fails} FAIL`);
  process.exit(1);
}
console.log("push-retry OK");
