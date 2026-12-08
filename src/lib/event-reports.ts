import { z } from "zod";
import type { DeliverableStatus, EventReportTheme, SponsorEvent, SponsorEventInput } from "@/lib/types";

/** Lima status realisasi janji sponsor — tetap, dari audit laporan sponsor. */
export const DELIVERABLE_STATUSES: DeliverableStatus[] = [
  "Terpenuhi",
  "Terpenuhi lebih",
  "Sebagian",
  "Tersedia-tidak dipakai",
  "Tidak terpenuhi",
];

export const REPORT_PRESETS = [
  { name: "Zamrud", primary: "#164E3C", accent: "#18A572" },
  { name: "Midnight", primary: "#182B50", accent: "#326EE8" },
  { name: "Terakota", primary: "#662B1E", accent: "#F17542" },
  { name: "Monokrom", primary: "#20242C", accent: "#89919E" },
] as const;

export const HEX_COLOR = /^#[\da-f]{6}$/i;
export const REPORT_IMAGE_LIMIT = { coverImage: 180_000, eventLogo: 38_000 } as const;
const rasterDataUrl = /^data:image\/(?:jpeg|png|webp);base64,[a-z0-9+/]+={0,2}$/i;

export function isReportImage(value: unknown, kind: keyof typeof REPORT_IMAGE_LIMIT): value is string {
  return typeof value === "string" && value.length <= REPORT_IMAGE_LIMIT[kind] && rasterDataUrl.test(value);
}

const themeSchema = z.object({
  primary: z.string().regex(HEX_COLOR),
  accent: z.string().regex(HEX_COLOR),
  layout: z.enum(["editorial", "minimal"]),
  hideEmpty: z.boolean(),
  showContact: z.boolean(),
  coverImage: z.string().refine((value) => isReportImage(value, "coverImage"), "Foto sampul tidak valid atau terlalu besar.").optional(),
  coverFit: z.enum(["contain", "cover"]).optional(),
  eventLogo: z.string().refine((value) => isReportImage(value, "eventLogo"), "Logo tidak valid atau terlalu besar.").optional(),
  documentLabel: z.string().trim().max(60).optional(),
}).strict();

export const DEFAULT_REPORT_THEME: EventReportTheme = {
  primary: REPORT_PRESETS[0].primary, accent: REPORT_PRESETS[0].accent,
  layout: "editorial", hideEmpty: true, showContact: false,
};

export function resolveReportTheme(theme: unknown): EventReportTheme {
  const parsed = themeSchema.safeParse(theme);
  return parsed.success ? parsed.data : DEFAULT_REPORT_THEME;
}

/** Choose high-contrast dark or white text for an arbitrary solid brand color. */
export function reportInk(hex: string): string {
  const safe = HEX_COLOR.test(hex) ? hex : DEFAULT_REPORT_THEME.primary;
  const rgb = safe.slice(1).match(/../g)!.map((v) => {
    const channel = parseInt(v, 16) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return rgb[0] * 0.2126 + rgb[1] * 0.7152 + rgb[2] * 0.0722 > 0.179 ? "#000000" : "#FFFFFF";
}

export function reportLink(value?: string) {
  try {
    const url = new URL(value?.trim() ?? "");
    return ["http:", "https:"].includes(url.protocol) && !url.username && !url.password ? url.href : undefined;
  } catch {
    return undefined;
  }
}

const text = (max: number) => z.string().trim().max(max);
const optionalText = (max: number) => text(max).optional();
const optionalCount = z.number().int().nonnegative().finite().optional();
const dateText = z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/, "Tanggal harus berformat yyyy-mm-dd.").refine((value) => {
  const date = new Date(value + "T00:00:00Z");
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}, "Tanggal tidak valid.");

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
  reportTheme: themeSchema.optional(),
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
        deliverables: (sponsor.deliverables ?? []).filter((d) => d.promise?.trim() || d.realization?.trim() || d.reason?.trim() || d.photoUrl?.trim() || d.placement?.trim()),
        exposurePoints: (sponsor.exposurePoints ?? []).filter((p) => p.point?.trim() || p.note?.trim() || p.photoUrl?.trim()),
        activities: (sponsor.activities ?? []).filter((a) => a.activity?.trim() || a.detail?.trim()),
        testimonials: (sponsor.testimonials ?? []).filter((t) => t.name?.trim() || t.quote?.trim()),
      }))
      .filter((sponsor) => sponsor.name?.trim() || sponsor.contact?.trim() || sponsor.level?.trim() || sponsor.deliverables.length || sponsor.exposurePoints.length || sponsor.activities.length || sponsor.testimonials.length),
    mediaCoverage: (data.mediaCoverage ?? []).filter((m) => m.media?.trim() || m.title?.trim() || m.url?.trim()),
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
