// Launch guard for the Georgian move (owner decision 2026-12-05).
//
// web/public/_redirects carries the splat rule
//   /ka/* https://world.radarprice.org/ka/:splat 301
// which hands every Georgian URL on the main host to the world host, where
// ka is now published for every country. The rule must ship ONLY in the
// main build's dist: the world project builds from the same repo, and in
// its dist the rule would redirect world's own /ka/* pages back to
// themselves (an infinite loop). This step runs in the build chain:
//
//   BUILD_SET=world → strip the /ka/* rule from dist/_redirects.
//   any other build → assert the rule survived into dist/_redirects, so a
//                     future edit can't silently drop the handover.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const file = join(process.cwd(), "dist", "_redirects");
const isWorld = process.env.BUILD_SET === "world";
const KA_RULE = /^\/ka\/\* .*$/m;

if (!existsSync(file)) {
  if (isWorld) {
    console.warn("world-redirects: dist/_redirects missing — nothing to strip (world build).");
    process.exit(0);
  }
  console.error("world-redirects: dist/_redirects missing in a main build — the /ka/* handover and the markets 301 would be lost.");
  process.exit(1);
}

const text = readFileSync(file, "utf8");
if (isWorld) {
  if (KA_RULE.test(text)) {
    writeFileSync(file, text.replace(/^\/ka\/\* .*(\r?\n)?/gm, ""));
    console.log("world-redirects: stripped the /ka/* main-host rule from the world build's _redirects.");
  } else {
    console.log("world-redirects: no /ka/* rule present in the world build's _redirects (already clean).");
  }
} else {
  if (!KA_RULE.test(text)) {
    console.error("world-redirects: the /ka/* → world.radarprice.org rule is missing from dist/_redirects in a main build — Georgian URLs would 404 instead of handing over to the world host.");
    process.exit(1);
  }
  console.log("world-redirects: /ka/* handover rule present in the main build's _redirects.");
}
