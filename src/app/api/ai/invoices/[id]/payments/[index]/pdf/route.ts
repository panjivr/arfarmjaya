import { authorizeAi } from "@/lib/ai-auth";
import { buildInvoicePdf, receiptDetailsFor } from "@/lib/ai-pdf-documents";
import { aiJson, loadWorkspace } from "@/lib/ai-workspace-server";
import type { Invoice, Store } from "@/lib/types";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// GET /api/ai/invoices/:id/payments/:index/pdf — PDF kuitansi pembayaran
// ke-(index+1); nomornya KW-<nomor invoice>-<index+1>, sama seperti web.
export async function GET(request: Request, { params }: { params: Promise<{ id: string; index: string }> }) {
  const auth = await authorizeAi(request);
  if (!auth) return aiJson({ error: "unauthorized" }, 401);
  const data = await loadWorkspace();
  if (!data) return aiJson({ error: "database_unavailable" }, 503);
  const { id, index } = await params;
  const invoices = Array.isArray(data.invoices) ? (data.invoices as Invoice[]) : [];
  const invoice = invoices.find((x) => x.id === id);
  if (!invoice) return aiJson({ error: "not_found", message: "Invoice tidak ditemukan." }, 404);
  const receipt = receiptDetailsFor(invoice, Number(index));
  if (!receipt) return aiJson({ error: "not_found", message: "Pembayaran tidak ditemukan." }, 404);
  const stores = Array.isArray(data.stores) ? (data.stores as Store[]) : [];
  const store = stores.find((s) => s.id === invoice.storeId);
  const seller = invoice.seller ?? (store as unknown as Invoice["seller"]);
  const pdf = buildInvoicePdf(invoice, seller, receipt);
  return new Response(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="kuitansi-${receipt.number}.pdf"`,
      "Cache-Control": "no-store",
    },
  });
}
