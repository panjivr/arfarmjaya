import { authorizeAi } from "@/lib/ai-auth";
import { listPosSales, createPosSaleOp, type PosSaleInput } from "@/lib/ai-operations";
import { aiJson, loadWorkspace, mutateWorkspace, opError, readBody } from "@/lib/ai-workspace-server";
import type { PaymentMethod } from "@/lib/types";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  const auth = await authorizeAi(request);
  if (!auth) return aiJson({ error: "unauthorized" }, 401);
  const data = await loadWorkspace();
  if (!data) return aiJson({ error: "database_unavailable" }, 503);
  const url = new URL(request.url);
  return aiJson(listPosSales(data, {
    limit: Number(url.searchParams.get("limit")) || undefined,
    offset: Number(url.searchParams.get("offset")) || undefined,
  }));
}

// POST /api/ai/pos — penjualan kasir; stok berkurang lewat movement "sale"
// persis seperti tombol Simpan di halaman POS web.
export async function POST(request: Request) {
  const auth = await authorizeAi(request);
  if (!auth) return aiJson({ error: "unauthorized" }, 401);
  const body = await readBody(request);
  if (!body) return aiJson({ error: "invalid_body" }, 400);
  const lines = Array.isArray(body.lines) ? body.lines : [];
  const input: PosSaleInput = {
    lines: lines.map((raw) => {
      const line = (raw ?? {}) as Record<string, unknown>;
      return {
        sku: typeof line.sku === "string" ? line.sku : "",
        name: typeof line.name === "string" ? line.name : "",
        unit: typeof line.unit === "string" ? line.unit : "",
        quantity: typeof line.quantity === "number" ? line.quantity : NaN,
        price: typeof line.price === "number" ? line.price : NaN,
      };
    }),
    discount: typeof body.discount === "number" ? body.discount : 0,
    payment: (typeof body.payment === "string" ? body.payment : "Tunai") as PaymentMethod,
    paid: typeof body.paid === "number" ? body.paid : NaN,
  };
  const result = await mutateWorkspace((data) => createPosSaleOp(data, input, auth.actor));
  if (!result.ok) return opError(result);
  return aiJson({ sale: result.value }, 201);
}
