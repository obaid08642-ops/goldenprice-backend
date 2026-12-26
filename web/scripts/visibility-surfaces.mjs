// Pure checks for the public visibility surfaces (llms.txt, robots.txt,
// PWA manifest) that no existing guard covers end-to-end. Each function
// takes the rendered text/object plus the host it was rendered for and
// returns a list of problem strings (empty = clean). Wired into the
// publish build by check-visibility-surfaces.mjs (run-postbuild-guards),
// and unit-tested in tests/app-visibility-surfaces.test.mjs.
//
// Rules pinned here (observed failure classes, 2026-12-23/25, reconciled
// with the live surfaces 2026-12-26 before wiring — the first draft of
// these rules would have failed the real llms.txt):
// 1. llms.txt must not link a staged-noindex page: while ka is staged,
//    /ka/{cc != ge}/... (cities excepted) is noindex and out of
//    hreflang/sitemaps, so an AI crawler must not be pointed at it.
//    /ka/ge/... is indexable and linked deliberately (GE's main
//    language), as are /ka/p/... global pages.
// 2. llms.txt links stay on the two production hosts, plus the one
//    documented api.radarprice.org/mcp endpoint. Cross-host deep links
//    between the sister hosts are DELIBERATE (canonical host per
//    language, llms.txt.ts 0655) and are not flagged.
// 3. robots.txt must name a sitemap on its own host.
// 4. Manifest shortcuts must be same-host paths (a cross-host shortcut
//    leaves the installed app's scope) and related_applications must
//    name the real Play package, matching assetlinks/appId.

const HOSTS = { main: "radarprice.org", world: "world.radarprice.org" };
export const APP_PACKAGE = "com.radarprice.app";

export function checkLlms(text, host, stagedLangs = ["ka"]) {
  const problems = [];
  if (!HOSTS[host]) return [`unknown host ${host}`];
  const urls = String(text).match(/https:\/\/[^\s)"']+/g) || [];
  for (const raw of urls) {
    let u;
    try { u = new URL(raw.replace(/[.,;]+$/, "")); } catch { problems.push(`unparseable url ${raw}`); continue; }
    if (u.hostname === "api.radarprice.org") {
      if (u.pathname !== "/mcp") problems.push(`undocumented api host path in llms.txt: ${raw}`);
      continue;
    }
    if (u.hostname !== HOSTS.main && u.hostname !== HOSTS.world) {
      problems.push(`foreign host in llms.txt: ${raw}`);
      continue;
    }
    const seg = u.pathname.split("/").filter(Boolean);
    const lang = seg[0];
    if (stagedLangs.includes(lang)) {
      // ka staging is per-country (paths.ts isStagedNoindex): Georgia
      // and city pages stay indexable; every other ka country page is
      // staged-noindex and must not be linked. Other staged languages
      // (none today) are staged wholesale.
      const staged = lang === "ka"
        ? /^[a-z]{2}$/.test(seg[1] || "") && seg[1] !== "ge" && seg[2] !== "cities"
        : true;
      if (staged) problems.push(`staged-noindex page linked from llms.txt: ${raw}`);
    }
  }
  return problems;
}

export function checkRobots(text, host) {
  const problems = [];
  const own = HOSTS[host];
  if (!own) return [`unknown host ${host}`];
  const sitemaps = [...String(text).matchAll(/^Sitemap:\s*(\S+)\s*$/gim)].map((m) => m[1]);
  if (!sitemaps.length) problems.push("robots.txt names no sitemap");
  for (const s of sitemaps) {
    let u;
    try { u = new URL(s); } catch { problems.push(`unparseable sitemap ${s}`); continue; }
    if (u.protocol !== "https:" || u.hostname !== own) {
      problems.push(`sitemap not on own https host: ${s}`);
    }
  }
  return problems;
}

export function checkManifest(manifest) {
  const problems = [];
  const m = manifest && typeof manifest === "object" ? manifest : {};
  for (const s of Array.isArray(m.shortcuts) ? m.shortcuts : []) {
    if (typeof s?.url !== "string" || !s.url.startsWith("/") || s.url.startsWith("//")) {
      problems.push(`manifest shortcut leaves app scope: ${s?.url}`);
    }
  }
  for (const app of Array.isArray(m.related_applications) ? m.related_applications : []) {
    if (app?.platform === "play" && app.id !== APP_PACKAGE) {
      problems.push(`manifest Play package mismatch: ${app.id}`);
    }
  }
  if (m.scope && m.start_url && !String(m.start_url).startsWith(String(m.scope))) {
    problems.push(`manifest start_url ${m.start_url} outside scope ${m.scope}`);
  }
  return problems;
}
