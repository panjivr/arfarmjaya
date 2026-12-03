import { authorizeAi } from "@/lib/ai-auth";
import { buildLetterPdf } from "@/lib/ai-pdf-documents";
import { aiJson, loadWorkspace } from "@/lib/ai-workspace-server";
import type { OfficialLetter, Store } from "@/lib/types";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// GET /api/ai/letters/:id/pdf — PDF surat, tata letak mengikuti cetak web.
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await authorizeAi(request);
  if (!auth) return aiJson({ error: "unauthorized" }, 401);
  const data = await loadWorkspace();
  if (!data) return aiJson({ error: "database_unavailable" }, 503);
  const { id } = await params;
  const letters = Array.isArray(data.letters) ? (data.letters as OfficialLetter[]) : [];
  const letter = letters.find((x) => x.id === id);
  if (!letter) return aiJson({ error: "not_found", message: "Surat tidak ditemukan." }, 404);
  const stores = Array.isArray(data.stores) ? (data.stores as Store[]) : [];
  const store = stores.find((s) => s.id === letter.storeId);
  const pdf = buildLetterPdf(letter, store);
  return new Response(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="surat-${letter.number.replace(/\//g, "-")}.pdf"`,
      "Cache-Control": "no-store",
    },
  });
}
