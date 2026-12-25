// Monthly DB-operation accounting for the batched write layer.
// Run: node tools/write-ops-model.mjs
//
// Declared assumptions (official limits read 2026-12-25, README-AR.md §1):
//  - Prisma Free: 200,000 operations/month; one SQL statement = one op,
//    explicit BEGIN/COMMIT each count; no overage billing (stops at cap).
//  - One batch = one statement (src/write-sql.js) in autocommit.
//  - A retry that reached the database counts as another statement; the
//    model counts every retry conservatively, including lost responses.
//  - Empty minutes send nothing and cost 0; the ceiling below assumes a
//    non-empty batch every flush interval, 24/7.
//  - Month = 30 days (43,200 minutes); 31-day figures shown separately.

export const PRISMA_FREE_OPS = 200_000;
export const ASSETS = 157;

export function monthlyOps({
  flushEveryMin = 1,
  statementsPerBatch = 1,
  retryRate = 0, // fraction of batches needing one extra statement
  partialRate = 0, // fraction needing one extra subset-retry statement
  days = 30,
} = {}) {
  const batches = Math.floor((days * 24 * 60) / flushEveryMin);
  const ops = Math.round(batches * statementsPerBatch * (1 + retryRate + partialRate));
  return {
    flushEveryMin, statementsPerBatch, retryRate, partialRate, days,
    batchesPerMonth: batches,
    opsPerMonth: ops,
    pctOfFree: +(ops / PRISMA_FREE_OPS * 100).toFixed(1),
    headroomOps: PRISMA_FREE_OPS - ops,
    fitsFree: ops <= PRISMA_FREE_OPS,
  };
}

export function writeOpsScenarios() {
  return {
    perAssetPerMinute: {
      opsPerMonth: ASSETS * 43_200, // 6,782,400
      pctOfFree: +(ASSETS * 43_200 / PRISMA_FREE_OPS * 100).toFixed(1),
      fitsFree: false,
    },
    batched1min: monthlyOps(),
    batched1min31days: monthlyOps({ days: 31 }),
    batched1minWithRetries: monthlyOps({ retryRate: 0.02, partialRate: 0.005 }),
    batched1minExplicitTxn: monthlyOps({ statementsPerBatch: 3 }), // BEGIN+stmt+COMMIT
    batched1minSeparateIdempotencyCheck: monthlyOps({ statementsPerBatch: 2 }),
    batched2min: monthlyOps({ flushEveryMin: 2 }),
    batched5min: monthlyOps({ flushEveryMin: 5 }),
    batched15min: monthlyOps({ flushEveryMin: 15 }),
    // Live DB touches measured 2026-12-25: 99/hour (README-AR.md §2).
    // Shown as a scenario only: those touches may already include the
    // current backend's writes, so adding them to the batch count can
    // double-count. Either way the sum stays inside Free.
    liveTouchesPerMonth: 99 * 24 * 30, // 71,280
    batchedPlusLiveTouches: monthlyOps().opsPerMonth + 99 * 24 * 30, // 114,480
    // History growth if every asset ticks every minute:
    tickRowsPerMonth: ASSETS * 43_200, // 6,782,400 rows
    // Declared estimate: ~100 bytes/row incl. primary-key index.
    tickStorageMBPerMonthAt100B: +(ASSETS * 43_200 * 100 / 1e6).toFixed(0), // ~678MB
    prismaFreeStorageGB: 2,
  };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  for (const [name, v] of Object.entries(writeOpsScenarios())) console.log(name, v);
}
