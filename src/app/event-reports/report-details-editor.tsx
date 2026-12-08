"use client";

import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { attainment, EVENT_ACTION_STATUSES } from "@/lib/event-reports";
import type { EventReportDetails, EventSponsorFollowUp } from "@/lib/types";

const uid = () => crypto.randomUUID();
const numberValue = (raw: string) => raw !== "" && Number.isFinite(Number(raw)) ? Number(raw) : undefined;
const percent = Intl.NumberFormat("id-ID", { maximumFractionDigits: 1 });
const blank: EventReportDetails = { metrics: [], days: [] };

function Line({
  title, label, onRemove, children,
}: {
  title: string; label: string; onRemove: () => void; children: React.ReactNode;
}) {
  return (
    <fieldset className="relative min-w-0 rounded-xl border border-border bg-card-muted p-3 pt-11 sm:p-4 sm:pt-11" aria-label={title}>
      <div className="absolute inset-x-3 top-1.5 flex items-center justify-between">
        <p className="text-xs font-semibold text-muted">{title}</p>
        <Button variant="ghost" className="h-8 w-8 px-0 text-danger" aria-label={label} onClick={onRemove}>
          <Trash2 className="h-4 w-4" />
        </Button>
      </div>
      {children}
    </fieldset>
  );
}

export function ReportDetailsEditor({ value, onChange, start, end }: {
  value?: EventReportDetails; onChange: (value: EventReportDetails) => void; start: string; end: string;
}) {
  const data = value ?? blank;
  const set = (patch: Partial<EventReportDetails>) => onChange({ ...data, ...patch });
  return (
    <div className="grid gap-6">
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <Field label="Tujuan event" hint="Hasil yang ingin dicapai, bukan daftar kegiatan.">
          <Textarea rows={3} maxLength={1600} value={data.objective ?? ""} onChange={(e) => set({ objective: e.target.value })} />
        </Field>
        <Field label="Hasil utama & evaluasi" hint="Apa yang tercapai, kendala, dan pelajaran untuk edisi berikutnya.">
          <Textarea rows={3} maxLength={2000} value={data.outcome ?? ""} onChange={(e) => set({ outcome: e.target.value })} />
        </Field>
      </div>
      <div className="grid gap-3">
        <div><h4 className="font-bold">Target vs realisasi</h4><p className="text-sm text-muted">Misalnya pengunjung, peserta lomba, jumlah tenant, atau pendaftar. Nilai 0 berbeda dari kolom kosong.</p></div>
        {data.metrics.map((m, i) => {
          const patch = (next: Partial<typeof m>) => set({ metrics: data.metrics.map((row) => row.id === m.id ? { ...row, ...next } : row) });
          const ratio = attainment(m.target, m.actual);
          return (
            <Line key={m.id} title={`Indikator ${i + 1}`} label={`Hapus indikator ${i + 1}`} onRemove={() => set({ metrics: data.metrics.filter((p) => p.id !== m.id) })}>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
                <Field label="Nama indikator"><Input maxLength={150} placeholder="Jumlah tenant" value={m.label} onChange={(e) => patch({ label: e.target.value })} /></Field>
                <Field label="Satuan"><Input maxLength={35} placeholder="tenant / orang / %" value={m.unit ?? ""} onChange={(e) => patch({ unit: e.target.value })} /></Field>
                <Field label="Target"><Input type="number" inputMode="decimal" min={0} step="any" value={m.target ?? ""} onChange={(e) => patch({ target: numberValue(e.target.value) })} /></Field>
                <Field label="Realisasi"><Input type="number" inputMode="decimal" min={0} step="any" value={m.actual ?? ""} onChange={(e) => patch({ actual: numberValue(e.target.value) })} /></Field>
                <div className="sm:col-span-2 xl:col-span-3"><Field label="Sumber angka"><Input maxLength={300} placeholder="Rekap registrasi tenant" value={m.source ?? ""} onChange={(e) => patch({ source: e.target.value })} /></Field></div>
                <p className="self-end pb-2 text-sm font-semibold text-primary">{ratio === undefined ? "Capaian belum dihitung" : `${percent.format(ratio)}% dari target`}</p>
              </div>
            </Line>
          );
        })}
        <div><Button variant="secondary" disabled={data.metrics.length >= 50} onClick={() => set({ metrics: [...data.metrics, { id: uid(), label: "" }] })}><Plus className="h-4 w-4" /> Tambah indikator</Button></div>
      </div>

      <div className="grid gap-3">
        <div><h4 className="font-bold">Rekap per hari</h4><p className="text-sm text-muted">Satu baris per tanggal. Angka harian tidak mengganti total pengunjung di tab Audiens & Media.</p></div>
        {data.days.map((d, i) => {
          const patch = (next: Partial<typeof d>) => set({ days: data.days.map((row) => row.id === d.id ? { ...row, ...next } : row) });
          return (
            <Line key={d.id} title={`Hari ${i + 1}`} label={`Hapus rekap hari ${i + 1}`} onRemove={() => set({ days: data.days.filter((p) => p.id !== d.id) })}>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Field label="Tanggal rekap"><Input type="date" min={start || undefined} max={end || undefined} value={d.date} onChange={(e) => patch({ date: e.target.value })} /></Field>
                <Field label="Pengunjung hari ini"><Input type="number" inputMode="numeric" min={0} step={1} value={d.visitors ?? ""} onChange={(e) => patch({ visitors: numberValue(e.target.value) })} /></Field>
                <Field label="Program yang terlaksana"><Textarea rows={2} maxLength={550} value={d.programs ?? ""} onChange={(e) => patch({ programs: e.target.value })} /></Field>
                <Field label="Sorotan / catatan hari ini"><Textarea rows={2} maxLength={650} value={d.highlight ?? ""} onChange={(e) => patch({ highlight: e.target.value })} /></Field>
              </div>
            </Line>
          );
        })}
        <div><Button variant="secondary" disabled={data.days.length >= 60} onClick={() => set({ days: [...data.days, { id: uid(), date: "" }] })}><Plus className="h-4 w-4" /> Tambah hari</Button></div>
      </div>

      <Field label="Cara ukur & batasan data" hint="Sebutkan periode, metode hitung, atau angka yang masih berupa estimasi.">
        <Textarea rows={3} maxLength={1400} value={data.methodology ?? ""} onChange={(e) => set({ methodology: e.target.value })} />
      </Field>
    </div>
  );
}

export function SponsorFollowUpEditor({ value = [], onChange }: {
  value?: EventSponsorFollowUp[]; onChange: (value: EventSponsorFollowUp[]) => void;
}) {
  return (
    <div className="mt-6 grid gap-3 border-t border-border pt-5">
      <div><h4 className="font-bold">Tindak lanjut sponsor</h4><p className="text-sm text-muted">Bagian ini masuk ke PDF sponsor yang dipilih. Gunakan nama tim atau PIC yang boleh dicantumkan.</p></div>
      {value.map((f, i) => {
        const patch = (next: Partial<EventSponsorFollowUp>) => onChange(value.map((row) => row.id === f.id ? { ...row, ...next } : row));
        return (
          <Line key={f.id} title={`Tindak lanjut ${i + 1}`} label={`Hapus tindak lanjut ${i + 1}`} onRemove={() => onChange(value.filter((p) => p.id !== f.id))}>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label="Tindakan"><Input value={f.action} maxLength={220} placeholder="Kirim rekap unggahan kolaborasi" onChange={(e) => patch({ action: e.target.value })} /></Field>
              <Field label="Penanggung jawab"><Input value={f.owner ?? ""} maxLength={140} placeholder="Tim Media" onChange={(e) => patch({ owner: e.target.value })} /></Field>
              <Field label="Tenggat"><Input type="date" value={f.dueDate ?? ""} onChange={(e) => patch({ dueDate: e.target.value || undefined })} /></Field>
              <Field label="Status tindak lanjut"><Select value={f.status} onChange={(e) => patch({ status: e.target.value as EventSponsorFollowUp["status"] })}>
                {EVENT_ACTION_STATUSES.map((status) => <option key={status}>{status}</option>)}
              </Select></Field>
              <div className="sm:col-span-2"><Field label="Catatan tindak lanjut"><Textarea rows={2} maxLength={450} value={f.note ?? ""} onChange={(e) => patch({ note: e.target.value })} /></Field></div>
            </div>
          </Line>
        );
      })}
      <div><Button variant="secondary" disabled={value.length >= 50} onClick={() => onChange([...value, { id: uid(), action: "", status: "Direncanakan" }])}><Plus className="h-4 w-4" /> Tambah tindak lanjut</Button></div>
    </div>
  );
}
