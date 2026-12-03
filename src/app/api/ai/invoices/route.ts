import { authorizeAi } from "@/lib/ai-auth";
import { searchInvoices, createInvoiceOp } from "@/lib/ai-operations";
import { aiJson, loadWorkspace, mutateWorkspace, opError, parseInvoiceInput, readBody } from "@/lib/ai-workspace-server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// GET /api/ai/invoices?q=&storeId=&limit=&offset= — daftar invoice ringkas.
export async function GET(request: Request) {
  const auth = await authorizeAi(request);
  if (!auth) return aiJson({ error: "unauthorized" }, 401);
  const data = await loadWorkspace();
  if (!data) return aiJson({ error: "database_unavailable" }, 503);
  const url = new URL(request.url);
  return aiJson(searchInvoices(data, {
    q: url.searchParams.get("q") ?? undefined,
    storeId: url.searchParams.get("storeId") ?? undefined,
    limit: Number(url.searchParams.get("limit")) || undefined,
    offset: Number(url.searchParams.get("offset")) || undefined,
  }));
}

// POST /api/ai/invoices — buat invoice (validasi & penomoran sama dengan web).
export async function POST(request: Request) {
  const auth = await authorizeAi(request);
  if (!auth) return aiJson({ error: "unauthorized" }, 401);
  const body = await readBody(request);
  if (!body) return aiJson({ error: "invalid_body" }, 400);
  const result = await mutateWorkspace((data) => createInvoiceOp(data, parseInvoiceInput(body), auth.actor));
  if (!result.ok) return opError(result);
  return aiJson({ invoice: result.value }, 201);
}
