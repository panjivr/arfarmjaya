import { timingSafeEqual } from "node:crypto";

// ── Token jalur AI (tanpa dependensi lain agar mudah diuji) ─────────────────
// Token dibaca dari env ARFARM_AI_TOKEN dan dikirim sebagai
// `Authorization: Bearer <token>`. Bila env tidak diisi (atau terlalu pendek),
// token auth MATI total — fail closed, tidak pernah terbuka secara default.
// Perbandingan memakai waktu konstan agar token tidak bocor lewat timing.

export function aiTokenConfigured(): boolean {
  return typeof process.env.ARFARM_AI_TOKEN === "string" && process.env.ARFARM_AI_TOKEN.length >= 16;
}

/** True hanya bila env terisi DAN header Bearer cocok persis. */
export function verifyAiToken(request: Request): boolean {
  const expected = process.env.ARFARM_AI_TOKEN;
  if (!expected || expected.length < 16) return false;
  const header = request.headers.get("authorization") ?? "";
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  if (!match) return false;
  const given = Buffer.from(match[1].trim());
  const wanted = Buffer.from(expected);
  if (given.length !== wanted.length) return false;
  return timingSafeEqual(given, wanted);
}
