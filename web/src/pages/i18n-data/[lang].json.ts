// Retired 2026-12-10 (file-cap headroom): the per-language dictionary now
// rides in the /boot/<lang>.json payload (field `dict`, consumed by
// live.ts loadDicts()), so this route generates no files. The file itself
// is retained because the push tooling cannot delete repo files; with an
// empty getStaticPaths it emits nothing into dist. Do not re-add paths
// here without re-checking the dist file count (scripts/check-filecount.mjs).
export function getStaticPaths() { return []; }
export function GET() {
  return new Response(JSON.stringify({}), { headers: { "Content-Type": "application/json" } });
}
