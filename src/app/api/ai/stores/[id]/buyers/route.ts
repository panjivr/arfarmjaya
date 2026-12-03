import { authorizeAi } from "@/lib/ai-auth";
import { addBuyerOp } from "@/lib/ai-operations";
import { aiJson, loadWorkspace, mutateWorkspace, opError, readBody } from "@/lib/ai-workspace-server";
import type { Store } from "@/lib/types";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await authorizeAi(request);
  if (!auth) return aiJson({ error: "unauthorized" }, 401);
  const data = await loadWorkspace();
  if (!data) return aiJson({ error: "database_unavailable" }, 503);
  const { id } = await params;
  const stores = Array.isArray(data.stores) ? (data.stores as Store[]) : [];
  const store = stores.find((s) => s.id === id);
  if (!store) return aiJson({ error: "not_found", message: "Toko tidak ditemukan." }, 404);
  const q = (new URL(request.url).searchParams.get("q") ?? "").trim().toLocaleLowerCase("id");
  const items = (store.buyers ?? []).filter((x) => !q || x.name.toLocaleLowerCase("id").includes(q)).slice(0, 100);
  return aiJson({ items });
}

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await authorizeAi(request);
  if (!auth) return aiJson({ error: "unauthorized" }, 401);
  const body = await readBody(request);
  if (!body) return aiJson({ error: "invalid_body" }, 400);
  const buyer = {
    name: typeof body.name === "string" ? body.name : "",
    phone: typeof body.phone === "string" ? body.phone : undefined,
    address: typeof body.address === "string" ? body.address : undefined,
  };
  const { id } = await params;
  const result = await mutateWorkspace((data) => addBuyerOp(data, id, buyer, auth.actor));
  if (!result.ok) return opError(result);
  return aiJson({ buyer: result.value }, 201);
}
