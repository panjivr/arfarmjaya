import { authorizeAi } from "@/lib/ai-auth";
import { listStoresCompact, createStoreOp, type NewStore } from "@/lib/ai-operations";
import { aiJson, loadWorkspace, mutateWorkspace, opError, readBody } from "@/lib/ai-workspace-server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  const auth = await authorizeAi(request);
  if (!auth) return aiJson({ error: "unauthorized" }, 401);
  const data = await loadWorkspace();
  if (!data) return aiJson({ error: "database_unavailable" }, 503);
  const url = new URL(request.url);
  return aiJson({ items: listStoresCompact(data, url.searchParams.get("q") ?? "") });
}

export async function POST(request: Request) {
  const auth = await authorizeAi(request);
  if (!auth) return aiJson({ error: "unauthorized" }, 401);
  const body = await readBody(request);
  if (!body) return aiJson({ error: "invalid_body" }, 400);
  const input = body as unknown as NewStore;
  const result = await mutateWorkspace((data) => createStoreOp(data, input, auth.actor));
  if (!result.ok) return opError(result);
  return aiJson({ store: result.value }, 201);
}
