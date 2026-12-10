// Accessible-name gate (Phase 14 §14.4 follow-up): the SiteOne Run B
// census counted hundreds of unnamed icon controls and unlabelled inputs
// in the rendered site; the defects concentrated in a handful of shared
// templates and are fixed there. This gate keeps them fixed: it walks
// every built HTML page and fails when
//   - a <button> or an <a href> has no accessible name (no non-empty
//     aria-label / aria-labelledby, no text content — an <img alt>
//     inside counts as text — and no non-empty title fallback), or
//   - a focusable element (a[href], button, input, select, textarea, or
//     tabindex >= 0) sits inside an aria-hidden="true" subtree without
//     tabindex="-1" (the marquee ticker duplicate shipped exactly this:
//     aria-hidden links still in the tab order), or
//   - an <input>, <select> or <textarea> has no programmatic label
//     (no aria-label / aria-labelledby, no <label for> pointing at its
//     id, and no wrapping <label> with real text — a label containing
//     only "&nbsp;" is not a label; a placeholder is not a label).
// Exempt by construction: type="hidden" inputs and aria-hidden="true"
// honeypots (not interactive), and redirect stubs (no controls).
// Client-side JS re-renders the same shared templates (render.ts /
// live.ts), so the server-rendered census this gate checks is the same
// markup the browser ends up with. Usage (from web/):
//   node scripts/check-a11y.mjs [distDir]
import fs from "node:fs";
import path from "node:path";

const DIST = process.argv[2] || "dist";
if (!fs.existsSync(DIST)) { console.log(`check-a11y: no dist at ${DIST} — build first`); process.exit(1); }

const decode = (s) => s
  .replace(/&nbsp;|&#0*160;|&#x0*a0;/gi, " ")
  .replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
  .replace(/&quot;/g, '"').replace(/&#0*39;|&apos;/g, "'")
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n))
  .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)));
const attr = (tag, name) => {
  const m = tag.match(new RegExp(`\\b${name}\\s*=\\s*"([^"]*)"`, "i")) || tag.match(new RegExp(`\\b${name}\\s*=\\s*'([^']*)'`, "i"));
  return m ? decode(m[1]) : null;
};
const textOf = (html) => decode(
  html.replace(/<img\b[^>]*\balt\s*=\s*"([^"]*)"[^>]*>/gi, " $1 ")
      .replace(/<img\b[^>]*\balt\s*=\s*'([^']*)'[^>]*>/gi, " $1 ")
      .replace(/<[^>]+>/g, " ")
).replace(/\s+/g, " ").trim();

function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else if (e.name.endsWith(".html")) out.push(p);
  }
  return out;
}
const urlOf = (file) => {
  let rel = path.relative(DIST, file).split(path.sep).join("/");
  if (rel === "index.html") return "/";
  if (rel.endsWith("/index.html")) return "/" + rel.slice(0, -"index.html".length);
  return "/" + rel;
};

const failures = new Map(); // signature -> {count, example}
const fail = (sig, url) => {
  const cur = failures.get(sig) || { count: 0, example: url };
  cur.count++;
  failures.set(sig, cur);
};
const sigOf = (tag, attrs, kind) => {
  const id = attr(attrs, "id"), cls = attr(attrs, "class");
  return `${tag}${id ? "#" + id : cls ? "." + cls.split(/\s+/)[0] : ""} — ${kind}`;
};

let pages = 0, buttons = 0, links = 0, fields = 0;
for (const file of walk(DIST)) {
  const html = fs.readFileSync(file, "utf8");
  if (/http-equiv\s*=\s*"refresh"/i.test(html)) continue; // redirect stub
  pages++;
  const url = urlOf(file);

  // label associations for this page
  const labelFor = new Set();
  for (const m of html.matchAll(/<label\b[^>]*\bfor\s*=\s*"([^"]+)"/gi)) labelFor.add(m[1]);
  const labelSpans = [];
  for (const m of html.matchAll(/<label\b[^>]*>([\s\S]*?)<\/label>/gi)) labelSpans.push([m.index, m.index + m[0].length, m[1]]);
  const wrappingLabelText = (pos) => {
    for (const [a, b, inner] of labelSpans) {
      if (pos >= a && pos <= b) {
        // The label's OWN text only: strip the controls it wraps first,
        // so a <select>'s option text cannot impersonate a label (the
        // "&nbsp;"-label defect this gate exists to catch).
        const own = inner
          .replace(/<select\b[\s\S]*?<\/select>/gi, " ")
          .replace(/<textarea\b[\s\S]*?<\/textarea>/gi, " ")
          .replace(/<input\b[^>]*>/gi, " ")
          .replace(/<button\b[\s\S]*?<\/button>/gi, " ");
        return textOf(own);
      }
    }
    return null;
  };
  const hasAriaName = (attrs) => {
    const al = attr(attrs, "aria-label");
    if (al != null && al.trim()) return true;
    if (/\baria-labelledby\s*=/i.test(attrs)) return true;
    return false;
  };

  // buttons and links: accessible name from aria, content, or title
  for (const [tag, re, kind] of [
    ["button", /<button\b([^>]*)>([\s\S]*?)<\/button>/gi, "button with no accessible name"],
    ["a", /<a\b([^>]*)>([\s\S]*?)<\/a>/gi, "link with no accessible name"],
  ]) {
    for (const m of html.matchAll(re)) {
      const attrs = m[1];
      if (tag === "a" && !/\bhref\s*=/i.test(attrs)) continue;
      if (tag === "button") buttons++; else links++;
      if (hasAriaName(attrs)) continue;
      if (textOf(m[2])) continue;
      const ti = attr(attrs, "title");
      if (ti != null && ti.trim()) continue;
      fail(sigOf(tag, attrs, kind), url);
    }
  }

  // focusable content inside aria-hidden: walk tags with an ancestor
  // stack; void elements never push. An element is exempt only when it
  // itself carries tabindex="-1" (out of the tab order).
  {
    const VOID = new Set(["area","base","br","col","embed","hr","img","input","link","meta","param","source","track","wbr"]);
    const stack = []; // {tag, hidden}
    let hiddenDepth = 0;
    for (const m of html.matchAll(/<(\/?)([a-zA-Z][\w-]*)\b([^>]*)>/g)) {
      const closing = m[1] === "/", tag = m[2].toLowerCase(), attrs = m[3];
      if (closing) {
        for (let i = stack.length - 1; i >= 0; i--) if (stack[i].tag === tag) { for (let j = i; j < stack.length; j++) if (stack[j].hidden) hiddenDepth--; stack.length = i; break; }
        continue;
      }
      const selfHidden = (attr(attrs, "aria-hidden") || "").toLowerCase() === "true";
      const inHidden = selfHidden || hiddenDepth > 0;
      if (inHidden) {
        const ti = attr(attrs, "tabindex");
        const focusable =
          (tag === "a" && /\bhref\s*=/i.test(attrs)) ||
          ["button", "select", "textarea"].includes(tag) ||
          (tag === "input" && (attr(attrs, "type") || "text").toLowerCase() !== "hidden") ||
          (ti != null && Number(ti) >= 0);
        if (focusable && !(ti != null && Number(ti) < 0))
          fail(sigOf(tag, attrs, "focusable inside aria-hidden"), url);
      }
      if (!VOID.has(tag) && !/\/\s*$/.test(attrs)) { stack.push({ tag, hidden: selfHidden }); if (selfHidden) hiddenDepth++; }
    }
  }

  // form fields: programmatic label required
  const checkField = (tag, attrs, pos) => {
    fields++;
    if (hasAriaName(attrs)) return;
    const id = attr(attrs, "id");
    if (id && labelFor.has(id)) return;
    const wrapped = wrappingLabelText(pos);
    if (wrapped) return;
    if (tag === "input") {
      const type = (attr(attrs, "type") || "text").toLowerCase();
      if (["submit", "button", "reset"].includes(type)) {
        const v = attr(attrs, "value");
        if (v != null && v.trim()) return;
      }
    }
    fail(sigOf(tag, attrs, "field with no label"), url);
  };
  for (const m of html.matchAll(/<input\b[^>]*>/gi)) {
    const attrs = m[0];
    const type = (attr(attrs, "type") || "text").toLowerCase();
    if (type === "hidden") continue;
    if ((attr(attrs, "aria-hidden") || "").toLowerCase() === "true") continue;
    checkField("input", attrs, m.index);
  }
  for (const m of html.matchAll(/<select\b([^>]*)>[\s\S]*?<\/select>/gi)) checkField("select", m[1], m.index);
  for (const m of html.matchAll(/<textarea\b([^>]*)>[\s\S]*?<\/textarea>/gi)) checkField("textarea", m[1], m.index);
}

console.log(`check-a11y: ${pages} pages, ${buttons} buttons, ${links} links, ${fields} form fields checked`);
if (!pages) { console.log("check-a11y: no pages found — gate not exercised"); process.exit(1); }
if (failures.size) {
  const lines = [...failures.entries()].sort((a, b) => b[1].count - a[1].count)
    .map(([sig, v]) => `${sig}: ${v.count} occurrence(s), e.g. ${v.example}`);
  console.log("FAIL\n" + lines.slice(0, 40).join("\n") + (lines.length > 40 ? `\n… and ${lines.length - 40} more signatures` : ""));
  process.exit(1);
}
console.log("OK");
