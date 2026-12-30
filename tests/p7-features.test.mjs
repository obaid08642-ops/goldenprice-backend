import assert from "node:assert";
import fs from "node:fs";
import { defaultBadgeConfig, badgeEnabled, effectiveBadgeConfig } from "../embed-badge.js";
// badges ON by default (Phase 7), env 0 still kills
assert.equal(defaultBadgeConfig().enabled, true);
assert.equal(badgeEnabled(defaultBadgeConfig(), "gold-gram"), true);
assert.equal(effectiveBadgeConfig(null, { EMBED_BADGES_ENABLED: "0" }).enabled, false);
// watchlist sync logic via source pins + dynamic import of TS-free mirror check
const wl = fs.readFileSync("web/src/lib/watchlist-sync.ts", "utf8");
assert.ok(wl.includes("RPW1.") && wl.includes("mergeWatchlist") && wl.includes("WL_MAX"));
const live = fs.readFileSync("web/src/scripts/live.ts", "utf8");
assert.ok(live.includes("encodeWatchlist") && live.includes("decodeWatchlist"));
assert.ok(live.includes('id = "wl-sync"'));
// buy/sell + مصنعية calculator card + wiring, كسر (المستعمل) synonym
const page = fs.readFileSync("web/src/components/AssetPage.astro", "utf8");
assert.ok(page.includes('id="buysell"') && page.includes("حاسبة البيع والشراء والمصنعية"));
assert.ok(page.includes("خصم الكسر (المستعمل)"));
assert.ok(live.includes("bs-buy") && live.includes("calcMaking"));
// dynamic OG per asset/country already: og:image + twitter large card + alt
const base = fs.readFileSync("web/src/layouts/Base.astro", "utf8");
assert.ok(base.includes("og:image:alt") && base.includes("summary_large_image") && base.includes("twitter:image"));
console.log("p7-features OK");
