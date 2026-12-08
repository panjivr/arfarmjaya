import { z } from "zod";
import type { DeliverableStatus, SponsorEvent, SponsorEventInput } from "@/lib/types";

/** Lima status realisasi janji sponsor — tetap, dari audit laporan sponsor. */
export const DELIVERABLE_STATUSES: DeliverableStatus[] = [
  "Terpenuhi",
  "Terpenuhi lebih",
  "Sebagian",
  "Tersedia-tidak dipakai",
  "Tidak terpenuhi",
];

/** Simbol status untuk dokumen cetak (samakan dengan audit: ✔ / ★ / ◐ / ✘). */
export const DELIVERABLE_STATUS_SYMBOL: Record<DeliverableStatus, string> = {
  "Terpenuhi": "✔",
  "Terpenuhi lebih": "★",
  "Sebagian": "◐",
  "Tersedia-tidak dipakai": "◐",
  "Tidak terpenuhi": "✘",
};

const text = (max: number) => z.string().trim().max(max);
const optionalText = (max: number) => text(max).optional();
const optionalCount = z.number().int().nonnegative().finite().optional();
const dateText = z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/, "Tanggal harus berformat yyyy-mm-dd.");

const deliverableSchema = z.object({
  id: text(100).min(1),
  promise: text(300).min(1),
  status: z.enum(["Terpenuhi", "Terpenuhi lebih", "Sebagian", "Tersedia-tidak dipakai", "Tidak terpenuhi"]),
  realization: optionalText(500),
  reason: optionalText(500),
  photoUrl: optionalText(1000),
  placement: optionalText(200),
}).strict();

const exposurePointSchema = z.object({
  id: text(100).min(1),
  point: text(200).min(1),
  note: optionalText(300),
  photoUrl: optionalText(1000),
}).strict();

const sponsorActivitySchema = z.object({
  id: text(100).min(1),
  activity: text(200).min(1),
  detail: optionalText(500),
}).strict();

const testimonialSchema = z.object({
  id: text(100).min(1),
  name: text(120).min(1),
  role: optionalText(120),
  quote: text(1000).min(1),
}).strict();

const sponsorSchema = z.object({
  id: text(100).min(1),
  name: text(200).min(1),
  level: optionalText(120),
  contact: optionalText(200),
  deliverables: z.array(deliverableSchema).max(100),
  exposurePoints: z.array(exposurePointSchema).max(100),
  activities: z.array(sponsorActivitySchema).max(100),
  testimonials: z.array(testimonialSchema).max(100),
}).strict();

const mediaCoverageSchema = z.object({
  id: text(100).min(1),
  media: text(200).min(1),
  title: optionalText(300),
  url: optionalText(1000),
}).strict();

export const sponsorEventInputSchema = z.object({
  name: text(200).min(1),
  startDate: dateText,
  endDate: dateText,
  location: text(300).min(1),
  organizer: text(200).min(1),
  summary: optionalText(3000),
  visitorCount: optionalCount,
  audienceNote: optionalText(1000),
  followersBefore: optionalCount,
  followersAfter: optionalCount,
  reach: optionalCount,
  engagement: optionalCount,
  socialNote: optionalText(500),
  mediaCoverage: z.array(mediaCoverageSchema).max(100),
  closingNote: optionalText(3000),
  sponsors: z.array(sponsorSchema).max(100),
}).strict();

/**
 * Bersihkan & validasi masukan event sponsor sebelum disimpan ke store.
 * Baris anak yang benar-benar kosong (janji/titik/aktivitas/testimoni/liputan
 * tanpa isi) dibuang, mengikuti pola laporan mingguan; baris berisi yang
 * tidak sah membuat seluruh simpan ditolak dengan pesan yang jelas.
 */
export function buildEventRecord(
  data: SponsorEventInput,
): { ok: boolean; message?: string; value?: SponsorEventInput } {
  const cleaned: SponsorEventInput = {
    ...data,
    sponsors: (data.sponsors ?? [])
      .map((sponsor) => ({
        ...sponsor,
        deliverables: (sponsor.deliverables ?? []).filter((d) => d.promise?.trim()),
        exposurePoints: (sponsor.exposurePoints ?? []).filter((p) => p.point?.trim()),
        activities: (sponsor.activities ?? []).filter((a) => a.activity?.trim()),
        testimonials: (sponsor.testimonials ?? []).filter((t) => t.name?.trim() || t.quote?.trim()),
      }))
      .filter((sponsor) => sponsor.name?.trim()),
    mediaCoverage: (data.mediaCoverage ?? []).filter((m) => m.media?.trim()),
  };
  const parsed = sponsorEventInputSchema.safeParse(cleaned);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    return { ok: false, message: first ? `${first.path.join(".")}: ${first.message}` : "Data event tidak valid." };
  }
  if (parsed.data.endDate < parsed.data.startDate) {
    return { ok: false, message: "Tanggal selesai tidak boleh sebelum tanggal mulai." };
  }
  return { ok: true, value: parsed.data as SponsorEventInput };
}

/** Ringkasan status janji satu sponsor — untuk kartu daftar & sampul laporan. */
export function deliverableSummary(event: SponsorEvent, sponsorId: string) {
  const sponsor = event.sponsors.find((s) => s.id === sponsorId);
  const counts: Record<DeliverableStatus, number> = {
    "Terpenuhi": 0,
    "Terpenuhi lebih": 0,
    "Sebagian": 0,
    "Tersedia-tidak dipakai": 0,
    "Tidak terpenuhi": 0,
  };
  for (const d of sponsor?.deliverables ?? []) counts[d.status] += 1;
  const total = sponsor?.deliverables.length ?? 0;
  const done = counts["Terpenuhi"] + counts["Terpenuhi lebih"];
  return { counts, total, done };
}
