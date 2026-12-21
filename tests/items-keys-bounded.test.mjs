// Slice 106: the item VALUES were sanitized field by field (0400 dates,
// 0505 prices, 0515 stats, 0525 change/spark, 0720 stamps, 0930 spark
// length) but the item KEY COUNT never was. Every sanitizer iterated
// Object.values(items) over however many keys a malformed/compromised
// overview payload shipped, and the live poll's delta merge
// ({...data.items, ...delta} in live.ts) only ever ADDS keys, so junk
// accumulated for the whole session: each 15-20 s poll re-ran all five
// sanitizers plus the changed-check over the ever-growing table. The
// backend contract is exactly the catalog symbols (server.js builds
// items from CATALOG) and every consumer looks items up by a catalog
// symbol only, so a non-catalog key can never be displayed — it is
// pure growth/contamination. sanitizeItemKeys must drop every
// non-catalog key (bound = catalog size, auto-growing with it), and
// each existing item sanitizer must apply it so both callers (getData
// at build, the live poll) are bounded without new call sites.
// Run: node tests/items-keys-bounded.test.mjs (also runs under node --test)
import { CATALOG } from "../catalog.js";
import {
  ITEM_KEYS_MAX, sanitizeItemKeys, sanitizeItemPrices, sanitizeItemStats,
  sanitizeItemChangeSpark, sanitizeItemDates, sanitizeItemStamps,
} from "../web/src/lib/api.ts";

let pass = 0, fail = 0;
const is = (name, got, want) => { if (got === want) { pass++; } else { fail++; console.log(`FAIL ${name}: got ${got}, want ${want}`); } };
const syms = CATALOG.map((c) => c.sym);
const item = () => ({ price: 10, changePct: 1, spark: [1, 2], hi52: 12, lo52: 8, perf: { d7: 1 }, t: Date.now(), athDay: "2026-01-01" });
const fullCatalog = () => Object.fromEntries(syms.map((s) => [s, item()]));

is("bound is exactly the catalog size", ITEM_KEYS_MAX, syms.length);
is("catalog sanity (>100 symbols)", syms.length > 100, true);

// --- the defect: 100k junk keys ahead of the real ones all survive ---
const huge = {};
for (let i = 0; i < 100_000; i++) huge["JUNK" + i] = item();
Object.assign(huge, fullCatalog());
huge.GOLD.price = 3788.2;
sanitizeItemKeys(huge);
is("100k junk + catalog -> catalog count only", Object.keys(huge).length, syms.length);
is("every catalog symbol kept", syms.every((s) => Object.hasOwn(huge, s)), true);
is("GOLD value untouched by pruning", huge.GOLD.price, 3788.2);
is("junk gone", Object.hasOwn(huge, "JUNK99999"), false);

// --- contamination shapes: prototype/script/case/space/long keys ---
const dirty = { ...fullCatalog(), ["__proto__"]: item(), constructor: item(), toString: item(), "</script><script>": item(), gold: item(), "GOLD ": item(), "": item(), ["X".repeat(5000)]: item() };
sanitizeItemKeys(dirty);
is("dirty shapes all dropped", Object.keys(dirty).length, syms.length);
is("no own constructor key", Object.hasOwn(dirty, "constructor"), false);
is("no own __proto__ key", Object.hasOwn(dirty, "__proto__"), false);

// --- contract shapes unchanged: full catalog and delta subset ---
const normal = fullCatalog();
sanitizeItemKeys(normal);
is("full-catalog payload unchanged (count)", Object.keys(normal).length, syms.length);
is("full-catalog payload unchanged (value)", normal.BTC.price, 10);
const delta = { BTC: item(), ETH: item() };
sanitizeItemKeys(delta);
is("delta subset unchanged", Object.keys(delta).length, 2);

// --- every existing sanitizer bounds on its own (both callers covered) ---
for (const [name, fn] of [["prices", sanitizeItemPrices], ["stats", sanitizeItemStats], ["changeSpark", sanitizeItemChangeSpark], ["dates", sanitizeItemDates], ["stamps", sanitizeItemStamps]]) {
  const o = { ...fullCatalog(), JUNK1: item(), JUNK2: item() };
  fn(o);
  is(`sanitizeItem* (${name}) bounds keys`, Object.keys(o).length, syms.length);
}

// --- live delta-merge accumulation no longer grows the table ---
let items = fullCatalog();
for (let poll = 0; poll < 20; poll++) {
  const d = {}; for (let i = 0; i < 5_000; i++) d[`POLL${poll}JUNK${i}`] = item();
  d.BTC = { ...item(), price: 100 + poll };
  items = { ...items, ...Object.fromEntries(Object.entries(d).map(([k, v]) => [k, { ...items[k], ...v }])) };
  sanitizeItemPrices(items); sanitizeItemStats(items); sanitizeItemChangeSpark(items); sanitizeItemDates(items); sanitizeItemStamps(items);
}
is("20 junky delta polls -> still catalog count", Object.keys(items).length, syms.length);
is("real delta update still lands", items.BTC.price, 119);

// --- value rules still apply to kept items; idempotent; odd inputs ---
const bad = { GOLD: { price: -5 }, JUNK: { price: 5 } };
sanitizeItemPrices(bad);
is("kept item still value-sanitized", bad.GOLD.price, null);
is("junk item dropped, not sanitized-and-kept", Object.hasOwn(bad, "JUNK"), false);
sanitizeItemKeys(bad);
is("idempotent second run", Object.keys(bad).length, 1);
is("null passes through", sanitizeItemKeys(null), null);
is("undefined passes through", sanitizeItemKeys(undefined), undefined);
is("string passes through", sanitizeItemKeys("x"), "x");
const arr = [item(), item()];
sanitizeItemKeys(arr);
is("array input keeps no keys", Object.keys(arr).length, 0);

console.log(`\nitems-keys-bounded: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
