import { authorizeAi } from "@/lib/ai-auth";
import { analyticsSummary } from "@/lib/ai-operations";
import { aiJson, loadWorkspace } from "@/lib/ai-workspace-server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// GET /api/ai/analytics — metrik dasbor + nilai stok (fungsi selectors
// aplikasi) dan agregat invoice/POS/surat, dalam satu JSON ringkas.
export async function GET(request: Request) {
  const auth = await authorizeAi(request);
  if (!auth) return aiJson({ error: "unauthorized" }, 401);
  const data = await loadWorkspace();
  if (!data) return aiJson({ error: "database_unavailable" }, 503);
  return aiJson(analyticsSummary(data));
}
