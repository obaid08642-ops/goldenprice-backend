import test from "node:test"; import assert from "node:assert"; import fs from "node:fs";
// Phase 11 freshness. The weighted deploy window lives in
// .github/workflows/rebuild.yml, which cannot cross the GitHub App text
// channel used for PRs (see docs/freshness-build-cadence.md). So exactly
// two states are valid, and anything else fails:
//   (a) owner applied docs/ops/rebuild-weighted-window.patch:
//       workflow has WINDOW_MIN=90 (peak) and WINDOW_MIN=240 (off-peak);
//   (b) patch not yet applied: workflow still has the old flat
//       WINDOW_MIN=150 AND the applyable owner patch in docs/ops/
//       contains the full weighted logic.
// State (b) is NOT "weighted window live" — it only proves the change is
// ready to apply in one step (`git apply docs/ops/rebuild-weighted-window.patch`).
test("snapshot age header + weighted window", () => {
  const mw = fs.readFileSync("web/functions/_middleware.js", "utf8");
  assert.match(mw, /x-snapshot-age-sec/);
  const doc = fs.readFileSync("docs/freshness-build-cadence.md", "utf8");
  assert.match(doc, /421/); assert.match(doc, /500/);
  const wf = fs.readFileSync(".github/workflows/rebuild.yml", "utf8");
  const weighted = /WINDOW_MIN=90/.test(wf) && /WINDOW_MIN=240/.test(wf);
  if (weighted) {
    assert.doesNotMatch(wf, /WINDOW_MIN=150/);
  } else {
    assert.match(wf, /WINDOW_MIN=150/, "workflow is neither weighted nor the known flat-150 state");
    const patch = fs.readFileSync("docs/ops/rebuild-weighted-window.patch", "utf8");
    assert.match(patch, /WINDOW_MIN=90/);
    assert.match(patch, /WINDOW_MIN=240/);
    assert.match(patch, /\$HOUR" -ge 8.*\$HOUR" -lt 17/s, "patch must gate 90m on peak ET hours");
    assert.match(doc, /rebuild-weighted-window\.patch/, "doc must point owner at the patch");
  }
});
