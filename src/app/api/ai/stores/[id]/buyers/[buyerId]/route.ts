import { authorizeAi } from "@/lib/ai-auth";
import { updateBuyerOp, deleteBuyerOp } from "@/lib/ai-operations";
import { aiJson, mutateWorkspace, opError, readBody } from "@/lib/ai-workspace-server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function PUT(request: Request, { params }: { params: Promise<{ id: string; buyerId: string }> }) {
  const auth = await authorizeAi(request);
  if (!auth) return aiJson({ error: "unauthorized" }, 401);
  const body = await readBody(request);
  if (!body) return aiJson({ error: "invalid_body" }, 400);
  const { id, buyerId } = await params;
  const patch: { name?: string; phone?: string; address?: string } = {};
  if (typeof body.name === "string") patch.name = body.name;
  if (typeof body.phone === "string") patch.phone = body.phone;
  if (typeof body.address === "string") patch.address = body.address;
  const result = await mutateWorkspace((data) => updateBuyerOp(data, id, buyerId, patch, auth.actor));
  if (!result.ok) return opError(result);
  return aiJson({ buyer: result.value });
}

export async function DELETE(request: Request, { params }: { params: Promise<{ id: string; buyerId: string }> }) {
  const auth = await authorizeAi(request);
  if (!auth) return aiJson({ error: "unauthorized" }, 401);
  const { id, buyerId } = await params;
  const result = await mutateWorkspace((data) => deleteBuyerOp(data, id, buyerId, auth.actor));
  if (!result.ok) return opError(result);
  return aiJson({ ok: true });
}
