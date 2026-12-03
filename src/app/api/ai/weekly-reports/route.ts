import { authorizeAi } from "@/lib/ai-auth";
import { listWeeklyReports, saveWeeklyReportOp } from "@/lib/ai-operations";
import { aiJson, loadWorkspace, mutateWorkspace, opError, parseWeeklyReportInput, readBody } from "@/lib/ai-workspace-server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  const auth = await authorizeAi(request);
  if (!auth) return aiJson({ error: "unauthorized" }, 401);
  const data = await loadWorkspace();
  if (!data) return aiJson({ error: "database_unavailable" }, 503);
  const url = new URL(request.url);
  return aiJson(listWeeklyReports(data, {
    limit: Number(url.searchParams.get("limit")) || undefined,
    offset: Number(url.searchParams.get("offset")) || undefined,
  }));
}

// POST /api/ai/weekly-reports — buat/perbarui laporan mingguan (logika web).
export async function POST(request: Request) {
  const auth = await authorizeAi(request);
  if (!auth) return aiJson({ error: "unauthorized" }, 401);
  const body = await readBody(request);
  if (!body) return aiJson({ error: "invalid_body" }, 400);
  const result = await mutateWorkspace((data) => saveWeeklyReportOp(data, parseWeeklyReportInput(body), auth.actor));
  if (!result.ok) return opError(result);
  return aiJson({ report: result.value }, 201);
}
