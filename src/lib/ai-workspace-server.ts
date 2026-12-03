import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { parseWorkspace, type WorkspaceData } from "@/lib/workspace-data";
import { savePrismaWorkspace } from "@/lib/workspace-repository";
import { WorkspaceError, workspaceRevision } from "@/lib/workspace-write";
import type { OpResult } from "@/lib/ai-operations";

// ── Akses workspace untuk route AI ──────────────────────────────────────────
// Baca: pola cache stempel waktu yang sama dengan /api/ai/lookup.
// Tulis: SELALU lewat savePrismaWorkspace (kunci transaksi + cek revisi +
// cadangan + otorisasi koleksi yang sama dengan PUT /api/state). Bila revisi
// berubah di tengah jalan (409), muat ulang dan ulangi operasi di atas data
// terbaru — operasi di ai-operations murni atas data sehingga aman diulang.

let readCache: { updatedAt: string; data: WorkspaceData } | null = null;

export async function loadWorkspace(): Promise<WorkspaceData | null> {
  if (!prisma) return null;
  const meta = await prisma.workspace.findUnique({ where: { id: "main" }, select: { updatedAt: true } });
  if (!meta) { readCache = null; return null; }
  const stamp = meta.updatedAt.toISOString();
  if (readCache && readCache.updatedAt === stamp) return readCache.data;
  const row = await prisma.workspace.findUnique({ where: { id: "main" }, select: { data: true, updatedAt: true } });
  if (!row?.data || typeof row.data !== "object" || Array.isArray(row.data)) { readCache = null; return null; }
  const data = parseWorkspace(row.data);
  readCache = { updatedAt: row.updatedAt.toISOString(), data };
  return data;
}

export async function mutateWorkspace<T>(op: (data: WorkspaceData) => OpResult<T>): Promise<OpResult<T>> {
  if (!prisma) return { ok: false, message: "Database tidak tersedia." };
  for (let attempt = 0; attempt < 3; attempt++) {
    const row = await prisma.workspace.findUnique({ where: { id: "main" } });
    if (!row) return { ok: false, message: "Data workspace belum tersedia." };
    const data = parseWorkspace(row.data);
    const result = op(data);
    if (!result.ok) return result;
    try {
      await savePrismaWorkspace(prisma, data, workspaceRevision(row), "ADMIN_UTAMA");
      readCache = null;
      return result;
    } catch (error) {
      if (error instanceof WorkspaceError && error.code === "revision_conflict" && attempt < 2) continue;
      if (error instanceof WorkspaceError) return { ok: false, message: error.code };
      throw error;
    }
  }
  return { ok: false, message: "Data berubah terus-menerus; coba lagi." };
}

// ── Pembantu respons route ──────────────────────────────────────────────────

export const aiJson = (data: unknown, status = 200) =>
  NextResponse.json(data, { status, headers: { "Cache-Control": "no-store" } });

export async function readBody(request: Request): Promise<Record<string, unknown> | null> {
  try {
    const body = await request.json();
    return body && typeof body === "object" && !Array.isArray(body) ? (body as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

// ── Pengurai badan permintaan (koersi aman; validasi isi tetap di operasi) ──

const str = (v: unknown): string => (typeof v === "string" ? v : "");
const optStr = (v: unknown): string | undefined => (typeof v === "string" && v ? v : undefined);
const num = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? v : NaN);

export function parseInvoiceInput(body: Record<string, unknown>): import("@/lib/types").InvoiceInput {
  const lines = Array.isArray(body.lines) ? body.lines : [];
  return {
    storeId: str(body.storeId),
    buyer: str(body.buyer),
    buyerPhone: optStr(body.buyerPhone),
    buyerAddress: optStr(body.buyerAddress),
    date: str(body.date),
    dueDate: optStr(body.dueDate),
    number: optStr(body.number),
    lines: lines.map((raw) => {
      const line = (raw ?? {}) as Record<string, unknown>;
      return { name: str(line.name), description: optStr(line.description), unit: str(line.unit), quantity: num(line.quantity), price: num(line.price) };
    }),
    shipping: num(body.shipping ?? 0),
    discount: body.discount === undefined ? undefined : num(body.discount),
    note: optStr(body.note),
  };
}

export function parsePaymentInput(body: Record<string, unknown>): import("@/lib/ai-operations").NewPayment {
  return {
    date: str(body.date),
    paidAt: optStr(body.paidAt),
    amount: num(body.amount),
    method: str(body.method),
    reference: str(body.reference),
    evidenceLocation: str(body.evidenceLocation),
  };
}

export function parseLetterInput(body: Record<string, unknown>): import("@/lib/types").LetterInput {
  const lines = Array.isArray(body.lines) ? body.lines : [];
  return {
    storeId: str(body.storeId),
    recipient: str(body.recipient),
    recipientPhone: optStr(body.recipientPhone),
    recipientAddress: optStr(body.recipientAddress),
    place: str(body.place),
    date: str(body.date),
    dueDate: optStr(body.dueDate),
    number: optStr(body.number),
    subject: str(body.subject),
    reference: optStr(body.reference),
    opening: str(body.opening),
    closing: str(body.closing),
    lines: lines.map((raw) => {
      const line = (raw ?? {}) as Record<string, unknown>;
      return { name: str(line.name), quantity: num(line.quantity), unit: str(line.unit), note: str(line.note), amount: num(line.amount) };
    }),
    bankInfo: optStr(body.bankInfo),
    purpose: typeof body.purpose === "string" ? (body.purpose as import("@/lib/types").LetterPurposeId) : undefined,
  };
}

export function parseWeeklyReportInput(body: Record<string, unknown>): import("@/lib/ai-operations").WeeklyReportInput {
  const activities = Array.isArray(body.activities) ? body.activities : [];
  return {
    id: optStr(body.id),
    number: optStr(body.number),
    profileId: str(body.profileId),
    executor: str(body.executor),
    group: str(body.group),
    location: str(body.location),
    week: str(body.week),
    periodStart: optStr(body.periodStart),
    periodEnd: optStr(body.periodEnd),
    signPlace: str(body.signPlace),
    signDate: str(body.signDate),
    eSignAt: optStr(body.eSignAt),
    activities: activities.map((raw) => {
      const a = (raw ?? {}) as Record<string, unknown>;
      return {
        id: str(a.id), date: str(a.date), activity: str(a.activity), purpose: str(a.purpose), hst: str(a.hst),
        amount: num(a.amount), output: str(a.output),
      };
    }),
  };
}

/** Status HTTP untuk hasil operasi: penolakan validasi 422, tidak ketemu 404. */
export function opStatus(result: OpResult<unknown>): number {
  if (result.ok) return 200;
  if (/tidak ditemukan/i.test(result.message ?? "")) return 404;
  return 422;
}

export function opError(result: OpResult<unknown>) {
  return aiJson({ error: "operation_failed", message: result.message ?? "Operasi gagal." }, opStatus(result));
}
