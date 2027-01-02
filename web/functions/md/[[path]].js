// Markdown twins for AI fetchers (Phase 2 slice B, audit 08 §5.6).
// /md/ar/eg/gold/ serves a markdown rendering of /ar/eg/gold/ — title,
// direct-answer capsule, headings and tables — converted at the edge
// from the static asset, so it costs ZERO dist files against the
// 20,000-file Pages budget (margin was ~190 files; static .md twins
// for asset×country×language would need thousands). Only /md/*
// requests invoke this function; the visitor path is untouched.
// Twins are noindex (duplicate of the canonical HTML) but fully
// readable by AI/search fetchers, with a canonical Link header.
const ENT = { amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'", apos: "'", nbsp: " " };
export const decodeEntities = (s) =>
  String(s).replace(/&(#x?[0-9a-fA-F]+|[a-zA-Z]+);/g, (m, e) => {
    if (ENT[e] != null) return ENT[e];
    if (e[0] === "#") {
      const n = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      // Bounded like news.js/edge-fresh.js: an out-of-range entity in a
      // page (&#999999999;) threw RangeError and 500'd the whole twin.
      return Number.isInteger(n) && n > 0 && n <= 0x10ffff && !(n >= 0xd800 && n <= 0xdfff)
        ? String.fromCodePoint(n) : m;
    }
    return m;
  });
const textOf = (html) =>
  decodeEntities(String(html).replace(/<script[\s\S]*?<\/script>/gi, " ").replace(/<style[\s\S]*?<\/style>/gi, " ").replace(/<[^>]+>/g, " "))
    .replace(/\s+/g, " ").trim();

export function htmlToMarkdown(html, pageUrl) {
  const src = String(html).replace(/<script[\s\S]*?<\/script>/gi, " ").replace(/<style[\s\S]*?<\/style>/gi, " ");
  const title = textOf((src.match(/<title>([\s\S]*?)<\/title>/i) || [])[1] || "");
  const desc = decodeEntities(((src.match(/<meta[^>]+name="description"[^>]+content="([^"]*)"/i) || [])[1] || ""));
  const answer = textOf((src.match(/<p[^>]+id="direct-answer"[^>]*>([\s\S]*?)<\/p>/i) || [])[1] || "");
  const out = [];
  if (title) out.push(`# ${title}`, "");
  if (desc) out.push(desc, "");
  if (answer) out.push("## Direct answer", "", answer, "");
  // Headings + tables in document order, capped so a twin stays a
  // citable summary, not a 200KB dump.
  const blockRe = /<h([23])[^>]*>([\s\S]*?)<\/h\1>|<table[^>]*>([\s\S]*?)<\/table>/gi;
  let m, blocks = 0;
  while ((m = blockRe.exec(src)) && blocks < 24) {
    if (m[2] != null) {
      const h = textOf(m[2]);
      if (h && h !== title) { out.push(`${"#".repeat(Number(m[1]))} ${h}`, ""); blocks++; }
    } else if (m[3] != null) {
      const rows = [...m[3].matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)]
        .map((r) => [...r[1].matchAll(/<t[hd][^>]*>([\s\S]*?)<\/t[hd]>/gi)].map((c) => textOf(c[1]).replace(/\|/g, "/")))
        .filter((r) => r.length && r.some(Boolean))
        .slice(0, 30);
      if (rows.length) {
        const w = Math.max(...rows.map((r) => r.length));
        const pad = (r) => `| ${Array.from({ length: w }, (_, i) => r[i] || "").join(" | ")} |`;
        out.push(pad(rows[0]), `| ${Array.from({ length: w }, () => "---").join(" | ")} |`, ...rows.slice(1).map(pad), "");
        blocks++;
      }
    }
  }
  out.push("---", `Source: Radar Price database. Canonical page: ${pageUrl}`, "Prices are indicative and may be delayed; see the canonical page for the live price and update time.", "");
  return out.join("\n");
}

export async function onRequestGet(context) {
  const url = new URL(context.request.url);
  const inner = url.pathname.replace(/^\/md(?=\/|$)/, "") || "/";
  // Only page-like paths: no traversal, no asset extensions, bounded depth.
  if (!/^\/[a-zA-Z0-9\-_/]*$/.test(inner) || inner.includes("..") || inner.split("/").length > 8)
    return new Response("# Not found\n", { status: 404, headers: { "content-type": "text/markdown; charset=utf-8" } });
  const pagePath = inner.endsWith("/") ? inner : inner + "/";
  const assetUrl = new URL(pagePath, url.origin);
  const res = context.env?.ASSETS ? await context.env.ASSETS.fetch(assetUrl) : await fetch(assetUrl);
  if (!res.ok)
    return new Response("# Not found\n", { status: 404, headers: { "content-type": "text/markdown; charset=utf-8", "x-robots-tag": "noindex" } });
  const html = await res.text();
  const canonical = (html.match(/<link[^>]+rel="canonical"[^>]+href="([^"]+)"/i) || [])[1] || assetUrl.href;
  return new Response(htmlToMarkdown(html, canonical), {
    headers: {
      "content-type": "text/markdown; charset=utf-8",
      "cache-control": "public, max-age=300, s-maxage=900",
      "x-robots-tag": "noindex",
      link: `<${canonical}>; rel="canonical"`,
    },
  });
}
