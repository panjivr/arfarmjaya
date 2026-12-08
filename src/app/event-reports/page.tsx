"use client";

import { useState } from "react";
import { createPortal } from "react-dom";
import {
  ArrowLeft,
  CalendarDays,
  Copy,
  Handshake,
  Pencil,
  Plus,
  Printer,
  Save,
  Trash2,
  Users,
} from "lucide-react";
import { AppShell } from "@/components/shell/app-shell";
import { PageHeader, StatCard, EmptyState } from "@/components/ui/page-header";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { toast } from "@/components/ui/toast";
import { EventSponsorDocument } from "@/components/report/event-sponsor-document";
import { useUiStore } from "@/lib/store";
import { formatDate, printDocument } from "@/lib/utils";
import { DELIVERABLE_STATUSES, deliverableSummary } from "@/lib/event-reports";
import type {
  DeliverableStatus,
  EventDeliverable,
  EventExposurePoint,
  EventMediaCoverage,
  EventSponsor,
  EventSponsorActivity,
  EventTestimonial,
  SponsorEvent,
  SponsorEventInput,
} from "@/lib/types";

const uid = () => (typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2));
const today = () => new Date().toISOString().slice(0, 10);

/** Nilai angka dari input: kosong = undefined (belum dicatat), bukan 0. */
const numOrUndef = (value: string): number | undefined => {
  if (value.trim() === "") return undefined;
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? Math.round(n) : undefined;
};

const emptyDeliverable = (): EventDeliverable => ({ id: uid(), promise: "", status: "Terpenuhi" });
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
    sponsors: event.sponsors.map((s) => ({
      ...s,
      deliverables: s.deliverables.map((d) => ({ ...d })),
      exposurePoints: s.exposurePoints.map((p) => ({ ...p })),
      activities: s.activities.map((a) => ({ ...a })),
      testimonials: s.testimonials.map((t) => ({ ...t })),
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

  const totalSponsors = events.reduce((n, e) => n + e.sponsors.length, 0);
  const totalPromises = events.reduce(
    (n, e) => n + e.sponsors.reduce((m, s) => m + s.deliverables.length, 0),
    0,
  );

  function printSponsorReport(event: SponsorEvent, sponsor: EventSponsor) {
    setPrintTarget({ event, sponsor });
    toast.info("Pada dialog cetak, pilih tujuan “Simpan sebagai PDF”.");
    const previousTitle = document.title;
    document.title = `Laporan Sponsor - ${sponsor.name} - ${event.name}`.replace(/[\\/:*?"<>|]+/g, " ").slice(0, 120);
    const restoreTitle = () => {
      document.title = previousTitle;
      window.removeEventListener("afterprint", restoreTitle);
    };
    window.addEventListener("afterprint", restoreTitle);
    setTimeout(() => {
      const area = document.getElementById("report-print-area");
      if (area) area.style.setProperty("--report-print-zoom", "1");
      printDocument({ margin: "12mm", bodyClass: "printing-report", pageNumbers: true });
      window.setTimeout(restoreTitle, 8000);
    }, 350);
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
        <>
          <PageHeader
            eyebrow="Laporan"
            title="Laporan Event"
            description="Laporan pasca-acara untuk sponsor: janji vs realisasi, bukti eksposur logo, angka media sosial, dan testimoni — satu laporan khusus per sponsor, siap dicetak sebagai PDF."
            action={
              <Button onClick={() => setDraft(blankDraft())}>
                <Plus className="h-4 w-4" /> Event Baru
              </Button>
            }
          />

          <div className="mb-6 grid grid-cols-1 gap-3 sm:grid-cols-3 sm:gap-4">
            <StatCard label="Total Event" value={events.length} icon={CalendarDays} />
            <StatCard label="Total Sponsor" value={totalSponsors} icon={Handshake} tone="sky" />
            <StatCard label="Janji Tercatat" value={totalPromises} icon={Users} tone="amber" hint="Di semua event & sponsor" />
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
          ) : (
            <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
              {events.map((event) => (
                <Card key={event.id}>
                  <CardHeader>
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <h3 className="truncate text-base font-bold">{event.name}</h3>
                        <p className="mt-0.5 text-xs text-muted">
                          {formatDate(event.startDate)} – {formatDate(event.endDate)} · {event.location}
                        </p>
                        <p className="text-xs text-muted">
                          {event.sponsors.length} sponsor
                          {event.visitorCount ? ` · ${event.visitorCount.toLocaleString("id-ID")} pengunjung` : ""}
                        </p>
                      </div>
                      <div className="flex shrink-0 gap-1.5">
                        <Button variant="secondary" className="h-9 w-9 px-0" aria-label="Ubah event" onClick={() => setDraft(toDraft(event))}>
                          <Pencil className="h-4 w-4" />
                        </Button>
                        <Button
                          variant="secondary"
                          className="h-9 w-9 px-0"
                          aria-label="Duplikat event"
                          onClick={() => {
                            const r = duplicateEventReport(event.id);
                            if (r.ok) toast.success("Event disalin.");
                          }}
                        >
                          <Copy className="h-4 w-4" />
                        </Button>
                        <Button variant="secondary" className="h-9 w-9 px-0" aria-label="Hapus event" onClick={() => setDeleteTarget(event)}>
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    </div>
                  </CardHeader>
                  <CardContent>
                    {event.sponsors.length === 0 ? (
                      <p className="text-sm text-muted">Belum ada sponsor. Buka Ubah untuk menambahkan.</p>
                    ) : (
                      <ul className="divide-y divide-border">
                        {event.sponsors.map((sponsor) => {
                          const sum = deliverableSummary(event, sponsor.id);
                          return (
                            <li key={sponsor.id} className="flex items-center justify-between gap-3 py-2.5">
                              <div className="min-w-0">
                                <p className="truncate text-sm font-semibold">{sponsor.name}</p>
                                <p className="text-xs text-muted">
                                  {sponsor.level ? `${sponsor.level} · ` : ""}
                                  {sum.total > 0 ? `${sum.done}/${sum.total} janji terpenuhi` : "belum ada janji"}
                                </p>
                              </div>
                              <Button variant="secondary" onClick={() => printSponsorReport(event, sponsor)}>
                                <Printer className="h-4 w-4" /> Cetak Laporan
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
        </>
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
            onClick={() => {
              if (deleteTarget) deleteEventReport(deleteTarget.id);
              setDeleteTarget(null);
              toast.success("Laporan event dihapus.");
            }}
          >
            Hapus
          </Button>
        </div>
      </Modal>

      {printTarget &&
        createPortal(
          <div id="report-print-area">
            <EventSponsorDocument event={printTarget.event} sponsor={printTarget.sponsor} />
          </div>,
          document.body,
        )}
    </AppShell>
  );
}

/* ── Editor ─────────────────────────────────────────────────────────────── */

function Section({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <Card className="mb-4">
      <CardHeader>
        <h3 className="text-sm font-bold">{title}</h3>
        {hint && <p className="mt-0.5 text-xs text-muted">{hint}</p>}
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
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
  const set = (patch: Partial<Draft>) => onChange({ ...draft, ...patch });

  const setSponsor = (id: string, patch: Partial<EventSponsor>) =>
    set({ sponsors: draft.sponsors.map((s) => (s.id === id ? { ...s, ...patch } : s)) });
  const removeSponsor = (id: string) => set({ sponsors: draft.sponsors.filter((s) => s.id !== id) });

  const setCoverage = (id: string, patch: Partial<EventMediaCoverage>) =>
    set({ mediaCoverage: draft.mediaCoverage.map((m) => (m.id === id ? { ...m, ...patch } : m)) });

  return (
    <>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <Button variant="ghost" onClick={onBack}>
          <ArrowLeft className="h-4 w-4" /> Kembali ke daftar
        </Button>
        <Button onClick={onSave}>
          <Save className="h-4 w-4" /> {draft.id ? "Simpan Perubahan" : "Simpan Event"}
        </Button>
      </div>

      <Section title="1 · Info Event">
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
      </Section>

      <Section title="2 · Pengunjung, Media Sosial & Liputan" hint="Angka media sosial wajib dari tangkapan layar/export resmi platform — bukan perkiraan.">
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

      <Section title="3 · Sponsor & Janjinya" hint="Satu laporan dicetak per sponsor. Setiap janji di kesepakatan wajib punya satu baris — jangan ada yang disembunyikan.">
        {draft.sponsors.map((sponsor, index) => (
          <SponsorEditor
            key={sponsor.id}
            sponsor={sponsor}
            index={index}
            canRemove={draft.sponsors.length > 1}
            onChange={(patch) => setSponsor(sponsor.id, patch)}
            onRemove={() => removeSponsor(sponsor.id)}
          />
        ))}
        <Button variant="secondary" onClick={() => set({ sponsors: [...draft.sponsors, emptySponsor()] })}>
          <Plus className="h-4 w-4" /> Tambah Sponsor
        </Button>
      </Section>

      <Section title="4 · Penutup Laporan" hint="Kekurangan & gantinya, terima kasih, dan ajakan untuk edisi berikutnya. Kosongkan untuk memakai teks penutup baku.">
        <Textarea rows={4} value={draft.closingNote ?? ""} onChange={(e) => set({ closingNote: e.target.value })} />
      </Section>

      <div className="flex justify-end pb-4">
        <Button onClick={onSave}>
          <Save className="h-4 w-4" /> {draft.id ? "Simpan Perubahan" : "Simpan Event"}
        </Button>
      </div>
    </>
  );
}

function SponsorEditor({
  sponsor,
  index,
  canRemove,
  onChange,
  onRemove,
}: {
  sponsor: EventSponsor;
  index: number;
  canRemove: boolean;
  onChange: (patch: Partial<EventSponsor>) => void;
  onRemove: () => void;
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
        <p className="text-sm font-bold">Sponsor {index + 1}</p>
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
          <div className="flex items-start gap-2">
            <Input placeholder="Janji di kesepakatan, mis. Logo di backdrop panggung" value={d.promise} onChange={(e) => setDeliverable(d.id, { promise: e.target.value })} />
            <Select className="w-48 shrink-0" value={d.status} onChange={(e) => setDeliverable(d.id, { status: e.target.value as DeliverableStatus })}>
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
    </div>
  );
}
