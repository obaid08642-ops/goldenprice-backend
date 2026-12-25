// Notification settings contract: defaults must never spam a device that
// never chose, explicit choices must win, quiet hours wrap midnight in
// device-local time, and unknown types never send.
import { normalizePrefs, inQuietHours, canSend } from "../notification-prefs.js";

let pass = 0, fail = 0;
const is = (name, got, want) => { if (JSON.stringify(got) === JSON.stringify(want)) pass++; else { fail++; console.log(`FAIL ${name}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`); } };

// Legacy native token (registered by the old auto-prompt, no choice stored)
is("legacy native defaults off", normalizePrefs(null).enabled, false);
is("legacy native news off", canSend(null, "news"), false);
is("legacy native daily off", canSend(undefined, "daily"), false);
is("legacy native alerts off", canSend({}, "alerts"), false);

// Legacy web subscription (exists only via explicit alert/digest action)
is("legacy web alerts on", canSend(null, "alerts", { legacyWebSubscription: true }), true);
is("legacy web news still off", canSend(null, "news", { legacyWebSubscription: true }), false);
is("legacy web daily off until chosen", canSend(null, "daily", { legacyWebSubscription: true }), false);

// Explicit choice wins over every default
const on = { enabled: true, types: { alerts: true, daily: true, news: false } };
is("chosen alerts send", canSend(on, "alerts"), true);
is("chosen daily sends", canSend(on, "daily"), true);
is("unchosen news does not", canSend(on, "news"), false);
is("master off blocks all", canSend({ ...on, enabled: false, types: { alerts: true, daily: true, news: true } }, "news"), false);
is("explicit off beats legacy web", canSend({ enabled: false }, "alerts", { legacyWebSubscription: true }), false);
is("unknown type never sends", canSend({ enabled: true, types: { alerts: true, daily: true, news: true } }, "promo"), false);

// Quiet hours 22:00-07:00 in Riyadh (+180): 20:30 UTC = 23:30 local (quiet),
// 05:00 UTC = 08:00 local (not quiet), 19:00 UTC = 22:00 local (start incl.),
// 04:00 UTC = 07:00 local (end excl.).
const quiet = { enabled: true, types: { alerts: true, daily: true, news: true }, quiet: { enabled: true, start: "22:00", end: "07:00" }, tzOffsetMinutes: 180 };
is("quiet late evening local", inQuietHours(quiet, new Date("2026-12-25T20:30:00Z")), true);
is("quiet after midnight local", inQuietHours(quiet, new Date("2026-12-25T22:30:00Z")), true);
is("not quiet morning local", inQuietHours(quiet, new Date("2026-12-25T05:00:00Z")), false);
is("quiet start inclusive", inQuietHours(quiet, new Date("2026-12-25T19:00:00Z")), true);
is("quiet end exclusive", inQuietHours(quiet, new Date("2026-12-25T04:00:00Z")), false);
is("canSend blocked in quiet", canSend(quiet, "alerts", { date: new Date("2026-12-25T20:30:00Z") }), false);
is("canSend allowed after quiet", canSend(quiet, "alerts", { date: new Date("2026-12-25T05:00:00Z") }), true);
// Same-day window and disabled/equal windows
const lunch = { quiet: { enabled: true, start: "13:00", end: "14:00" }, tzOffsetMinutes: 0 };
is("same-day quiet inside", inQuietHours(lunch, new Date("2026-12-25T13:30:00Z")), true);
is("same-day quiet outside", inQuietHours(lunch, new Date("2026-12-25T14:00:00Z")), false);
is("equal start/end is not quiet", inQuietHours({ quiet: { enabled: true, start: "22:00", end: "22:00" } }, new Date("2026-12-25T22:00:00Z")), false);
is("bad quiet times fall back, disabled stays off", inQuietHours({ quiet: { enabled: false, start: "99:99", end: "x" } }, new Date("2026-12-25T23:00:00Z")), false);

// Favorites: deduped, upper-cased, capped, filtered to known symbols
const fav = normalizePrefs({ favorites: ["gold", "GOLD", "BTC", "no such", "XXXX"] }, { validSyms: new Set(["GOLD", "BTC"]) });
is("favorites normalized", fav.favorites, ["GOLD", "BTC"]);
is("tz clamped", normalizePrefs({ tzOffsetMinutes: 99999 }).tzOffsetMinutes, 840);
is("garbage prefs are safe", normalizePrefs("junk").enabled, false);

console.log(`${pass}/${pass + fail}`);
process.exit(fail ? 1 : 0);
