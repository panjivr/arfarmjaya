"use client";

import { ImagePlus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { toast } from "@/components/ui/toast";
import { EVENT_PHOTO_LIMIT, EVENT_PHOTO_MAX, isEventPhoto } from "@/lib/event-reports";
import type { EventReportPhoto } from "@/lib/types";
import { compressImage } from "@/lib/utils";

const allowed = new Set(["image/jpeg", "image/png", "image/webp"]);
const maxFile = 12 * 1024 * 1024;

export function PhotoAlbumEditor({ title, hint, photos, onChange, onBusy }: {
  title: string;
  hint: string;
  photos: EventReportPhoto[];
  onChange: (photos: EventReportPhoto[]) => void;
  onBusy: (value: boolean) => void;
}) {
  const remaining = EVENT_PHOTO_MAX - photos.length;
  const patch = (id: string, value: Partial<EventReportPhoto>) =>
    onChange(photos.map((photo) => photo.id === id ? { ...photo, ...value } : photo));

  async function add(files: File[]) {
    if (!files.length || remaining <= 0) return;
    onBusy(true);
    try {
      const next: EventReportPhoto[] = [];
      for (const file of files.slice(0, remaining)) {
        if (!allowed.has(file.type) || file.size > maxFile) continue;
        try {
          const image = await compressImage(file, { maxSide: 1280, targetLen: EVENT_PHOTO_LIMIT });
          if (!isEventPhoto(image)) continue;
          next.push({ id: crypto.randomUUID(), image, caption: file.name.replace(/\.[^.]+$/, "").trim().slice(0, 160) || `Foto ${photos.length + next.length + 1}` });
        } catch { /* Other selected files can still be added. */ }
      }
      if (next.length) onChange([...photos, ...next]);
      if (next.length !== files.length) toast.info(`${next.length} dari ${files.length} foto masuk. Cek batas album, format gambar, dan ukuran maksimal 12 MB per berkas.`);
    } finally {
      onBusy(false);
    }
  }

  return <section className="event-album-editor" aria-label={title}>
    <div className="event-album-editor-head">
      <div><h4>{title}</h4><p>{hint}</p></div>
      <span aria-label={`${photos.length} dari ${EVENT_PHOTO_MAX} foto`}>{photos.length}/{EVENT_PHOTO_MAX}</span>
    </div>
    <label className="event-album-upload">
      <ImagePlus size={17} aria-hidden="true" />
      <span>Tambah foto</span>
      <input type="file" multiple accept="image/jpeg,image/png,image/webp" aria-label={`Unggah ${title.toLowerCase()}`} disabled={remaining <= 0}
        onChange={(e) => { const files = Array.from(e.currentTarget.files ?? []); e.currentTarget.value = ""; void add(files); }} />
    </label>
    <p className="text-xs text-muted">Pilih beberapa JPG, PNG atau WebP sekaligus. Gambar dikompres otomatis.</p>
    {photos.length > 0 && <ul className="event-album-editor-grid">
      {photos.map((photo, index) => <li key={photo.id} className="event-album-editor-card">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {isEventPhoto(photo.image) && <img src={photo.image} alt={photo.caption} loading="lazy" />}
        <div className="grid gap-2 p-3">
          <Field label="Judul foto"><Input value={photo.caption} maxLength={160} onChange={(e) => patch(photo.id, { caption: e.target.value })} /></Field>
          <Field label="Tanggal (opsional)"><Input type="date" value={photo.date ?? ""} onChange={(e) => patch(photo.id, { date: e.target.value || undefined })} /></Field>
          <Field label="Tautan sumber (opsional)"><Input type="url" inputMode="url" placeholder="https://…" value={photo.source ?? ""} maxLength={1000} onChange={(e) => patch(photo.id, { source: e.target.value })} /></Field>
          <Button variant="ghost" className="justify-start px-1 text-danger" aria-label={`Hapus foto ${index + 1} dari ${title.toLowerCase()}`} onClick={() => onChange(photos.filter((item) => item.id !== photo.id))}>
            <Trash2 size={15} /> Hapus foto
          </Button>
        </div>
      </li>)}
    </ul>}
  </section>;
}
