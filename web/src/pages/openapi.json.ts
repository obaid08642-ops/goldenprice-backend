import { CATALOG } from "../../../catalog.js";
import { buildOpenApiSpec } from "../../../openapi-spec.js";
// The spec document is generated from the shared builder in
// /openapi-spec.js, which the backend also serves at
// api.radarprice.org/openapi.json — one document, both domains.
export function GET() {
  return new Response(JSON.stringify(buildOpenApiSpec(CATALOG), null, 1), { headers: { "Content-Type": "application/json" } });
}
