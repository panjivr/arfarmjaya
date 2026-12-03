import { prisma } from "@/lib/prisma";
import { authorizeAi } from "@/lib/ai-auth";
import { aiJson, loadWorkspace } from "@/lib/ai-workspace-server";
import { lookupBuyers, lookupCatalog, lookupInvoices, lookupStores } from "@/lib/ai-operations";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// This endpoint never returns the workspace itself, logos, credentials, or audit logs.
// Auth: Bearer token AI (ARFARM_AI_TOKEN) ATAU sesi Admin Utama aktif —
// authorizeAi memeriksa keduanya (lihat src/lib/ai-auth.ts).
//
// Data dimuat lewat loadWorkspace() — pemuat yang sama dengan semua route AI
// lain dan setara dengan yang dilayani /api/state ke web (parseWorkspace).
// Route ini dulu membaca blob mentah sendiri dengan cache terpisah, sehingga
// daftar tokonya bisa menyimpang dari detail toko; sekarang hanya ada SATU
// sumber snapshot untuk seluruh jalur baca AI.
export async function GET(request: Request) {
  const auth = await authorizeAi(request);
  if (!auth) return aiJson({ error: "unauthorized" }, 401);
  if (!prisma) return aiJson({ error: "database_unavailable" }, 503);
  const url = new URL(request.url);
  const kind = url.searchParams.get("kind");
  const q = (url.searchParams.get("q") ?? "").slice(0, 100);
  const storeId = (url.searchParams.get("storeId") ?? "").slice(0, 100);
  if (!["stores", "catalog", "buyers", "invoices"].includes(kind ?? "")) return aiJson({ error: "invalid_kind" }, 400);
  try {
    const data = await loadWorkspace();
    if (!data) return aiJson({ error: "workspace_unavailable" }, 503);
    let items: unknown[];
    if (kind === "stores") items = lookupStores(data, q);
    else if (kind === "catalog" || kind === "buyers") {
      const found = kind === "catalog" ? lookupCatalog(data, storeId, q) : lookupBuyers(data, storeId, q);
      if (!found) return aiJson({ error: "store_not_found" }, 404);
      items = found;
    } else items = lookupInvoices(data, storeId, q);
    return aiJson({ items });
  } catch (error) {
    console.error("AI lookup failed", error);
    return aiJson({ error: "read_failed" }, 503);
  }
}
