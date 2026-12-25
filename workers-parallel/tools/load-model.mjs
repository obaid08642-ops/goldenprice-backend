// Load/cost model with declared assumptions — run: node tools/load-model.mjs
// Official limits checked 2026-12-25 (sources in README-AR.md):
//  Workers Free 100k req/day, 10ms CPU, 50 subrequests; Paid $5/mo incl.
//  10M req + 30M CPU-ms, then $0.30/M req, $0.02/M CPU-ms, egress free.
//  KV Free 100k reads/day, 1k writes/day; Paid 10M reads, 1M writes incl.
//  Render Hobby $0 + compute (512MB $7, 1CPU/2GB $25), 5GB egress incl.,
//  then $0.15/GB, free web service sleeps after 15min idle (~1min wake).
//  Prisma Free 200k operations/mo (1 SQL statement = 1 op, BEGIN/COMMIT
//  count), 2GB, no daily backups, 12h PITR; Starter $10 = 1M ops/10GB.
const MIN_MONTH = 60 * 24 * 30; // 43,200
const ASSETS = 157;

export function updateLoad() {
  return {
    perAssetPerMinuteOps: ASSETS * MIN_MONTH, // 6,782,400 — 33.9x Prisma Free
    batchedPerMinuteOps: MIN_MONTH, // 43,200 — 21.6% of Prisma Free
    prismaFreeOps: 200_000,
    liveDbTouchesPerHour: 99, // /api/health 2026-12-25 14:22 UTC
    liveDbTouchesPerMonth: 99 * 24 * 30, // 71,280 if sustained = 35.6% Free
    cronWarmOriginFetchesPerMonth: 3 * MIN_MONTH, // 129,600, one colo
    kvWritesIfSnapshotPerMinute: MIN_MONTH, // 43,200/mo = 1,440/day > KV Free 1,000/day
  };
}

export function publicApiScenario(reqPerDay, { payloadKB = 5, cpuMs = 2, cacheHitRatio = 0.9 } = {}) {
  const reqMonth = reqPerDay * 30;
  const workersPaid = 5 + Math.max(0, reqMonth - 10e6) / 1e6 * 0.30
    + Math.max(0, reqMonth * cpuMs - 30e6) / 1e6 * 0.02;
  const egressGB = reqMonth * payloadKB / 1e6;
  const renderEgressCost = Math.max(0, egressGB - 5) * 0.15;
  const originReqMonth = reqMonth * (1 - cacheHitRatio);
  return {
    reqPerDay, reqMonth,
    workersFreeOk: reqPerDay <= 100_000,
    workersPaidUSD: +workersPaid.toFixed(2),
    egressGB: +egressGB.toFixed(1),
    renderEgressOverageUSD: +renderEgressCost.toFixed(2),
    originReqMonthAtHitRatio: Math.round(originReqMonth),
    prismaOpsIfEveryReqHitsDb: reqMonth,
    prismaOpsIfCachedLayer: Math.round(originReqMonth),
  };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  console.log("update load", updateLoad());
  for (const d of [10_000, 100_000, 1_000_000, 10_000_000]) {
    console.log(publicApiScenario(d));
  }
}
