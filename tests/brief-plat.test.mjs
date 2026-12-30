// Guard: the brief headline list must use real catalog symbols.
// "PLAT" matched nothing in bySym (the catalog sym is "PLATINUM"), so
// platinum silently vanished from both daily and weekly brief levels.
import { buildBrief, buildWeeklyBrief } from "../brief.js";

let fails = 0;
const check = (name, ok) => { console.log(`${ok ? "ok" : "FAIL"} ${name}`); if (!ok) fails++; };

const SYMS = ["GOLD", "SILVER", "PLATINUM", "COPPER", "BRENT", "WTI", "BTC", "ETH"];
const catalog = SYMS.map((sym) => ({ sym, name: sym, kind: "precious" }));
const bySym = Object.fromEntries(catalog.map((c) => [c.sym, c]));
// Consecutive closes: a 7-day gap is not a daily change (Phase 1).
const rows = [
  { date: "2026-12-22", value: 100 },
  { date: "2026-12-23", value: 110 },
];
const deps = {
  getOverview: async () => ({ updated: "2026-12-23T00:00:00Z", items: {} }),
  dailyHistory: async () => rows,
  catalog,
  bySym,
};

const daily = await buildBrief(deps);
check("daily levels carry all 8 headline assets", daily.levels.length === 8);
check("daily levels include PLATINUM", daily.levels.some((l) => l.sym === "PLATINUM"));
check("daily levels carry no PLAT ghost", !daily.levels.some((l) => l.sym === "PLAT"));
const plat = daily.levels.find((l) => l.sym === "PLATINUM");
check("platinum daily change computed", plat?.changePct === 10 && plat?.price === 110);

const weekly = await buildWeeklyBrief(deps);
check("weekly levels carry all 8 headline assets", weekly.levels.length === 8);
check("weekly levels include PLATINUM", weekly.levels.some((l) => l.sym === "PLATINUM"));
check("weekly levels carry no PLAT ghost", !weekly.levels.some((l) => l.sym === "PLAT"));

console.log(fails ? `brief-plat ${fails} FAIL` : "brief-plat OK");
process.exit(fails ? 1 : 0);
