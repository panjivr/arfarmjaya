import { authorizeAi } from "@/lib/ai-auth";
import { invoiceDetail, updateInvoiceOp, deleteInvoiceOp } from "@/lib/ai-operations";
import { aiJson, loadWorkspace, mutateWorkspace, opError, parseInvoiceInput, readBody } from "@/lib/ai-workspace-server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await authorizeAi(request);
  if (!auth) return aiJson({ error: "unauthorized" }, 401);
  const data = await loadWorkspace();
  if (!data) return aiJson({ error: "database_unavailable" }, 503);
  const detail = invoiceDetail(data, (await params).id);
  if (!detail) return aiJson({ error: "not_found", message: "Invoice tidak ditemukan." }, 404);
  return aiJson({ invoice: detail });
}

export async function PUT(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await authorizeAi(request);
  if (!auth) return aiJson({ error: "unauthorized" }, 401);
  const body = await readBody(request);
  if (!body) return aiJson({ error: "invalid_body" }, 400);
  const { id } = await params;
  const result = await mutateWorkspace((data) => updateInvoiceOp(data, id, parseInvoiceInput(body), auth.actor));
  if (!result.ok) return opError(result);
  return aiJson({ invoice: result.value });
}

export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await authorizeAi(request);
  if (!auth) return aiJson({ error: "unauthorized" }, 401);
  const { id } = await params;
  const result = await mutateWorkspace((data) => deleteInvoiceOp(data, id, auth.actor));
  if (!result.ok) return opError(result);
  return aiJson({ ok: true });
}
