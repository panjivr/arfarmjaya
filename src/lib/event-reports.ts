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
  // Palet resmi key visual Festival Kopi Ponorogo (#F04808 diambil dari
  // poster resmi) — kini preset pertama sekaligus bawaan laporan baru,
  // sesuai permintaan Panji 8 Des 2026.
  { name: "Festival Kopi", primary: "#F04808", accent: "#D63D06" },
  { name: "Zamrud", primary: "#164E3C", accent: "#18A572" },
  { name: "Midnight", primary: "#182B50", accent: "#326EE8" },
  { name: "Terakota", primary: "#662B1E", accent: "#F17542" },
  { name: "Monokrom", primary: "#20242C", accent: "#89919E" },
] as const;

export const EVENT_PHOTO_MAX = 12;
export const EVENT_PHOTO_LIMIT = 150_000;
export const EVENT_ALBUM_BUDGET = 4_500_000;

export const HEX_COLOR = /^#[\da-f]{6}$/i;
export const REPORT_IMAGE_LIMIT = { coverImage: 180_000, eventLogo: 38_000 } as const;
const rasterDataUrl = /^data:image\/(?:jpeg|png|webp);base64,[a-z0-9+/]+={0,2}$/i;

export function isReportImage(value: unknown, kind: keyof typeof REPORT_IMAGE_LIMIT): value is string {
  return typeof value === "string" && value.length <= REPORT_IMAGE_LIMIT[kind] && rasterDataUrl.test(value);
}

export function isEventPhoto(value: unknown): value is string {
  return typeof value === "string" && value.length <= EVENT_PHOTO_LIMIT && rasterDataUrl.test(value);
}

export function photoSource(value?: string): string | undefined {
  if (!value?.trim()) return undefined;
  try {
    const url = new URL(value.trim());
    return url.protocol === "https:" && !url.username && !url.password ? url.href : undefined;
  } catch {
    return undefined;
  }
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

export const EVENT_ACTION_STATUSES = ["Direncanakan", "Berjalan", "Selesai"] as const;

/** A target of zero or a missing value has no meaningful attainment ratio. */
export function attainment(target?: number, actual?: number): number | undefined {
  if (target === undefined || target <= 0 || actual === undefined) return undefined;
  const ratio = (actual / target) * 100;
  return Number.isFinite(ratio) ? ratio : undefined;
}

const sponsorFollowUpSchema = z.object({
  id: text(100).min(1),
  action: text(220).min(1, "Isi kegiatan tindak lanjut."),
  owner: optionalText(140),
  dueDate: dateText.optional(),
  status: z.enum(EVENT_ACTION_STATUSES),
  note: optionalText(450),
}).strict();

const optionalMetric = z.number().nonnegative().max(1_000_000_000_000).finite().optional();
const eventMetricSchema = z.object({
  id: text(100).min(1),
  label: text(150).min(1, "Isi nama indikator."),
  unit: optionalText(35),
  target: optionalMetric,
  actual: optionalMetric,
  source: optionalText(300),
}).strict();

const eventDaySchema = z.object({
  id: text(100).min(1),
  date: dateText,
  visitors: optionalCount,
  programs: optionalText(550),
  highlight: optionalText(650),
}).strict();

const eventDetailsSchema = z.object({
  objective: optionalText(1600),
  outcome: optionalText(2000),
  methodology: optionalText(1400),
  metrics: z.array(eventMetricSchema).max(50),
  days: z.array(eventDaySchema).max(60),
}).strict();

const eventPhotoSchema = z.object({
  id: text(100).min(1),
  image: z.string().refine(isEventPhoto, "Foto harus JPG, PNG, atau WebP dan muat setelah dikompres."),
  caption: text(160).min(1, "Isi judul foto."),
  date: dateText.optional(),
  source: optionalText(1000).refine((value) => !value || Boolean(photoSource(value)), "Gunakan tautan https:// tanpa nama pengguna atau sandi."),
}).strict();

const eventAlbumSchema = z.array(eventPhotoSchema).max(EVENT_PHOTO_MAX).optional();

const sponsorSchema = z.object({
  id: text(100).min(1),
  name: text(200).min(1),
  level: optionalText(120),
  contact: optionalText(200),
  deliverables: z.array(deliverableSchema).max(100),
  exposurePoints: z.array(exposurePointSchema).max(100),
  activities: z.array(sponsorActivitySchema).max(100),
  testimonials: z.array(testimonialSchema).max(100),
  followUps: z.array(sponsorFollowUpSchema).max(50).optional(),
  printEvidence: eventAlbumSchema,
  digitalEvidence: eventAlbumSchema,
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
  reportDetails: eventDetailsSchema.optional(),
  activityPhotos: eventAlbumSchema,
}).strict();

/**
 * Bersihkan & validasi masukan event sponsor sebelum disimpan ke store.
 * Baris anak yang benar-benar kosong (janji/titik/aktivitas/testimoni/liputan
 * tanpa isi) dibuang, mengikuti pola laporan mingguan; baris berisi yang
 * tidak sah membuat seluruh simpan ditolak dengan pesan yang jelas.
 */
export function buildEventRecord(
  data: SponsorEventInput & { id?: string },
): { ok: boolean; message?: string; value?: SponsorEventInput } {
  // Draft edit membawa `id` event (lihat toDraft di page.tsx), tapi skema
  // masukan `.strict()` menolak kunci asing — semua simpan edit gagal
  // dengan "Unrecognized key: id". Buang `id` sebelum validasi; pemiliknya
  // tetap dibaca dari `data.id` oleh saveEventReport sesudah ini.
  const { id: _eventId, ...input } = data;
  void _eventId;
  const cleaned: SponsorEventInput = {
    ...input,
    sponsors: (input.sponsors ?? [])
      .map((sponsor) => ({
        ...sponsor,
        deliverables: (sponsor.deliverables ?? []).filter((d) => d.promise?.trim() || d.realization?.trim() || d.reason?.trim() || d.photoUrl?.trim() || d.placement?.trim()),
        exposurePoints: (sponsor.exposurePoints ?? []).filter((p) => p.point?.trim() || p.note?.trim() || p.photoUrl?.trim()),
        activities: (sponsor.activities ?? []).filter((a) => a.activity?.trim() || a.detail?.trim()),
        testimonials: (sponsor.testimonials ?? []).filter((t) => t.name?.trim() || t.quote?.trim()),
        followUps: sponsor.followUps?.filter((f) => f.action?.trim() || f.owner?.trim() || f.dueDate || f.note?.trim() || f.status !== "Direncanakan"),
      }))
      .filter((sponsor) => sponsor.name?.trim() || sponsor.contact?.trim() || sponsor.level?.trim() || sponsor.deliverables.length || sponsor.exposurePoints.length || sponsor.activities.length || sponsor.testimonials.length || sponsor.followUps?.length || sponsor.printEvidence?.length || sponsor.digitalEvidence?.length),
    mediaCoverage: (input.mediaCoverage ?? []).filter((m) => m.media?.trim() || m.title?.trim() || m.url?.trim()),
    reportDetails: input.reportDetails && {
      ...input.reportDetails,
      metrics: input.reportDetails.metrics.filter((m) => m.label?.trim() || m.unit?.trim() || m.target !== undefined || m.actual !== undefined || m.source?.trim()),
      days: input.reportDetails.days.filter((d) => d.date || d.visitors !== undefined || d.programs?.trim() || d.highlight?.trim()),
    },
  };
  const parsed = sponsorEventInputSchema.safeParse(cleaned);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    return { ok: false, message: first ? `${first.path.join(".")}: ${first.message}` : "Data event tidak valid." };
  }
  if (parsed.data.endDate < parsed.data.startDate) {
    return { ok: false, message: "Tanggal selesai tidak boleh sebelum tanggal mulai." };
  }
  const photos = [
    ...(parsed.data.activityPhotos ?? []),
    ...parsed.data.sponsors.flatMap((sponsor) => [...(sponsor.printEvidence ?? []), ...(sponsor.digitalEvidence ?? [])]),
  ];
  if (photos.reduce((size, item) => size + item.image.length, 0) > EVENT_ALBUM_BUDGET) {
    return { ok: false, message: "Kapasitas album event penuh. Kurangi beberapa foto atau gunakan berkas lebih ringan." };
  }
  const days = parsed.data.reportDetails?.days ?? [];
  if (days.some((day) => day.date < parsed.data.startDate || day.date > parsed.data.endDate)) {
    return { ok: false, message: "Tanggal rekap harian harus berada dalam periode event." };
  }
  if (new Set(days.map((day) => day.date)).size !== days.length) {
    return { ok: false, message: "Masukkan satu baris rekap untuk setiap tanggal." };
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
