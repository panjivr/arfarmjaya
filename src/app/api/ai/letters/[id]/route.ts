import { authorizeAi } from "@/lib/ai-auth";
import { updateLetterOp, deleteLetterOp } from "@/lib/ai-operations";
import { aiJson, loadWorkspace, mutateWorkspace, opError, parseLetterInput, readBody } from "@/lib/ai-workspace-server";
import type { OfficialLetter } from "@/lib/types";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await authorizeAi(request);
  if (!auth) return aiJson({ error: "unauthorized" }, 401);
  const data = await loadWorkspace();
  if (!data) return aiJson({ error: "database_unavailable" }, 503);
  const { id } = await params;
  const letters = Array.isArray(data.letters) ? (data.letters as OfficialLetter[]) : [];
  const letter = letters.find((x) => x.id === id);
  if (!letter) return aiJson({ error: "not_found", message: "Surat tidak ditemukan." }, 404);
  return aiJson({ letter });
}

export async function PUT(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await authorizeAi(request);
  if (!auth) return aiJson({ error: "unauthorized" }, 401);
  const body = await readBody(request);
  if (!body) return aiJson({ error: "invalid_body" }, 400);
  const { id } = await params;
  const result = await mutateWorkspace((data) => updateLetterOp(data, id, parseLetterInput(body), auth.actor));
  if (!result.ok) return opError(result);
  return aiJson({ letter: result.value });
}

export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await authorizeAi(request);
  if (!auth) return aiJson({ error: "unauthorized" }, 401);
  const { id } = await params;
  const result = await mutateWorkspace((data) => deleteLetterOp(data, id, auth.actor));
  if (!result.ok) return opError(result);
  return aiJson({ ok: true });
}
