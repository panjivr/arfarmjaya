"use client";

import { useState } from "react";
import { createPortal } from "react-dom";
import {
  ArrowLeft,
  CalendarDays,
  Copy,
  Eye,
  Search,
  Handshake,
  FileText,
  MapPin,
  SlidersHorizontal,
  Pencil,
  Plus,
  Printer,
  Save,
  Trash2,
  Users,
} from "lucide-react";
import { AppShell } from "@/components/shell/app-shell";
import { PageHeader, EmptyState } from "@/components/ui/page-header";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { toast } from "@/components/ui/toast";
import { syncNow } from "@/components/sync-provider";
import { EventSponsorDocument } from "@/components/report/event-sponsor-document";
import { useUiStore } from "@/lib/store";
import { compressImage, formatDate, printDocument } from "@/lib/utils";
import { DEFAULT_REPORT_THEME, DELIVERABLE_STATUSES, HEX_COLOR, REPORT_IMAGE_LIMIT, REPORT_PRESETS, deliverableSummary, isReportImage, resolveReportTheme } from "@/lib/event-reports";
import type {
  DeliverableStatus,
  EventDeliverable,
  EventExposurePoint,
  EventMediaCoverage,
  EventSponsor,
  EventReportTheme,
  EventSponsorActivity,
  EventTestimonial,
  SponsorEvent,
  SponsorEventInput,
} from "@/lib/types";

import { PhotoAlbumEditor } from "./photo-album-editor";
import { ReportDetailsEditor, SponsorFollowUpEditor } from "./report-details-editor";
import "./event-report.css";

const uid = () => (typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2));
const today = () => new Date().toISOString().slice(0, 10);

/** Nilai angka dari input: kosong = undefined (belum dicatat), bukan 0. */
const numOrUndef = (value: string): number | undefined => {
  if (value.trim() === "") return undefined;
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? Math.round(n) : undefined;
};

const emptyDeliverable = (): EventDeliverable => ({ id: uid(), promise: "", status: "Tidak terpenuhi" });
const emptyExposure = (): EventExposurePoint => ({ id: uid(), point: "" });
const emptyActivity = (): EventSponsorActivity => ({ id: uid(), activity: "" });
const emptyTestimonial = (): EventTestimonial => ({ id: uid(), name: "", quote: "" });
const emptyCoverage = (): EventMediaCoverage => ({ id: uid(), media: "" });
const emptySponsor = (): EventSponsor => ({
  id: uid(),
  name: "",
  deliverables: [emptyDeliverable()],
  exposurePoints: [emptyExposure()],
  activities: [],
  testimonials: [],
});

type Draft = SponsorEventInput & { id?: string };

const blankDraft = (): Draft => ({
  name: "",
  startDate: today(),
  endDate: today(),
  location: "",
  organizer: "",
  summary: "",
  audienceNote: "",
  socialNote: "",
  closingNote: "",
  mediaCoverage: [],
  sponsors: [emptySponsor()],
});

function toDraft(event: SponsorEvent): Draft {
  return {
    id: event.id,
    name: event.name,
    startDate: event.startDate,
    endDate: event.endDate,
    location: event.location,
    organizer: event.organizer,
    summary: event.summary ?? "",
    visitorCount: event.visitorCount,
    audienceNote: event.audienceNote ?? "",
    followersBefore: event.followersBefore,
    followersAfter: event.followersAfter,
    reach: event.reach,
    engagement: event.engagement,
    socialNote: event.socialNote ?? "",
    mediaCoverage: event.mediaCoverage.map((m) => ({ ...m })),
    closingNote: event.closingNote ?? "",
    reportTheme: event.reportTheme,
    reportDetails: event.reportDetails,
    activityPhotos: event.activityPhotos,
    sponsors: event.sponsors.map((s) => ({
      ...s,
      deliverables: s.deliverables.map((d) => ({ ...d })),
      exposurePoints: s.exposurePoints.map((p) => ({ ...p })),
      activities: s.activities.map((a) => ({ ...a })),
      testimonials: s.testimonials.map((t) => ({ ...t })),
      followUps: s.followUps?.map((f) => ({ ...f })),
    })),
  };
}

export default function EventReportsPage() {
  const events = useUiStore((s) => s.eventReports);
  const saveEventReport = useUiStore((s) => s.saveEventReport);
  const deleteEventReport = useUiStore((s) => s.deleteEventReport);
  const duplicateEventReport = useUiStore((s) => s.duplicateEventReport);

  const [draft, setDraft] = useState<Draft | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<SponsorEvent | null>(null);
  const [printTarget, setPrintTarget] = useState<{ event: SponsorEvent; sponsor: EventSponsor } | null>(null);
  const [theme, setTheme] = useState<EventReportTheme>(DEFAULT_REPORT_THEME);
  const [printing, setPrinting] = useState(false);
  const [assetBusy, setAssetBusy] = useState(false);
  const [query, setQuery] = useState("");
  const term = query.trim().toLocaleLowerCase("id-ID");
  const visibleEvents = events.filter((event) => [event.name, event.location, event.organizer, ...event.sponsors.map((s) => s.name)]
    .some((field) => field.toLocaleLowerCase("id-ID").includes(term)));

  const totalSponsors = events.reduce((n, e) => n + e.sponsors.length, 0);
  const totalPromises = events.reduce(
    (n, e) => n + e.sponsors.reduce((m, s) => m + s.deliverables.length, 0),
    0,
  );

  function openPreview(event: SponsorEvent, sponsor: EventSponsor) {
    setTheme(resolveReportTheme(event.reportTheme));
    setPrintTarget({ event, sponsor });
  }

  async function printSponsorReport() {
    if (!printTarget || printing || assetBusy) return;
    setPrinting(true);
    const previousTitle = document.title;
    try {
      const images = Array.from(document.querySelectorAll<HTMLImageElement>("#report-print-area img"));
      await Promise.race([
        Promise.allSettled(images.map((image) => image.decode())),
        new Promise((resolve) => window.setTimeout(resolve, 2200)),
      ]);
      if (images.some((image) => !image.complete || !image.naturalWidth)) {
        toast.info("Sebagian foto belum tampil. Tautan bukti tetap disertakan.");
      } else {
        toast.info("Pilih “Simpan sebagai PDF” pada dialog cetak.");
      }
      document.title = `Laporan Sponsor - ${printTarget.sponsor.name} - ${printTarget.event.name}`.replace(/[\\/:*?"<>|]+/g, " ").slice(0, 120);
      const restoreTitle = () => {
        document.title = previousTitle;
        window.removeEventListener("afterprint", restoreTitle);
      };
      window.addEventListener("afterprint", restoreTitle);
      try {
        printDocument({ paperSize: "A4", margin: "12mm", bodyClass: "printing-report", pageNumbers: true });
      } finally {
        window.setTimeout(restoreTitle, 8000);
      }
    } finally {
      setPrinting(false);
    }
  }

  function saveTheme() {
    if (!printTarget || assetBusy) return;
    const latest = events.find((e) => e.id === printTarget.event.id);
    if (!latest) {
      toast.error("Event tidak lagi tersedia.");
      return;
    }
    const result = saveEventReport({ ...toDraft(latest), reportTheme: theme });
    if (!result.ok || !result.event) {
      toast.error(result.message ?? "Tema belum tersimpan.");
      return;
    }
    const sponsor = result.event.sponsors.find((s) => s.id === printTarget.sponsor.id);
    if (!sponsor) {
      setPrintTarget(null);
      toast.info("Tema tersimpan. Sponsor yang dibuka sudah tidak tersedia.");
      return;
    }
    setPrintTarget({ event: result.event, sponsor });
    toast.success("Tema PDF tersimpan untuk event ini.");
  }

  function handleSave() {
    if (!draft) return;
    const result = saveEventReport(draft);
    if (!result.ok) {
      toast.error(result.message ?? "Data event belum lengkap.");
      return;
    }
    toast.success(draft.id ? "Laporan event diperbarui." : "Laporan event tersimpan.");
    setDraft(null);
  }

  return (
    <AppShell>
      {draft ? (
        <EventEditor
          draft={draft}
          onChange={setDraft}
          onBack={() => setDraft(null)}
          onSave={handleSave}
        />
      ) : (
        <div className="event-workspace">
          <header className="event-workspace-hero">
            <div>
              <p className="event-workspace-kicker"><FileText size={15} aria-hidden="true" /> AR Farm Jaya <span /> Laporan</p>
              <h1>Laporan Event</h1>
              <p>Kelola hasil acara dan siapkan laporan yang siap dikirim ke tiap sponsor.</p>
            </div>
            <Button className="event-hero-action" onClick={() => setDraft(blankDraft())}>
              <Plus className="h-4 w-4" /> Event Baru
            </Button>
          </header>

          <dl className="event-workspace-stats">
            {([
              { label: "Total event", value: events.length, Icon: CalendarDays },
              { label: "Total sponsor", value: totalSponsors, Icon: Handshake },
              { label: "Komitmen tercatat", value: totalPromises, Icon: Users },
            ]).map(({ label, value, Icon }) => (
              <div key={label}>
                <span className="event-workspace-stat-icon" aria-hidden="true"><Icon size={18} /></span>
                <div><dt>{label}</dt><dd>{value.toLocaleString("id-ID")}</dd></div>
              </div>
            ))}
          </dl>

          <div className="event-library-heading">
            <div><h2>Daftar event</h2><p>{events.length > 0 ? `${visibleEvents.length} dari ${events.length} event` : "Laporan tersimpan akan muncul di sini."}</p></div>
            {events.length > 0 && (
              <label className="event-library-search">
                <Search className="h-4 w-4 shrink-0 text-muted" aria-hidden="true" />
                <Input type="search" aria-label="Cari event atau sponsor" placeholder="Cari event, sponsor, atau lokasi…" value={query} onChange={(e) => setQuery(e.target.value)} />
              </label>
            )}
          </div>
          {events.length === 0 ? (
            <EmptyState
              icon={Handshake}
              title="Belum ada laporan event"
              description="Buat event pertama, tambahkan sponsor dan janji-janjinya selama acara berjalan, lalu cetak laporan khusus untuk tiap sponsor sesudah acara selesai."
              action={
                <Button onClick={() => setDraft(blankDraft())}>
                  <Plus className="h-4 w-4" /> Buat Event Pertama
                </Button>
              }
            />
          ) : visibleEvents.length === 0 ? (
            <EmptyState icon={Search} title="Event tidak ditemukan" description="Coba kata kunci lain atau kosongkan pencarian."
              action={<Button variant="secondary" onClick={() => setQuery("")}>Hapus pencarian</Button>} />
          ) : (
            <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
              {visibleEvents.map((event) => (
                <Card key={event.id} className="event-library-card">
                  <CardHeader className="event-library-card-head">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <h3 className="event-library-title">{event.name}</h3>
                        <p className="event-library-meta"><CalendarDays size={14} aria-hidden="true" />
                          <span>{formatDate(event.startDate)}{event.endDate !== event.startDate && ` – ${formatDate(event.endDate)}`}</span>
                        </p>
                        <p className="event-library-meta"><MapPin size={14} aria-hidden="true" /><span>{event.location}</span></p>
                      </div>
                      <div className="flex shrink-0 gap-1.5">
                        <Button variant="secondary" className="h-9 w-9 px-0" aria-label="Ubah event" title="Ubah event" onClick={() => setDraft(toDraft(event))}>
                          <Pencil className="h-4 w-4" />
                        </Button>
                        <Button
                          variant="secondary"
                          className="h-9 w-9 px-0"
                          aria-label="Duplikat event" title="Duplikat event"
                          onClick={() => {
                            const r = duplicateEventReport(event.id);
                            if (r.ok) toast.success("Event disalin.");
                            else toast.error("Event tidak dapat disalin.");
                          }}
                        >
                          <Copy className="h-4 w-4" />
                        </Button>
                        <Button variant="secondary" className="h-9 w-9 px-0" aria-label="Hapus event" title="Hapus event" onClick={() => setDeleteTarget(event)}>
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    </div>
                  </CardHeader>
                  <CardContent className="event-library-card-body">
                    <div className="event-library-card-label"><span>Sponsor · {event.sponsors.length}</span>
                      {event.visitorCount !== undefined && <span>{event.visitorCount.toLocaleString("id-ID")} pengunjung</span>}
                    </div>
                    {event.sponsors.length === 0 ? (
                      <p className="text-sm text-muted">Belum ada sponsor. Buka Ubah untuk menambahkan.</p>
                    ) : (
                      <ul className="divide-y divide-border">
                        {event.sponsors.map((sponsor) => {
                          const sum = deliverableSummary(event, sponsor.id);
                          return (
                            <li key={sponsor.id} className="event-library-sponsor">
                              <div className="min-w-0">
                                <p className="break-words text-sm font-semibold">{sponsor.name}</p>
                                <p className="text-xs text-muted">
                                  {sponsor.level ? `${sponsor.level} · ` : ""}
                                  {sum.total > 0 ? `${sum.done}/${sum.total} janji terpenuhi` : "belum ada janji"}
                                </p>
                              </div>
                              <Button variant="secondary" className="event-library-pdf" onClick={() => openPreview(event, sponsor)}>
                                <Eye className="h-4 w-4" /> Pratinjau PDF
                              </Button>
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </div>
      )}

      <Modal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="Hapus laporan event?"
        description={deleteTarget ? `“${deleteTarget.name}” beserta semua sponsor dan janji di dalamnya akan dihapus permanen dari data tersinkron.` : undefined}
      >
        <div className="flex justify-end gap-2 p-4 sm:p-5">
          <Button variant="secondary" onClick={() => setDeleteTarget(null)}>Batal</Button>
          <Button
            variant="danger"
            onClick={async () => {
              if (!deleteTarget) return;
              const target = deleteTarget;
              // Daftar langsung terbarui: hapus lokal dulu, lalu tunggu
              // server mengonfirmasi sebelum mengklaim sukses. Sebelumnya
              // toast "dihapus" muncul seketika walau kiriman ke server
              // gagal/dibatalkan — event lalu muncul lagi saat sesi berikut.
              setDeleteTarget(null);
              deleteEventReport(target.id);
              const result = await syncNow();
              if (result.ok) {
                toast.success("Laporan event dihapus.");
              } else {
                toast.error(result.message ?? "Hapus belum tersimpan ke server. Biarkan halaman terbuka lalu tekan “Coba simpan lagi” pada penanda simpan.");
              }
            }}
          >
            Hapus
          </Button>
        </div>
      </Modal>

      <Modal open={Boolean(printTarget)} onClose={() => { if (!printing && !assetBusy) setPrintTarget(null); }}
        title="Pratinjau Laporan Sponsor" size="xl" description={printTarget ? `${printTarget.event.name} · ${printTarget.sponsor.name}` : undefined}>
        {printTarget && (
          <div className="event-preview">
            <div className="event-preview-toolbar">
              <span><FileText size={17} aria-hidden="true" /> Dokumen A4</span>
              <Button disabled={printing || assetBusy} onClick={printSponsorReport}><Printer className="h-4 w-4" /> {printing ? "Menyiapkan…" : "Cetak / Simpan PDF"}</Button>
            </div>
            <aside className="event-preview-tools">
              <details>
                <summary><SlidersHorizontal size={16} aria-hidden="true" /><span>Desain dokumen</span></summary>
                <div className="event-preview-options">
                  <p className="mb-4 text-xs text-muted">Perubahan langsung terlihat. Simpan tema untuk memakai desain yang sama pada sponsor lain di event ini.</p>
                  <ThemeControls theme={theme} onChange={setTheme} disabled={printing || assetBusy} onAssetBusy={setAssetBusy} />
                  <Button className="mt-4 w-full" disabled={printing || assetBusy} variant="secondary" onClick={saveTheme}><Save className="h-4 w-4" /> Simpan tema event</Button>
                </div>
              </details>
            </aside>
            <div className="event-preview-paper" aria-label="Isi dokumen PDF">
              <EventSponsorDocument event={printTarget.event} sponsor={printTarget.sponsor} theme={theme} />
            </div>
          </div>
        )}
      </Modal>

      {printTarget &&
        createPortal(
          <div id="report-print-area" aria-hidden="true" inert={!printing}>
            <EventSponsorDocument event={printTarget.event} sponsor={printTarget.sponsor} theme={theme} />
          </div>,
          document.body,
        )}
    </AppShell>
  );
}

/* ── Editor ─────────────────────────────────────────────────────────────── */

function Section({ title, hint, children, hidden }: { title: string; hint?: string; children: React.ReactNode; hidden?: boolean }) {
  return (
    <div hidden={hidden}><Card className="event-editor-panel mb-4">
      <CardHeader>
        <h3 className="text-sm font-bold">{title}</h3>
        {hint && <p className="mt-0.5 text-xs text-muted">{hint}</p>}
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card></div>
  );
}

function RowRemove({ onClick, label }: { onClick: () => void; label: string }) {
  return (
    <Button variant="ghost" className="h-9 w-9 shrink-0 px-0 text-danger" aria-label={label} onClick={onClick}>
      <Trash2 className="h-4 w-4" />
    </Button>
  );
}

function EventEditor({
  draft,
  onChange,
  onBack,
  onSave,
}: {
  draft: Draft;
  onChange: (draft: Draft) => void;
  onBack: () => void;
  onSave: () => void;
}) {
  const steps = ["Info event", "Audiens & media", "Kinerja event", "Sponsor", "Penutup"] as const;
  const [step, setStep] = useState(0);
  const [photoBusy, setPhotoBusy] = useState(false);
  const set = (patch: Partial<Draft>) => onChange({ ...draft, ...patch });

  const setSponsor = (id: string, patch: Partial<EventSponsor>) =>
    set({ sponsors: draft.sponsors.map((s) => (s.id === id ? { ...s, ...patch } : s)) });
  const removeSponsor = (id: string) => set({ sponsors: draft.sponsors.filter((s) => s.id !== id) });

  const setCoverage = (id: string, patch: Partial<EventMediaCoverage>) =>
    set({ mediaCoverage: draft.mediaCoverage.map((m) => (m.id === id ? { ...m, ...patch } : m)) });

  return (
    <>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <Button variant="ghost" disabled={photoBusy} onClick={onBack}>
          <ArrowLeft className="h-4 w-4" /> Kembali ke daftar
        </Button>
        <Button disabled={photoBusy} onClick={onSave}>
          <Save className="h-4 w-4" /> {draft.id ? "Simpan Perubahan" : "Simpan Event"}
        </Button>
      </div>

      <PageHeader eyebrow="Editor laporan" title={draft.name || "Event Baru"} description="Isi profil, metrik, dan bukti sponsor secara bertahap. Semua bagian tetap bisa diubah sebelum disimpan." />
      <p className="event-editor-progress">Langkah {step + 1} dari {steps.length}</p>
      {photoBusy && <p role="status" className="mb-3 text-sm font-semibold text-primary">Sedang menyiapkan foto…</p>}
      <fieldset disabled={photoBusy} className="min-w-0">
      <nav className="event-editor-steps" aria-label="Bagian editor">
        {steps.map((label, i) => <Button key={label} variant="secondary" aria-current={step === i ? "step" : undefined}
          onClick={() => setStep(i)} className="event-editor-step"><span>{i + 1}</span> {label}</Button>)}
      </nav>
      <Section hidden={step !== 0} title="1 · Info Event" hint="Nama acara, penyelenggara, tanggal, dan lokasi wajib diisi.">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Nama event">
            <Input value={draft.name} onChange={(e) => set({ name: e.target.value })} placeholder="mis. Festival Kopi Ponorogo 2026" />
          </Field>
          <Field label="Penyelenggara">
            <Input value={draft.organizer} onChange={(e) => set({ organizer: e.target.value })} placeholder="Nama EO / panitia" />
          </Field>
          <Field label="Tanggal mulai">
            <Input type="date" value={draft.startDate} onChange={(e) => set({ startDate: e.target.value })} />
          </Field>
          <Field label="Tanggal selesai">
            <Input type="date" value={draft.endDate} onChange={(e) => set({ endDate: e.target.value })} />
          </Field>
          <div className="sm:col-span-2">
            <Field label="Lokasi">
              <Input value={draft.location} onChange={(e) => set({ location: e.target.value })} placeholder="Tempat acara berlangsung" />
            </Field>
          </div>
          <div className="sm:col-span-2">
            <Field label="Ringkasan acara" hint="Rangkaian program dan momen terbaik — tampil di sampul & ringkasan laporan.">
              <Textarea rows={4} value={draft.summary ?? ""} onChange={(e) => set({ summary: e.target.value })} />
            </Field>
          </div>
        </div>
        <div className="mt-5"><PhotoAlbumEditor title="Dokumentasi kegiatan"
          hint="Untuk foto umum seperti pembukaan, suasana pengunjung, dan kegiatan utama. Foto di sini masuk ke laporan semua sponsor."
          photos={draft.activityPhotos ?? []} onChange={(activityPhotos) => set({ activityPhotos })} onBusy={setPhotoBusy} /></div>
      </Section>

      <Section hidden={step !== 1} title="2 · Pengunjung, Media Sosial & Liputan" hint="Angka media sosial wajib dari tangkapan layar/export resmi platform — bukan perkiraan.">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Jumlah pengunjung">
            <Input type="number" min={0} value={draft.visitorCount ?? ""} onChange={(e) => set({ visitorCount: numOrUndef(e.target.value) })} placeholder="Total selama acara" />
          </Field>
          <Field label="Keterangan akun media sosial" hint="Akun & platform sumber angka, mis. Instagram @festivalkopi.ponorogo.">
            <Input value={draft.socialNote ?? ""} onChange={(e) => set({ socialNote: e.target.value })} />
          </Field>
          <Field label="Pengikut sebelum acara">
            <Input type="number" min={0} value={draft.followersBefore ?? ""} onChange={(e) => set({ followersBefore: numOrUndef(e.target.value) })} />
          </Field>
          <Field label="Pengikut sesudah acara">
            <Input type="number" min={0} value={draft.followersAfter ?? ""} onChange={(e) => set({ followersAfter: numOrUndef(e.target.value) })} />
          </Field>
          <Field label="Jangkauan (reach)">
            <Input type="number" min={0} value={draft.reach ?? ""} onChange={(e) => set({ reach: numOrUndef(e.target.value) })} />
          </Field>
          <Field label="Interaksi (engagement)">
            <Input type="number" min={0} value={draft.engagement ?? ""} onChange={(e) => set({ engagement: numOrUndef(e.target.value) })} />
          </Field>
          <div className="sm:col-span-2">
            <Field label="Profil audiens" hint="Umur, asal daerah, karakter pengunjung — sponsor ingin tahu logonya dilihat siapa.">
              <Textarea rows={3} value={draft.audienceNote ?? ""} onChange={(e) => set({ audienceNote: e.target.value })} />
            </Field>
          </div>
        </div>

        <div className="mt-5">
          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">Liputan media</p>
          {draft.mediaCoverage.map((m) => (
            <div key={m.id} className="mb-2 flex flex-wrap items-start gap-2 sm:flex-nowrap">
              <Input className="sm:w-48" placeholder="Nama media" value={m.media} onChange={(e) => setCoverage(m.id, { media: e.target.value })} />
              <Input placeholder="Judul liputan" value={m.title ?? ""} onChange={(e) => setCoverage(m.id, { title: e.target.value })} />
              <Input placeholder="Tautan liputan (https://…)" value={m.url ?? ""} onChange={(e) => setCoverage(m.id, { url: e.target.value })} />
              <RowRemove label="Hapus liputan" onClick={() => set({ mediaCoverage: draft.mediaCoverage.filter((x) => x.id !== m.id) })} />
            </div>
          ))}
          <Button variant="secondary" onClick={() => set({ mediaCoverage: [...draft.mediaCoverage, emptyCoverage()] })}>
            <Plus className="h-4 w-4" /> Tambah Liputan
          </Button>
        </div>
      </Section>

      <Section hidden={step !== 2} title="3 · Kinerja & Evaluasi Event" hint="Opsional. Rincian ini memperkaya PDF tanpa mengubah laporan lama.">
        <ReportDetailsEditor value={draft.reportDetails} start={draft.startDate} end={draft.endDate}
          onChange={(reportDetails) => set({ reportDetails })} />
      </Section>

      <Section hidden={step !== 3} title="4 · Sponsor & Janjinya" hint="Satu laporan dicetak per sponsor. Setiap janji di kesepakatan wajib punya satu baris — jangan ada yang disembunyikan.">
        {draft.sponsors.map((sponsor, index) => (
          <SponsorEditor
            key={sponsor.id}
            sponsor={sponsor}
            index={index}
            canRemove={draft.sponsors.length > 1}
            onPhotoBusy={setPhotoBusy}
            onChange={(patch) => setSponsor(sponsor.id, patch)}
            onRemove={() => removeSponsor(sponsor.id)}
          />
        ))}
        <Button variant="secondary" onClick={() => set({ sponsors: [...draft.sponsors, emptySponsor()] })}>
          <Plus className="h-4 w-4" /> Tambah Sponsor
        </Button>
      </Section>

      <Section hidden={step !== 4} title="5 · Penutup Laporan" hint="Kekurangan & gantinya, terima kasih, dan ajakan untuk edisi berikutnya. Kosongkan untuk memakai teks penutup baku.">
        <Textarea rows={4} value={draft.closingNote ?? ""} onChange={(e) => set({ closingNote: e.target.value })} />
      </Section>

      <div className="flex flex-wrap items-center justify-between gap-2 pb-4">
        <Button variant="secondary" disabled={step === 0} onClick={() => setStep(step - 1)}>Sebelumnya</Button>
        {step < steps.length - 1 ? <Button onClick={() => setStep(step + 1)}>Lanjut: {steps[step + 1]}</Button>
          : <Button onClick={onSave}><Save className="h-4 w-4" /> {draft.id ? "Simpan Perubahan" : "Simpan Event"}</Button>}
      </div>
      </fieldset>
    </>
  );
}

function SponsorEditor({
  sponsor,
  index,
  canRemove,
  onChange,
  onRemove,
  onPhotoBusy,
}: {
  sponsor: EventSponsor;
  index: number;
  canRemove: boolean;
  onChange: (patch: Partial<EventSponsor>) => void;
  onRemove: () => void;
  onPhotoBusy: (value: boolean) => void;
}) {
  const setDeliverable = (id: string, patch: Partial<EventDeliverable>) =>
    onChange({ deliverables: sponsor.deliverables.map((d) => (d.id === id ? { ...d, ...patch } : d)) });
  const setExposure = (id: string, patch: Partial<EventExposurePoint>) =>
    onChange({ exposurePoints: sponsor.exposurePoints.map((p) => (p.id === id ? { ...p, ...patch } : p)) });
  const setActivity = (id: string, patch: Partial<EventSponsorActivity>) =>
    onChange({ activities: sponsor.activities.map((a) => (a.id === id ? { ...a, ...patch } : a)) });
  const setTestimonial = (id: string, patch: Partial<EventTestimonial>) =>
    onChange({ testimonials: sponsor.testimonials.map((t) => (t.id === id ? { ...t, ...patch } : t)) });

  return (
    <div className="mb-5 rounded-xl border border-border p-4">
      <div className="mb-3 flex items-center justify-between gap-2">
        <p className="break-words text-sm font-bold">{sponsor.name || `Sponsor ${index + 1}`}</p>
        {canRemove && (
          <Button variant="ghost" className="text-danger" onClick={onRemove}>
            <Trash2 className="h-4 w-4" /> Hapus Sponsor
          </Button>
        )}
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Field label="Nama sponsor">
          <Input value={sponsor.name} onChange={(e) => onChange({ name: e.target.value })} placeholder="Nama perusahaan/brand" />
        </Field>
        <Field label="Level / paket (opsional)">
          <Input value={sponsor.level ?? ""} onChange={(e) => onChange({ level: e.target.value })} placeholder="mis. Sponsor Utama" />
        </Field>
        <Field label="Kontak / PIC (opsional)">
          <Input value={sponsor.contact ?? ""} onChange={(e) => onChange({ contact: e.target.value })} placeholder="Nama kontak sponsor" />
        </Field>
      </div>

      <p className="mb-2 mt-5 text-xs font-semibold uppercase tracking-wide text-muted">Janji vs realisasi</p>
      {sponsor.deliverables.map((d) => (
        <div key={d.id} className="mb-3 rounded-lg bg-slate-50 p-3 dark:bg-slate-900/40">
          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,190px)_auto]">
            <Input className="col-span-2 sm:col-span-1" aria-label="Komitmen sponsor" placeholder="Janji di kesepakatan, mis. Logo di backdrop panggung" value={d.promise} onChange={(e) => setDeliverable(d.id, { promise: e.target.value })} />
            <Select aria-label="Status realisasi" value={d.status} onChange={(e) => setDeliverable(d.id, { status: e.target.value as DeliverableStatus })}>
              {DELIVERABLE_STATUSES.map((status) => (
                <option key={status} value={status}>{status}</option>
              ))}
            </Select>
            <RowRemove label="Hapus janji" onClick={() => onChange({ deliverables: sponsor.deliverables.filter((x) => x.id !== d.id) })} />
          </div>
          <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
            <Input placeholder="Realisasi: yang benar-benar terjadi" value={d.realization ?? ""} onChange={(e) => setDeliverable(d.id, { realization: e.target.value })} />
            <Input placeholder="Alasan & pengganti (bila tidak terpenuhi)" value={d.reason ?? ""} onChange={(e) => setDeliverable(d.id, { reason: e.target.value })} />
            <Input placeholder="Titik penempatan, mis. Backdrop panggung utama" value={d.placement ?? ""} onChange={(e) => setDeliverable(d.id, { placement: e.target.value })} />
            <Input placeholder="Tautan foto bukti di lokasi (https://…)" value={d.photoUrl ?? ""} onChange={(e) => setDeliverable(d.id, { photoUrl: e.target.value })} />
          </div>
        </div>
      ))}
      <Button variant="secondary" onClick={() => onChange({ deliverables: [...sponsor.deliverables, emptyDeliverable()] })}>
        <Plus className="h-4 w-4" /> Tambah Janji
      </Button>

      <p className="mb-2 mt-5 text-xs font-semibold uppercase tracking-wide text-muted">Titik eksposur logo</p>
      {sponsor.exposurePoints.map((p) => (
        <div key={p.id} className="mb-2 flex flex-wrap items-start gap-2 sm:flex-nowrap">
          <Input className="sm:w-56" placeholder="Titik, mis. Gerbang masuk" value={p.point} onChange={(e) => setExposure(p.id, { point: e.target.value })} />
          <Input placeholder="Keterangan" value={p.note ?? ""} onChange={(e) => setExposure(p.id, { note: e.target.value })} />
          <Input placeholder="Tautan foto logo di titik ini" value={p.photoUrl ?? ""} onChange={(e) => setExposure(p.id, { photoUrl: e.target.value })} />
          <RowRemove label="Hapus titik eksposur" onClick={() => onChange({ exposurePoints: sponsor.exposurePoints.filter((x) => x.id !== p.id) })} />
        </div>
      ))}
      <Button variant="secondary" onClick={() => onChange({ exposurePoints: [...sponsor.exposurePoints, emptyExposure()] })}>
        <Plus className="h-4 w-4" /> Tambah Titik
      </Button>

      <p className="mb-2 mt-5 text-xs font-semibold uppercase tracking-wide text-muted">Aktivitas sponsor di lokasi</p>
      {sponsor.activities.map((a) => (
        <div key={a.id} className="mb-2 flex items-start gap-2">
          <div className="grid flex-1 grid-cols-1 gap-2 sm:grid-cols-2">
            <Input placeholder="Aktivitas, mis. Booth sponsor" value={a.activity} onChange={(e) => setActivity(a.id, { activity: e.target.value })} />
            <Input placeholder="Rincian: jam buka, pengunjung booth, sampel terbagi, leads" value={a.detail ?? ""} onChange={(e) => setActivity(a.id, { detail: e.target.value })} />
          </div>
          <RowRemove label="Hapus aktivitas" onClick={() => onChange({ activities: sponsor.activities.filter((x) => x.id !== a.id) })} />
        </div>
      ))}
      <Button variant="secondary" onClick={() => onChange({ activities: [...sponsor.activities, emptyActivity()] })}>
        <Plus className="h-4 w-4" /> Tambah Aktivitas
      </Button>

      <p className="mb-2 mt-5 text-xs font-semibold uppercase tracking-wide text-muted">Testimoni</p>
      {sponsor.testimonials.map((t) => (
        <div key={t.id} className="mb-2 flex items-start gap-2">
          <div className="grid flex-1 grid-cols-1 gap-2 sm:grid-cols-3">
            <Input placeholder="Nama pemberi testimoni" value={t.name} onChange={(e) => setTestimonial(t.id, { name: e.target.value })} />
            <Input placeholder="Peran, mis. Pengunjung" value={t.role ?? ""} onChange={(e) => setTestimonial(t.id, { role: e.target.value })} />
            <Input placeholder="Kutipan kesan" value={t.quote} onChange={(e) => setTestimonial(t.id, { quote: e.target.value })} />
          </div>
          <RowRemove label="Hapus testimoni" onClick={() => onChange({ testimonials: sponsor.testimonials.filter((x) => x.id !== t.id) })} />
        </div>
      ))}
      <Button variant="secondary" onClick={() => onChange({ testimonials: [...sponsor.testimonials, emptyTestimonial()] })}>
        <Plus className="h-4 w-4" /> Tambah Testimoni
      </Button>
      <div className="my-5 grid gap-4">
        <PhotoAlbumEditor title="Bukti cetak / fisik"
          hint="Khusus sponsor ini. Misalnya foto logo di spanduk, backdrop, poster cetak, booth, atau merchandise."
          photos={sponsor.printEvidence ?? []} onChange={(printEvidence) => onChange({ printEvidence })} onBusy={onPhotoBusy} />
        <PhotoAlbumEditor title="Bukti digital"
          hint="Khusus sponsor ini. Misalnya tangkapan layar unggahan, Story, videotron, atau insight. Tautkan unggahan aslinya jika tersedia."
          photos={sponsor.digitalEvidence ?? []} onChange={(digitalEvidence) => onChange({ digitalEvidence })} onBusy={onPhotoBusy} />
      </div>
      <SponsorFollowUpEditor value={sponsor.followUps} onChange={(followUps) => onChange({ followUps })} />
    </div>
  );
}

function ThemeControls({ theme, onChange, disabled, onAssetBusy }: {
  theme: EventReportTheme; onChange: React.Dispatch<React.SetStateAction<EventReportTheme>>;
  disabled: boolean; onAssetBusy: (value: boolean) => void;
}) {
  async function setArtwork(file: File, kind: keyof typeof REPORT_IMAGE_LIMIT) {
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 15 * 1024 * 1024) {
      toast.error("Pilih JPG, PNG, atau WebP dengan ukuran maksimal 15 MB.");
      return;
    }
    onAssetBusy(true);
    try {
      const result = await compressImage(file, { maxSide: kind === "coverImage" ? 1700 : 520, targetLen: REPORT_IMAGE_LIMIT[kind] });
      if (!isReportImage(result, kind)) {
        toast.error("Gambar belum muat. Coba gambar yang lebih kecil.");
        return;
      }
      onChange((current) => ({ ...current, [kind]: result }));
    } catch {
      toast.error("Gambar tidak bisa dibaca. Coba berkas lain.");
    } finally {
      onAssetBusy(false);
    }
  }

  return (
    <fieldset disabled={disabled} className="grid gap-4">
      <div>
        <p className="mb-2 text-sm font-semibold">Palet siap pakai</p>
        <div className="grid grid-cols-2 gap-2">
          {REPORT_PRESETS.map(({ name, primary, accent }) => (
            <Button key={name} variant="secondary" aria-pressed={theme.primary.toLowerCase() === primary.toLowerCase() && theme.accent.toLowerCase() === accent.toLowerCase()}
              className="justify-start px-2 aria-pressed:ring-2 aria-pressed:ring-blue-500" onClick={() => onChange({ ...theme, primary, accent })}>
              <span className="h-3 w-3 shrink-0 rounded-full border border-black/20" style={{ background: primary }} aria-hidden="true" />{name}
            </Button>
          ))}
        </div>
      </div>
      {(["primary", "accent"] as const).map((key) => (
        <label key={key} className="flex items-center justify-between gap-2 text-sm font-medium">
          {key === "primary" ? "Warna utama" : "Warna aksen"}
          <span className="font-mono text-xs text-muted">{HEX_COLOR.test(theme[key]) ? theme[key].toUpperCase() : "—"}</span>
          <input type="color" className="h-10 w-12 cursor-pointer rounded border border-border bg-card p-1"
            value={theme[key]} onChange={(e) => onChange({ ...theme, [key]: e.target.value })} />
        </label>
      ))}
      <Field label="Gaya sampul">
        <Select value={theme.layout} onChange={(e) => onChange({ ...theme, layout: e.target.value === "minimal" ? "minimal" : "editorial" })}>
          <option value="editorial">Editorial berwarna</option>
          <option value="minimal">Minimal / hemat tinta</option>
        </Select>
      </Field>
      <details className="rounded-lg border border-border p-3" open={theme.coverImage || theme.eventLogo ? true : undefined}>
        <summary className="cursor-pointer font-semibold">Identitas di sampul</summary>
        <div className="mt-3 grid gap-3">
          <Field label="Label dokumen">
            <Input value={theme.documentLabel ?? ""} maxLength={60} placeholder="Laporan realisasi kemitraan"
              onChange={(e) => onChange({ ...theme, documentLabel: e.target.value })} />
          </Field>
          {(["eventLogo", "coverImage"] as const).map((kind) => (
            <div key={kind} className="grid gap-1.5">
              <Field label={kind === "eventLogo" ? "Logo event" : "Foto / key visual sampul"}>
                <input type="file" accept="image/jpeg,image/png,image/webp" className="block w-full text-xs text-muted file:mr-2 file:rounded file:border-0 file:bg-primary/10 file:px-2 file:py-2 file:font-semibold file:text-primary"
                  onChange={(e) => { const file = e.currentTarget.files?.[0]; e.currentTarget.value = ""; if (file) void setArtwork(file, kind); }} />
              </Field>
              {theme[kind] && <Button variant="ghost" className="h-8 justify-start px-1 text-xs" onClick={() => onChange({ ...theme, [kind]: undefined })}>
                <Trash2 className="h-3.5 w-3.5" /> Hapus {kind === "eventLogo" ? "logo" : "foto sampul"}
              </Button>}
            </div>
          ))}
          {theme.coverImage && (
            <Field label="Penempatan gambar">
              <Select value={theme.coverFit ?? "cover"} onChange={(e) => onChange({ ...theme, coverFit: e.target.value === "contain" ? "contain" : "cover" })}>
                <option value="cover">Penuhi bingkai (dipotong)</option>
                <option value="contain">Tampilkan utuh</option>
              </Select>
            </Field>
          )}
        </div>
      </details>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4" checked={theme.hideEmpty}
        onChange={(e) => onChange({ ...theme, hideEmpty: e.target.checked })} /> Sembunyikan bagian kosong</label>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4" checked={theme.showContact}
        onChange={(e) => onChange({ ...theme, showContact: e.target.checked })} /> Cantumkan kontak sponsor</label>
    </fieldset>
  );
}
