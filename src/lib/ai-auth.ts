import { prisma } from "@/lib/prisma";
import { currentSession } from "@/lib/session-server";
import type { SessionPayload } from "@/lib/session";
import { verifyAiToken } from "@/lib/ai-token";

export { aiTokenConfigured, verifyAiToken } from "@/lib/ai-token";

// ── Otentikasi jalur AI (/api/ai/*) ─────────────────────────────────────────
// Dua cara masuk:
// 1. Token API khusus AI dari env ARFARM_AI_TOKEN (lihat ai-token.ts).
// 2. Cookie sesi web yang sudah ada (khusus akun Admin Utama yang aktif),
//    sama seperti endpoint lookup lama.

export const AI_ACTOR = "AI (API)";

export type AiAuth =
  | { mode: "token"; actor: string }
  | { mode: "session"; actor: string; session: SessionPayload };

/**
 * Otorisasi satu permintaan AI. Mengembalikan null bila ditolak.
 * - Mode token: aktor dicatat sebagai "AI (API)" di log audit.
 * - Mode sesi: hanya Admin Utama yang akunnya masih aktif (dicek ke DB,
 *   meniru pemeriksaan endpoint lookup lama).
 */
export async function authorizeAi(request: Request): Promise<AiAuth | null> {
  if (verifyAiToken(request)) return { mode: "token", actor: AI_ACTOR };
  const session = await currentSession();
  if (!session || session.role !== "ADMIN_UTAMA") return null;
  if (!prisma) return null;
  const account = await prisma.appUser.findUnique({ where: { id: session.uid }, select: { active: true, role: true, name: true } });
  if (!account?.active || account.role !== "ADMIN_UTAMA") return null;
  return { mode: "session", actor: account.name || session.name, session };
}
