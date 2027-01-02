// Post-build guard runner — parallel where independent, ordered where not.
//
// Why: the apex publish build exceeded the Cloudflare Pages time limit
// twice. `astro build` alone took ~950s and the sequential post-build
// guard chain in package.json added ~16 minutes, although every guard in
// that chain is read-only and independent of the others. Running them one
// after another was pure wall-clock waste; this runner executes the same
// guards, with the same arguments and the same pass/fail semantics, in a
// bounded parallel pool. No guard is dropped, weakened, or re-scoped.
//
// Ordering that is preserved exactly:
//   1. resize-icons3d.mjs still runs BEFORE this runner (package.json),
//      so every guard sees the final resized icons, as before.
//   2. The twelve read-only guards run in parallel (limit below). None of
//      them writes anything (verified: no writeFile/createWriteStream/
//      appendFile in any of them) and none reads dist/_redirects
//      (verified: the string does not occur in any of them), so none of
//      them can observe — or be affected by — world-redirects' output.
//      check-fallback and check-copy-truth do not read dist at all.
//      The last four (check-seo, check-wiring, check-csp-inline,
//      check-spec-ar) are source-level guards that until 2026-12-21 ran
//      only in the manual `npm run check` script — never in the publish
//      build and never in CI validate (which runs astro build directly),
//      so an SEO-surface, language-wiring, CSP-inline or Arabic-spec
//      regression could publish ungated. They are read-only, need no
//      network and no dist, and together add ~7s serial (~6s in this
//      pool, measured locally 2026-12-21), so they gate publish here.
//   3. world-redirects.mjs then runs alone: it is the one step that
//      mutates dist (regenerates dist/_redirects).
//   4. check-filecount.mjs runs after it, on the final dist, exactly as
//      before — the file count it asserts is the deployable count.
//   5. indexnow-ping.mjs runs last, and only when everything before it
//      passed, so a failed build never pings an undeployable sitemap.
//
// Failure semantics are stricter than the old `&&` chain, never weaker:
// the old chain stopped at the first failing guard; this runner lets the
// whole parallel pool finish (so one build log shows every failure, not
// just the first), then fails the build naming each failed guard, and
// does not run world-redirects, check-filecount, or indexnow at all.
//
// Concurrency: POSTBUILD_CONCURRENCY overrides the default of 4 (clamped
// to 1..8). Four balances the I/O-bound dist scans against memory — each
// guard walks ~20k files — on the Pages build machine; raise it only
// with a measured build log showing headroom.
//
// Each guard's output is buffered and printed as one labelled block with
// its duration and exit code, so parallel execution never interleaves
// lines from different guards in the build log.
import { spawn } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const WEB = join(dirname(fileURLToPath(import.meta.url)), "..");

// Longest-first order (speed, 2027-01-02): the pool below starts
// guards in list order, so the dist-scanning guards that dominate
// wall time (check-a11y alone was 458s of 462s on the apex build
// that exceeded the Pages time limit) must start first, not wait
// behind quick source-level guards. Same guards, same arguments;
// only start order changes. Report order was already completion
// order, so no output contract changes.
const PARALLEL_GUARDS = [
  "check-a11y.mjs",
  "check-links.mjs",
  "check-pages.mjs",
  "check-schema.mjs",
  "check-card-domain.mjs",
  "check-administered.mjs",
  "check-ka-staged-noindex.mjs",
  "check-visibility-surfaces.mjs",
  "check-duplicate-similarity.mjs",
  "check-fallback.mjs",
  // Synthetic contract test for check-schema Dataset distribution
  // (list vs single form); self-contained, no dist reads. Wired here
  // because the closure below counts every check-*.mjs on disk —
  // unwired, it blocked the 2026-12-24 apex publish build.
  "check-schema-distribution.test.mjs",
  "check-copy-truth.mjs",
  // Synthetic sitemap-count contract for the ka census above (index
  // chunk <loc>s vs page <loc>s); self-contained, builds its own
  // synthetic dist. Wired here because the closure below counts every
  // check-*.mjs on disk — unwired, it blocked the 2026-12-25 world
  // publish build from main 115b532c.
  "check-ka-staged-noindex.test.mjs",
  // Source-level guards wired into the publish gate 2026-12-21 (above).
  "check-seo.mjs",
  "check-wiring.mjs",
  "check-csp-inline.mjs",
  "check-spec-ar.mjs",
  // Source-level guards wired 2026-12-25: 404 i18n extraction (was the
  // unwired 404-i18n.test.mjs, renamed so the closure below counts it)
  // and costs meta-description lengthening. No dist reads.
  "check-404-i18n.mjs",
  "check-costs-meta.mjs",
  // Source-level design/UI-UX contract (audit post-#956): anchor offset,
  // iOS input-zoom floor, dark skeleton, V3 shape pins. No dist reads.
  "check-design-uiux.mjs",
];

// Guard-wiring closure: every scripts/check-*.mjs must be accounted for
// by exactly one gate — this runner (pool above + check-filecount below),
// the pre-build chain in package.json's build script (parsed live, so
// removing a guard there without re-homing it fails here), or the named
// exclusions below. This is the defect class that left check-editorial
// unwired until 2026-12-21 and the four guards above manual-only: a new
// guard file that nobody wires in must fail the publish build, not sit
// silently unused. Exclusions are deliberate and reasoned, not defaults:
//   - check-retail / check-costs / check-datasets run in CI validate.yml
//     on every PR (data gates; costs also fetches live FX).
//   - check-cities fetches a live FX endpoint; publish must not depend
//     on a third-party endpoint being up. It stays in `npm run check`.
//   - check-kw2 is the keyword lane's corpus guard; coupling every
//     publish to the keyword corpus is that lane's call, not this
//     runner's. It stays in `npm run check` until the lane wires it.
// check-icons.py is not a check-*.mjs and runs in CI validate.yml.
const WIRING_EXCLUSIONS = new Set([
  "check-retail.mjs",
  "check-costs.mjs",
  "check-datasets.mjs",
  "check-cities.mjs",
  "check-kw2.mjs",
]);

function assertGuardWiringClosure() {
  const onDisk = readdirSync(join(WEB, "scripts"))
    .filter((n) => /^check-.*\.mjs$/.test(n))
    .sort();
  const buildScript = JSON.parse(readFileSync(join(WEB, "package.json"), "utf8"))
    .scripts.build;
  const preBuild = new Set(buildScript.match(/check-[a-z0-9-]+\.mjs/g) ?? []);
  const accounted = new Set([
    ...PARALLEL_GUARDS,
    "check-filecount.mjs",
    ...preBuild,
    ...WIRING_EXCLUSIONS,
  ]);
  const unwired = onDisk.filter((n) => !accounted.has(n));
  const missing = [...accounted].filter((n) => !onDisk.includes(n));
  if (unwired.length > 0 || missing.length > 0) {
    if (unwired.length > 0) {
      console.error(
        `post-build guards FAILED: unwired guard(s) ${unwired.join(", ")} — ` +
          "wire each into this runner or package.json's build script, or " +
          "add it to WIRING_EXCLUSIONS with a reason.",
      );
    }
    if (missing.length > 0) {
      console.error(
        `post-build guards FAILED: wired guard(s) missing on disk: ${missing.join(", ")}`,
      );
    }
    process.exit(1);
  }
  console.log(
    `guard wiring closure: ${onDisk.length} check-*.mjs accounted for ` +
      `(${PARALLEL_GUARDS.length + 1} here, ${preBuild.size} pre-build, ` +
      `${WIRING_EXCLUSIONS.size} named exclusions)`,
  );
}

const parsed = Number.parseInt(process.env.POSTBUILD_CONCURRENCY ?? "", 10);
const LIMIT = Number.isFinite(parsed) ? Math.min(8, Math.max(1, parsed)) : 4;

function runGuard(name) {
  return new Promise((resolve) => {
    const started = Date.now();
    const child = spawn(process.execPath, [join(WEB, "scripts", name)], {
      cwd: WEB,
      env: process.env,
    });
    let output = "";
    child.stdout.on("data", (chunk) => { output += chunk; });
    child.stderr.on("data", (chunk) => { output += chunk; });
    child.on("error", (err) => {
      resolve({ name, code: 1, output: output + `\nfailed to start: ${err.message}\n`, ms: Date.now() - started });
    });
    child.on("close", (code, signal) => {
      resolve({
        name,
        code: code ?? 1,
        output: signal ? output + `\nkilled by signal ${signal}\n` : output,
        ms: Date.now() - started,
      });
    });
  });
}

function report(result) {
  const seconds = (result.ms / 1000).toFixed(1);
  const status = result.code === 0 ? "ok" : `FAILED (exit ${result.code})`;
  console.log(`\n── ${result.name} — ${status} in ${seconds}s ──`);
  if (result.output.trim()) console.log(result.output.trimEnd());
}

async function runPool(names, limit) {
  const results = new Array(names.length);
  let next = 0;
  async function worker() {
    while (next < names.length) {
      const index = next++;
      results[index] = await runGuard(names[index]);
      report(results[index]);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, names.length) }, worker));
  return results;
}

const startedAll = Date.now();
assertGuardWiringClosure();
console.log(`post-build guards: ${PARALLEL_GUARDS.length} read-only guards, concurrency ${LIMIT}`);

const parallel = await runPool(PARALLEL_GUARDS, LIMIT);
const failed = parallel.filter((r) => r.code !== 0);
if (failed.length > 0) {
  console.error(`\npost-build guards FAILED: ${failed.map((r) => r.name).join(", ")}`);
  console.error("world-redirects, check-filecount and indexnow were not run.");
  process.exit(1);
}

// The one dist-mutating step, alone, after every read-only guard passed.
const redirects = await runGuard("world-redirects.mjs");
report(redirects);
if (redirects.code !== 0) {
  console.error("\npost-build guards FAILED: world-redirects.mjs");
  process.exit(1);
}

// Final file count on the final dist, before any IndexNow ping.
const filecount = await runGuard("check-filecount.mjs");
report(filecount);
if (filecount.code !== 0) {
  console.error("\npost-build guards FAILED: check-filecount.mjs (indexnow not run)");
  process.exit(1);
}

// Last, only on a fully green build.
const indexnow = await runGuard("indexnow-ping.mjs");
report(indexnow);
if (indexnow.code !== 0) {
  console.error("\npost-build guards FAILED: indexnow-ping.mjs");
  process.exit(1);
}

console.log(`\npost-build guards: all passed in ${((Date.now() - startedAll) / 1000).toFixed(1)}s`);
