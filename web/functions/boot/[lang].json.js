// Edge boot slicer (2027-01-01, apex file cap): dist ships ONE
// /boot/all.json (lang -> payload map, src/pages/boot/[lang].json.ts)
// instead of one file per language, freeing 48 dist files per build.
// This function serves the unchanged client URL /boot/<lang>.json by
// slicing that asset. Responses carry the same cache headers the static
// files had; the all.json asset fetch is edge-cached by Pages, and a
// zone cache rule for /boot/* can keep repeat hits off the function
// budget entirely. Unknown languages 404 exactly as before.
export async function onRequest(context) {
  const { request, env, params } = context;
  if (request.method !== "GET" && request.method !== "HEAD") {
    return new Response("method not allowed", { status: 405, headers: { allow: "GET, HEAD" } });
  }
  const lang = String(params?.lang ?? "");
  if (!/^[a-z][a-z-]*$/.test(lang) || lang === "all") {
    return new Response("not found", { status: 404 });
  }
  const assetUrl = new URL("/boot/all.json", request.url);
  const res = env?.ASSETS ? await env.ASSETS.fetch(assetUrl) : await fetch(assetUrl);
  if (!res.ok) return new Response("boot unavailable", { status: 502 });
  let all;
  try { all = await res.json(); } catch { return new Response("boot unavailable", { status: 502 }); }
  // Own-property only: "constructor" passes the lang regex and would
  // otherwise read the inherited Object constructor off the parsed map,
  // returning a 200 with an empty body instead of the 404 above.
  const payload = all && typeof all === "object" && Object.hasOwn(all, lang) ? all[lang] : null;
  if (!payload || typeof payload !== "object") return new Response("not found", { status: 404 });
  return new Response(request.method === "HEAD" ? null : JSON.stringify(payload), {
    headers: {
      "content-type": "application/json",
      "cache-control": "public, max-age=3600, s-maxage=3600, stale-while-revalidate=86400",
    },
  });
}
