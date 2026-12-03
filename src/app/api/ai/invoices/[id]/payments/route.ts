import { authorizeAi } from "@/lib/ai-auth";
import { addInvoicePaymentOp } from "@/lib/ai-operations";
import { aiJson, mutateWorkspace, opError, parsePaymentInput, readBody } from "@/lib/ai-workspace-server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// POST /api/ai/invoices/:id/payments — catat pembayaran; balikan memuat nomor
// kuitansi resmi KW-<nomor invoice>-<urutan pembayaran>.
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await authorizeAi(request);
  if (!auth) return aiJson({ error: "unauthorized" }, 401);
  const body = await readBody(request);
  if (!body) return aiJson({ error: "invalid_body" }, 400);
  const { id } = await params;
  const result = await mutateWorkspace((data) => addInvoicePaymentOp(data, id, parsePaymentInput(body), auth.actor));
  if (!result.ok) return opError(result);
  return aiJson(result.value, 201);
}
