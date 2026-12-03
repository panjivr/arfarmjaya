import { authorizeAi } from "@/lib/ai-auth";
import { weeklyReportDetail, deleteWeeklyReportOp } from "@/lib/ai-operations";
import { aiJson, loadWorkspace, mutateWorkspace, opError } from "@/lib/ai-workspace-server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await authorizeAi(request);
  if (!auth) return aiJson({ error: "unauthorized" }, 401);
  const data = await loadWorkspace();
  if (!data) return aiJson({ error: "database_unavailable" }, 503);
  const report = weeklyReportDetail(data, (await params).id);
  if (!report) return aiJson({ error: "not_found", message: "Laporan tidak ditemukan." }, 404);
  return aiJson({ report });
}

export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await authorizeAi(request);
  if (!auth) return aiJson({ error: "unauthorized" }, 401);
  const { id } = await params;
  const result = await mutateWorkspace((data) => deleteWeeklyReportOp(data, id, auth.actor));
  if (!result.ok) return opError(result);
  return aiJson({ ok: true });
}
