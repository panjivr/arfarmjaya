import { authorizeAi } from "@/lib/ai-auth";
import { updateCatalogItemOp, deleteCatalogItemOp } from "@/lib/ai-operations";
import { aiJson, mutateWorkspace, opError, readBody } from "@/lib/ai-workspace-server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function PUT(request: Request, { params }: { params: Promise<{ id: string; itemId: string }> }) {
  const auth = await authorizeAi(request);
  if (!auth) return aiJson({ error: "unauthorized" }, 401);
  const body = await readBody(request);
  if (!body) return aiJson({ error: "invalid_body" }, 400);
  const { id, itemId } = await params;
  const patch: { name?: string; unit?: string; price?: number } = {};
  if (typeof body.name === "string") patch.name = body.name;
  if (typeof body.unit === "string") patch.unit = body.unit;
  if (typeof body.price === "number") patch.price = body.price;
  const result = await mutateWorkspace((data) => updateCatalogItemOp(data, id, itemId, patch, auth.actor));
  if (!result.ok) return opError(result);
  return aiJson({ item: result.value });
}

export async function DELETE(request: Request, { params }: { params: Promise<{ id: string; itemId: string }> }) {
  const auth = await authorizeAi(request);
  if (!auth) return aiJson({ error: "unauthorized" }, 401);
  const { id, itemId } = await params;
  const result = await mutateWorkspace((data) => deleteCatalogItemOp(data, id, itemId, auth.actor));
  if (!result.ok) return opError(result);
  return aiJson({ ok: true });
}
